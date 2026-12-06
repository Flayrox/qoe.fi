// Package middleware — rate-limiting Redis atomique par algorithme GCRA (Lua),
// avec repli local borné quand Redis est indisponible.
package middleware

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"
	"net/netip"
	"strconv"
	"sync"
	"sync/atomic"
	"time"

	"github.com/qoefi/api/internal/clientip"
	"github.com/qoefi/api/internal/observability"
	"github.com/redis/go-redis/v9"
)

const (
	// rateLimitWarnInterval borne la fréquence des logs de dégradation.
	rateLimitWarnInterval = 30 * time.Second
	rateLimitedBody       = `{"error":"Trop de requêtes. Réessayez dans un instant."}`

	// localLimiterMaxBuckets borne la mémoire du repli : Redis indisponible,
	// un attaquant peut faire varier l'IP source pour créer des clés. Au-delà,
	// on élague les entrées expirées puis on retire une entrée arbitraire :
	// la protection reste appliquée, jamais une croissance mémoire illimitée.
	localLimiterMaxBuckets = 100_000
	localLimiterSweepEvery = 1_024
)

var lastRateLimitWarnUnixNano atomic.Int64

// gcraLuaScript implémente l'algorithme GCRA (Generic Cell Rate Algorithm / leaky bucket)
// de façon atomique côté Redis avec une capacité de burst égale à limit sur window.
// Entrées : KEYS[1] = clé Redis, ARGV[1] = fenêtre en microsecondes, ARGV[2] = limite (>= 1).
// Sortie : {allowed (0|1), limit, remaining, resetSeconds, retryAfterSeconds}.
var gcraScript = redis.NewScript(`
local key = KEYS[1]
local window_us = tonumber(ARGV[1])
local limit = tonumber(ARGV[2])

local t = redis.call('TIME')
local now_us = tonumber(t[1]) * 1000000 + tonumber(t[2])

local increment = math.floor(window_us / limit)
if increment < 1 then
	increment = 1
end
local burst_offset = increment * limit

local tat = now_us
local raw = redis.call('GET', key)
if raw then
	local parsed = tonumber(raw)
	if parsed and parsed > tat then
		tat = parsed
	end
end

local new_tat = tat + increment
local allow_at = new_tat - burst_offset
local diff = now_us - allow_at

if diff < 0 then
	local retry_after_us = -diff
	local reset_us = tat - now_us
	if reset_us < 0 then
		reset_us = 0
	end
	local retry_after_s = math.ceil(retry_after_us / 1000000)
	local reset_s = math.ceil(reset_us / 1000000)
	return {0, limit, 0, reset_s, retry_after_s}
end

local reset_us = new_tat - now_us
local ttl_ms = math.ceil(reset_us / 1000)
if ttl_ms < 1 then
	ttl_ms = 1
end
redis.call('SET', key, string.format('%.0f', new_tat), 'PX', ttl_ms)

local remaining = math.floor(diff / increment)
if remaining < 0 then
	remaining = 0
end
local reset_s = math.ceil(reset_us / 1000000)
return {1, limit, remaining, reset_s, 0}
`)

type gcraResult struct {
	Allowed           bool
	Limit             int
	Remaining         int
	ResetSeconds      int
	RetryAfterSeconds int
}

// localBucket est l'état GCRA du repli en mémoire du processus.
type localBucket struct {
	tatMicros     int64
	expiresMicros int64
}

var (
	localMu      sync.Mutex
	localBuckets = make(map[string]localBucket)
	localCalls   uint64
)

// CheckGCRA exécute une vérification GCRA sur `key` (burst=`limit` sur `window`).
// Redis indisponible ⇒ repli GCRA local (dégradé mais appliqué) : la fonction
// ne renvoie plus d'erreur qui laisserait l'appelant choisir un fail-open.
func CheckGCRA(ctx context.Context, rc *redis.Client, key string, window time.Duration, limit int) (allowed bool, retryAfter int, err error) {
	if window <= 0 || limit <= 0 {
		return true, 0, nil
	}
	if ctx == nil {
		ctx = context.Background()
	}
	res := evalGCRAWithFallback(ctx, rc, key, window, limit, "gcra")
	return res.Allowed, res.RetryAfterSeconds, nil
}

// RateLimit limite à `max` requêtes par `window` (GCRA burst=`max`) pour une clé donnée
// (IP par défaut, ou UID si présent quand scopeByUser vaut true → `rl:{name}:{id}`).
// En cas d'erreur Redis, un limiteur local prend le relais et la décision est
// comptée « degraded » — jamais un passage silencieux au-delà du quota.
func RateLimit(name string, rc *redis.Client, window time.Duration, max int, scopeByUser bool) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if window <= 0 || max <= 0 {
				next.ServeHTTP(w, r)
				return
			}

			key := ClientIP(r)
			if scopeByUser {
				if uid, ok := UserID(r.Context()); ok && uid != "" {
					key = uid
				}
			}

			redisKey := fmt.Sprintf("rl:%s:%s", name, key)
			serveWithGCRA(w, r, next, rc, name, redisKey, window, max)
		})
	}
}

// RateLimitAPIKey limite à `max` requêtes par `window` PAR CLÉ API
// (qoe_live_…), en plus du limiteur global par IP. Les requêtes non
// authentifiées par clé (JWT, anonymes) passent sans compter ici : elles
// restent couvertes par le limiteur global/protégé. À placer APRÈS
// APIKeyAuth / CombinedAuth pour que l'id de clé soit dans le contexte.
func RateLimitAPIKey(name string, rc *redis.Client, window time.Duration, max int) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if window <= 0 || max <= 0 {
				next.ServeHTTP(w, r)
				return
			}
			keyID, ok := APIKeyID(r.Context())
			if !ok || keyID == "" {
				next.ServeHTTP(w, r)
				return
			}

			redisKey := fmt.Sprintf("rl:%s:key:%s", name, keyID)
			serveWithGCRA(w, r, next, rc, name, redisKey, window, max)
		})
	}
}

// RateLimitDual vérifie indépendamment un seau par utilisateur (ou IP si anonyme)
// ET un seau par sous-réseau (/24 IPv4 ou /64 IPv6). Retourne 429 dès que l'un des
// deux seuils est franchi. Chaque seau bascule sur le repli local si Redis échoue.
func RateLimitDual(name string, rc *redis.Client, userWin time.Duration, userMax int, subnetWin time.Duration, subnetMax int) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			var (
				hasRes bool
				best   gcraResult
			)

			if userWin > 0 && userMax > 0 {
				actor := "ip:" + ClientIP(r)
				if uid, ok := UserID(r.Context()); ok && uid != "" {
					actor = "uid:" + uid
				}
				userKey := fmt.Sprintf("rl:%s:u:%s", name, actor)
				res := evalGCRAWithFallback(r.Context(), rc, userKey, userWin, userMax, name)
				if !res.Allowed {
					observability.Default().IncRateLimitDecision(name, "blocked")
					setRateLimitHeaders(w, res)
					writeRateLimited(w, res)
					return
				}
				best = res
				hasRes = true
			}

			if subnetWin > 0 && subnetMax > 0 {
				subnetKey := fmt.Sprintf("rl:%s:sub:%s", name, ClientSubnet(r))
				res := evalGCRAWithFallback(r.Context(), rc, subnetKey, subnetWin, subnetMax, name)
				if !res.Allowed {
					observability.Default().IncRateLimitDecision(name, "blocked")
					setRateLimitHeaders(w, res)
					writeRateLimited(w, res)
					return
				}
				if !hasRes || res.Remaining < best.Remaining {
					best = res
					hasRes = true
				}
			}

			observability.Default().IncRateLimitDecision(name, "allowed")
			if hasRes {
				setRateLimitHeaders(w, best)
			}
			next.ServeHTTP(w, r)
		})
	}
}

func serveWithGCRA(w http.ResponseWriter, r *http.Request, next http.Handler, rc *redis.Client, namespace, key string, window time.Duration, max int) {
	res := evalGCRAWithFallback(r.Context(), rc, key, window, max, namespace)

	setRateLimitHeaders(w, res)
	if !res.Allowed {
		observability.Default().IncRateLimitDecision(namespace, "blocked")
		writeRateLimited(w, res)
		return
	}

	observability.Default().IncRateLimitDecision(namespace, "allowed")
	next.ServeHTTP(w, r)
}

// evalGCRAWithFallback tente Redis, puis applique le GCRA local en cas
// d'indisponibilité. Une erreur Redis n'est plus retournée à l'appelant :
// elle est journalisée (bridée) et comptée « degraded ».
func evalGCRAWithFallback(ctx context.Context, rc *redis.Client, key string, window time.Duration, limit int, namespace string) gcraResult {
	if rc == nil {
		return localGCRA(key, window, limit)
	}
	res, err := evalGCRA(ctx, rc, key, window, limit)
	if err == nil {
		return res
	}
	logRateLimitDegraded(err)
	observability.Default().IncRateLimitDecision(namespace, "degraded")
	return localGCRA(key, window, limit)
}

func evalGCRA(ctx context.Context, rc *redis.Client, key string, window time.Duration, limit int) (gcraResult, error) {
	windowUS := window.Microseconds()
	if windowUS < 1 {
		windowUS = 1
	}

	raw, err := gcraScript.Run(ctx, rc, []string{key}, windowUS, limit).Result()
	if err != nil {
		return gcraResult{}, err
	}

	vals, ok := raw.([]any)
	if !ok || len(vals) < 5 {
		return gcraResult{}, fmt.Errorf("réponse GCRA inattendue: %T", raw)
	}

	allowed, err := toInt64(vals[0])
	if err != nil {
		return gcraResult{}, err
	}
	lim, err := toInt64(vals[1])
	if err != nil {
		return gcraResult{}, err
	}
	rem, err := toInt64(vals[2])
	if err != nil {
		return gcraResult{}, err
	}
	resetS, err := toInt64(vals[3])
	if err != nil {
		return gcraResult{}, err
	}
	retryS, err := toInt64(vals[4])
	if err != nil {
		return gcraResult{}, err
	}

	return gcraResult{
		Allowed:           allowed == 1,
		Limit:             int(lim),
		Remaining:         int(rem),
		ResetSeconds:      int(resetS),
		RetryAfterSeconds: int(retryS),
	}, nil
}

// localGCRA reproduit la sémantique GCRA du script Redis en mémoire, par
// processus. Il ne remplace pas un limiteur distribué : il empêche seulement
// qu'une panne Redis transforme chaque instance en relais sans plafond.
func localGCRA(key string, window time.Duration, limit int) gcraResult {
	windowUS := window.Microseconds()
	if windowUS < 1 {
		windowUS = 1
	}
	if limit < 1 {
		limit = 1
	}
	increment := windowUS / int64(limit)
	if increment < 1 {
		increment = 1
	}
	burstOffset := increment * int64(limit)
	now := time.Now().UnixNano() / 1000

	localMu.Lock()
	defer localMu.Unlock()

	localCalls++
	if localCalls%localLimiterSweepEvery == 0 {
		sweepLocalBucketsLocked(now)
	}
	bucket, exists := localBuckets[key]
	tat := now
	if exists && bucket.tatMicros > now {
		tat = bucket.tatMicros
	}
	newTat := tat + increment
	allowAt := newTat - burstOffset
	diff := now - allowAt

	if diff < 0 {
		return gcraResult{
			Allowed:           false,
			Limit:             limit,
			Remaining:         0,
			ResetSeconds:      ceilSeconds(tat - now),
			RetryAfterSeconds: ceilSeconds(-diff),
		}
	}

	if !exists {
		// Une clé refusée n'est jamais insérée : un balayage d'IP uniques ne
		// peut pas faire croître la table sans avoir consommé un quota.
		ensureLocalCapacityLocked(now)
	}
	localBuckets[key] = localBucket{tatMicros: newTat, expiresMicros: now + windowUS}

	remaining := diff / increment
	if remaining < 0 {
		remaining = 0
	}
	return gcraResult{
		Allowed:           true,
		Limit:             limit,
		Remaining:         int(remaining),
		ResetSeconds:      ceilSeconds(newTat - now),
		RetryAfterSeconds: 0,
	}
}

func ensureLocalCapacityLocked(now int64) {
	if len(localBuckets) < localLimiterMaxBuckets {
		return
	}
	sweepLocalBucketsLocked(now)
	if len(localBuckets) < localLimiterMaxBuckets {
		return
	}
	// Table saturée par des clés encore actives : on libère une entrée
	// arbitraire. Le quota peut être réinitialisé pour cette clé, mais la
	// mémoire du processus reste bornée (pas de DoS par cardinalité).
	for key := range localBuckets {
		delete(localBuckets, key)
		break
	}
}

func sweepLocalBucketsLocked(now int64) {
	for key, bucket := range localBuckets {
		if bucket.expiresMicros < now {
			delete(localBuckets, key)
		}
	}
}

func ceilSeconds(micros int64) int {
	if micros <= 0 {
		return 0
	}
	return int((micros + 999_999) / 1_000_000)
}

func toInt64(v any) (int64, error) {
	switch n := v.(type) {
	case int64:
		return n, nil
	case int:
		return int64(n), nil
	case string:
		return strconv.ParseInt(n, 10, 64)
	default:
		return 0, fmt.Errorf("type entier inattendu: %T", v)
	}
}

func setRateLimitHeaders(w http.ResponseWriter, res gcraResult) {
	w.Header().Set("X-RateLimit-Limit", strconv.Itoa(res.Limit))
	w.Header().Set("X-RateLimit-Remaining", strconv.Itoa(res.Remaining))
	w.Header().Set("X-RateLimit-Reset", strconv.Itoa(res.ResetSeconds))
}

func writeRateLimited(w http.ResponseWriter, res gcraResult) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Retry-After", strconv.Itoa(res.RetryAfterSeconds))
	w.WriteHeader(http.StatusTooManyRequests)
	_, _ = w.Write([]byte(rateLimitedBody))
}

func logRateLimitDegraded(err error) {
	now := time.Now().UnixNano()
	last := lastRateLimitWarnUnixNano.Load()
	if now-last < int64(rateLimitWarnInterval) {
		return
	}
	if lastRateLimitWarnUnixNano.CompareAndSwap(last, now) {
		slog.Warn("[ratelimit] Redis indisponible — repli GCRA local dégradé appliqué", "err", err)
	}
}

// ClientIP extrait l'IP réelle du client. Le middleware doit être placé derrière un
// proxy de confiance qui réécrit ces headers (ou utiliser chi.RealIP).
func ClientIP(r *http.Request) string {
	// Délégué à internal/clientip : lecture à l'envers de X-Forwarded-For
	// (TRUSTED_PROXY_HOPS), validation stricte des adresses, repli TCP.
	return clientip.FromRequest(r)
}

// clientIP reste un alias interne pour les autres fichiers du package.
func clientIP(r *http.Request) string {
	return ClientIP(r)
}

// ClientSubnet normalise l'IP client vers son sous-réseau CIDR (/24 pour IPv4,
// /64 pour IPv6). Retourne ClientIP(r) tel quel si l'adresse est invalide.
func ClientSubnet(r *http.Request) string {
	raw := ClientIP(r)
	addr, err := netip.ParseAddr(raw)
	if err != nil {
		return raw
	}
	addr = addr.Unmap().WithZone("")
	bits := 64
	if addr.Is4() {
		bits = 24
	}
	return netip.PrefixFrom(addr, bits).Masked().String()
}

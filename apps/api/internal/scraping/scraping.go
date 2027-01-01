// Package scraping détecte et bloque les rafales de lectures anonymes, les
// parcours anormaux (balayage de chemins) et les agents automatisés inconnus.
// Les moteurs de recherche légitimes et les requêtes authentifiées ne sont pas
// comptés. Seuils volontairement larges pour ne pas gêner les vrais lecteurs.
package scraping

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/netip"
	"strings"
	"sync"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/qoefi/api/internal/middleware"
	"github.com/qoefi/api/internal/response"
	"github.com/redis/go-redis/v9"
)

const (
	// BlockDuration : blocage temporaire d'une IP signalée (1 heure).
	BlockDuration = time.Hour
	// Limites par minute, très au-dessus d'un lecteur normal (une page lit
	// quelques dizaines de requêtes au maximum).
	anonIPPerMinute     = 180
	anonSubnetPerMinute = 900
	unknownAgentPerMin  = 20
)

// searchBotMarkers reconnaît les robots d'indexation légitimes (jamais comptés).
var searchBotMarkers = []string{
	"googlebot", "bingbot", "duckduckbot", "yandexbot", "baiduspider",
	"applebot", "qwantbot", "slurp", "petalbot", "google-inspectiontool",
	"bingpreview",
}

// automatedAgentMarkers reconnaît des clients manifestement automatisés.
var automatedAgentMarkers = []string{
	"python-requests", "python-urllib", "scrapy", "aiohttp", "httpx",
	"curl/", "wget/", "headlesschrome", "phantomjs", "playwright",
	"selenium", "go-http-client", "libwww-perl", "httpclient",
}

// suspiciousPathMarkers reconnaît un balayage de vulnérabilités / fichiers
// sensibles : aucun lecteur légitime ne demande ces chemins.
var suspiciousPathMarkers = []string{
	"..", "/.env", "/.git", "/wp-admin", "/wp-login", "/wp-content",
	"/phpmyadmin", "/etc/passwd", "/xmlrpc.php", "/cgi-bin", "/actuator",
	"/server-status", "/graphql", "/admin.php", "/config.json", "/.aws",
}

// Detector applique les règles scraping au trafic HTTP.
type Detector struct {
	pool *pgxpool.Pool
	rc   *redis.Client
	now  func() time.Time

	mu           sync.Mutex
	localBlocks  map[string]time.Time
	localBuckets map[string]*localCounter
}

// New construit un détecteur (pool et Redis nil tolérés pour les tests).
func New(pool *pgxpool.Pool, rc *redis.Client) *Detector {
	return &Detector{
		pool:         pool,
		rc:           rc,
		now:          time.Now,
		localBlocks:  map[string]time.Time{},
		localBuckets: map[string]*localCounter{},
	}
}

type localCounter struct {
	count int
	reset time.Time
}

// IsSearchBot dit si l'agent est un moteur de recherche légitime à ne pas compter.
func IsSearchBot(ua string) bool {
	low := strings.ToLower(ua)
	for _, m := range searchBotMarkers {
		if strings.Contains(low, m) {
			return true
		}
	}
	return false
}

// IsAutomatedAgent dit si l'agent correspond à un outil d'automatisation connu
// (ou est vide, cas fréquent d'un script brut).
func IsAutomatedAgent(ua string) bool {
	low := strings.ToLower(strings.TrimSpace(ua))
	if low == "" {
		return true
	}
	for _, m := range automatedAgentMarkers {
		if strings.Contains(low, m) {
			return true
		}
	}
	return false
}

// IsSuspiciousPath dit si le chemin relève d'un balayage automatisé.
func IsSuspiciousPath(path string) bool {
	low := strings.ToLower(path)
	for _, m := range suspiciousPathMarkers {
		if strings.Contains(low, m) {
			return true
		}
	}
	return false
}

// IsExemptPath : santé, métriques, console admin, webhooks et challenge ne
// sont jamais comptés (sinon la supervision ou l'admin se bloqueraient).
func IsExemptPath(path string) bool {
	switch path {
	case "/health", "/healthz", "/readyz", "/livez", "/metrics", "/v1/security/challenge":
		return true
	}
	return strings.HasPrefix(path, "/v1/admin/") ||
		strings.HasPrefix(path, "/v1/webhooks/") ||
		strings.HasPrefix(path, "/v1/events/") ||
		strings.HasPrefix(path, "/v1/oauth/") ||
		strings.HasPrefix(path, "/v1/me/")
}

// isAnonymous : aucune authentification Bearer / clé API dans la requête.
func isAnonymous(r *http.Request) bool {
	auth := strings.TrimSpace(r.Header.Get("Authorization"))
	return auth == ""
}

// isInternalNetworkIP reconnaît le trafic direct inter-conteneurs (bridge Docker
// RFC 1918) ou loopback local : les appels SSR Next.js → API ne doivent jamais
// être bloqués par l'anti-scraping (les IP publiques derrière Caddy restent filtrées).
func isInternalNetworkIP(raw string) bool {
	addr, err := netip.ParseAddr(strings.TrimSpace(raw))
	if err != nil {
		return false
	}
	addr = addr.Unmap()
	return addr.IsLoopback() || addr.IsPrivate()
}

// Middleware bloque les IP signalées et détecte les comportements anormaux.
func (d *Detector) Middleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if d == nil {
			next.ServeHTTP(w, r)
			return
		}
		ip := middleware.ClientIP(r)
		path := r.URL.Path
		if IsExemptPath(path) {
			next.ServeHTTP(w, r)
			return
		}
		if isInternalNetworkIP(ip) {
			next.ServeHTTP(w, r)
			return
		}
		// 1) IP déjà bloquée ?
		if until, ok := d.blockedUntil(ip); ok && until.After(d.now()) {
			retry := int(time.Until(until).Seconds())
			if retry < 1 {
				retry = 1
			}
			writeBlocked(w, retry, "SCRAPING_BLOCKED", "Trafic automatisé détecté. Réessayez plus tard.")
			return
		}
		// 2) Balayage de chemins suspects (toutes méthodes).
		if IsSuspiciousPath(path) {
			d.block(r, "scraping.path_scan", ip, path, "chemin suspect")
			writeBlocked(w, int(BlockDuration.Seconds()), "SCRAPING_BLOCKED", "Requête refusée.")
			return
		}
		if !isAnonymous(r) {
			next.ServeHTTP(w, r)
			return
		}
		ua := r.UserAgent()
		if IsSearchBot(ua) {
			next.ServeHTTP(w, r)
			return
		}
		// 3) Rafales de lectures anonymes (GET/HEAD) par IP et par sous-réseau.
		if r.Method == http.MethodGet || r.Method == http.MethodHead {
			subnet := middleware.ClientSubnet(r)
			if d.overLimit("scrape:ip:"+ip, anonIPPerMinute) ||
				(subnet != "" && subnet != ip && d.overLimit("scrape:sub:"+subnet, anonSubnetPerMinute)) {
				d.block(r, "scraping.burst", ip, path, "rafale de lectures anonymes")
				writeBlocked(w, int(BlockDuration.Seconds()), "SCRAPING_BLOCKED", "Trop de requêtes en peu de temps. Réessayez plus tard.")
				return
			}
		}
		// 4) Agent automatisé inconnu (ou absent) qui dépasse un petit seuil.
		if IsAutomatedAgent(ua) && d.overLimit("scrape:ua:"+ip, unknownAgentPerMin) {
			d.block(r, "scraping.unknown_agent", ip, path, "agent automatisé inconnu")
			writeBlocked(w, int(BlockDuration.Seconds()), "SCRAPING_BLOCKED", "Trafic automatisé détecté. Réessayez plus tard.")
			return
		}
		next.ServeHTTP(w, r)
	})
}

// overLimit incrémente un compteur par minute (Redis GCRA avec repli local).
func (d *Detector) overLimit(key string, limit int) bool {
	if d.rc != nil {
		allowed, _, err := middleware.CheckGCRA(context.Background(), d.rc, key, time.Minute, limit)
		if err == nil {
			return !allowed
		}
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	now := d.now()
	c, ok := d.localBuckets[key]
	if !ok || now.After(c.reset) {
		d.localBuckets[key] = &localCounter{count: 1, reset: now.Add(time.Minute)}
		return false
	}
	c.count++
	return c.count > limit
}

func (d *Detector) blockedUntil(ip string) (time.Time, bool) {
	if d.rc != nil {
		val, err := d.rc.Get(context.Background(), "scrape:block:"+ip).Result()
		if err == nil {
			if t, perr := time.Parse(time.RFC3339, val); perr == nil {
				return t, true
			}
		}
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	until, ok := d.localBlocks[ip]
	return until, ok
}

// block pose le blocage (nouveau seulement : pas de doublon d'événement) et
// journalise un SecurityEvent pour l'admin.
func (d *Detector) block(r *http.Request, eventType, ip, path, reason string) {
	now := d.now()
	until := now.Add(BlockDuration)
	fresh := true
	if d.rc != nil {
		ok, err := d.rc.SetNX(context.Background(), "scrape:block:"+ip, until.UTC().Format(time.RFC3339), BlockDuration).Result()
		if err == nil && !ok {
			fresh = false
		}
	} else {
		d.mu.Lock()
		if old, ok := d.localBlocks[ip]; ok && old.After(now) {
			fresh = false
		} else {
			d.localBlocks[ip] = until
		}
		d.mu.Unlock()
	}
	if !fresh {
		return
	}
	if d.pool == nil {
		return
	}
	meta, _ := json.Marshal(map[string]any{
		"ip":         ip,
		"subnet":     middleware.ClientSubnet(r),
		"path":       path,
		"method":     r.Method,
		"userAgent":  r.UserAgent(),
		"reason":     reason,
		"action":     "blocked",
		"duration":   BlockDuration.String(),
		"blockedAt":  now.UTC().Format(time.RFC3339),
	})
	ua := r.UserAgent()
	if len(ua) > 300 {
		ua = ua[:300]
	}
	_, _ = d.pool.Exec(r.Context(), `
		INSERT INTO "SecurityEvent" ("eventType", "ipSubnet", "userAgent", metadata)
		VALUES ($1, $2, $3, $4)
	`, eventType, middleware.ClientSubnet(r), ua, meta)
}

func writeBlocked(w http.ResponseWriter, retryAfter int, code, message string) {
	w.Header().Set("Retry-After", fmt.Sprintf("%d", retryAfter))
	response.ErrorCode(w, http.StatusTooManyRequests, code, message)
}

// RejectAutomatedAgent bloque les agents manifestement automatisés (hors
// navigateurs, applications mobiles, moteurs de recherche et requêtes sans
// agent des tests) sur les formulaires publics d'écriture (anti-robot sobre).
func RejectAutomatedAgent(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ua := strings.ToLower(strings.TrimSpace(r.UserAgent()))
		// Agent vide : tests internes et clients natifs ; on ne tranche pas ici.
		if ua != "" && IsAutomatedAgent(ua) && !IsSearchBot(ua) {
			response.ErrorCode(w, http.StatusForbidden, "BOT_BLOCKED", "Requête automatisée refusée.")
			return
		}
		next.ServeHTTP(w, r)
	})
}

// PublicFormGuard applique RejectAutomatedAgent uniquement aux POST de
// formulaires publics d'écriture (inscription newsletter, contact, abonnement).
func PublicFormGuard(next http.Handler) http.Handler {
	reject := RejectAutomatedAgent(next)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost && IsPublicFormPath(r.URL.Path) {
			reject.ServeHTTP(w, r)
			return
		}
		next.ServeHTTP(w, r)
	})
}

// IsPublicFormPath dit si la route est un formulaire public d'écriture.
func IsPublicFormPath(path string) bool {
	if path == "/v1/home/subscribe" || path == "/v1/support/public/tickets" {
		return true
	}
	return (strings.HasPrefix(path, "/v1/users/") || strings.HasPrefix(path, "/v1/publications/")) &&
		strings.HasSuffix(path, "/subscribe")
}

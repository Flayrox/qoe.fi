package middleware

import (
	"bytes"
	"context"
	"fmt"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/redis/go-redis/v9"

	"github.com/qoefi/api/internal/observability"
)

// deadRedis rend un client pointant vers un port fermé : chaque commande
// échoue immédiatement (aucun service à démarrer, aucune reprise).
func deadRedis() *redis.Client {
	return redis.NewClient(&redis.Options{
		Addr:         "127.0.0.1:1",
		MaxRetries:   -1,
		DialTimeout:  100 * time.Millisecond,
		ReadTimeout:  100 * time.Millisecond,
		WriteTimeout: 100 * time.Millisecond,
	})
}

// degradedMetric lit le compteur Prometheus exposé pour (namespace, degraded).
// C'est la preuve publiée : pas une variable interne de test.
func degradedMetric(t *testing.T, namespace string) uint64 {
	t.Helper()
	want := fmt.Sprintf(`qoe_ratelimit_decisions_total{namespace=%q,result="degraded"} `, namespace)
	for _, line := range strings.Split(observability.Default().Render(), "\n") {
		if !strings.HasPrefix(line, want) {
			continue
		}
		value, err := strconv.ParseUint(strings.TrimSpace(strings.TrimPrefix(line, want)), 10, 64)
		if err != nil {
			t.Fatalf("valeur illisible dans %q : %v", line, err)
		}
		return value
	}
	return 0
}

// captureSlog redirige le logger par défaut et rend ce qui a été écrit.
func captureSlog(t *testing.T) func() string {
	t.Helper()
	var buf bytes.Buffer
	previous := slog.Default()
	slog.SetDefault(slog.New(slog.NewTextHandler(&buf, &slog.HandlerOptions{Level: slog.LevelDebug})))
	return func() string {
		slog.SetDefault(previous)
		return buf.String()
	}
}

func runThrough(h http.Handler, r *http.Request) *httptest.ResponseRecorder {
	rr := httptest.NewRecorder()
	h.ServeHTTP(rr, r)
	return rr
}

func runN(t *testing.T, h http.Handler, n int) []int {
	t.Helper()
	codes := make([]int, 0, n)
	for i := 0; i < n; i++ {
		codes = append(codes, runThrough(h, httptest.NewRequest(http.MethodGet, "/v1/feed", nil)).Code)
	}
	return codes
}

func assertBlockedAfterQuota(t *testing.T, codes []int, quota int) {
	t.Helper()
	for i, code := range codes {
		want := http.StatusOK
		if i >= quota {
			want = http.StatusTooManyRequests
		}
		if code != want {
			t.Fatalf("requête %d: code = %d, attendu %d (série %v)", i+1, code, want, codes)
		}
	}
}

// TestRateLimitRedisDownFallback — chemin 1 (RateLimit → serveWithGCRA) :
// Redis en panne ⇒ le repli local applique quand même le quota, la décision
// est chiffrée « degraded » et le log bridé est émis.
func TestRateLimitRedisDownFallback(t *testing.T) {
	namespace := "test-degraded-simple"
	before := degradedMetric(t, namespace)
	lastRateLimitWarnUnixNano.Store(0)
	dump := captureSlog(t)
	defer dump()

	rc := deadRedis()
	defer rc.Close()
	h := RateLimit(namespace, rc, time.Minute, 2, false)(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))
	codes := runN(t, h, 3)
	logs := dump()

	assertBlockedAfterQuota(t, codes, 2)
	if got := degradedMetric(t, namespace); got < before+1 {
		t.Errorf("compteur degraded = %d, attendu >= %d", got, before+1)
	}
	if !strings.Contains(logs, "dégradé") {
		t.Errorf("aucun log de repli dégradé : %q", logs)
	}
}

// TestRateLimitDualRedisDownUserFallback — chemin 2 (seau utilisateur).
func TestRateLimitDualRedisDownUserFallback(t *testing.T) {
	namespace := "test-degraded-dual-user"
	before := degradedMetric(t, namespace)
	lastRateLimitWarnUnixNano.Store(0)
	dump := captureSlog(t)
	defer dump()

	rc := deadRedis()
	defer rc.Close()
	h := RateLimitDual(namespace, rc, time.Minute, 2, 0, 0)(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))
	codes := runN(t, h, 3)
	logs := dump()

	assertBlockedAfterQuota(t, codes, 2)
	if got := degradedMetric(t, namespace); got < before+1 {
		t.Errorf("compteur degraded = %d, attendu >= %d", got, before+1)
	}
	if !strings.Contains(logs, "dégradé") {
		t.Errorf("aucun log de repli dégradé : %q", logs)
	}
}

// TestRateLimitDualRedisDownSubnetFallback — chemin 3 (seau sous-réseau).
func TestRateLimitDualRedisDownSubnetFallback(t *testing.T) {
	namespace := "test-degraded-dual-subnet"
	before := degradedMetric(t, namespace)
	lastRateLimitWarnUnixNano.Store(0)
	dump := captureSlog(t)
	defer dump()

	rc := deadRedis()
	defer rc.Close()
	h := RateLimitDual(namespace, rc, 0, 0, time.Minute, 2)(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))
	codes := runN(t, h, 3)
	logs := dump()

	assertBlockedAfterQuota(t, codes, 2)
	if got := degradedMetric(t, namespace); got < before+1 {
		t.Errorf("compteur degraded = %d, attendu >= %d", got, before+1)
	}
	if !strings.Contains(logs, "dégradé") {
		t.Errorf("aucun log de repli dégradé : %q", logs)
	}
}

// TestCheckGCRA_RedisDownFallback — l'appel direct utilisé par secguard et le
// PoW ne renvoie plus d'erreur fail-open : après le quota, il bloque.
func TestCheckGCRA_RedisDownFallback(t *testing.T) {
	lastRateLimitWarnUnixNano.Store(0)
	rc := deadRedis()
	defer rc.Close()

	key := "test:gcra:degraded:" + t.Name()
	for i := 0; i < 2; i++ {
		allowed, _, err := CheckGCRA(context.Background(), rc, key, time.Minute, 2)
		if err != nil {
			t.Fatalf("requête %d: erreur inattendue: %v", i+1, err)
		}
		if !allowed {
			t.Fatalf("requête %d: refusée avant le quota", i+1)
		}
	}
	allowed, retry, err := CheckGCRA(context.Background(), rc, key, time.Minute, 2)
	if err != nil {
		t.Fatalf("erreur inattendue: %v", err)
	}
	if allowed {
		t.Fatal("la 3e requête doit être bloquée malgré Redis indisponible")
	}
	if retry <= 0 {
		t.Fatalf("Retry-After = %d, attendu > 0", retry)
	}
}

// TestRateLimit_NilRedisStillApplies : sans client Redis, le repli local reste
// un plafond (le premier passage n'est plus une exemption illimitée).
func TestRateLimit_NilRedisStillApplies(t *testing.T) {
	namespace := "test-degraded-nil"
	h := RateLimit(namespace, nil, time.Minute, 1, false)(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))
	codes := runN(t, h, 2)
	if codes[0] != http.StatusOK || codes[1] != http.StatusTooManyRequests {
		t.Fatalf("codes = %v, attendu [200 429]", codes)
	}
}

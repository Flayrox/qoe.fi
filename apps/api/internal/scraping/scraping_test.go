package scraping

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestClassements(t *testing.T) {
	if !IsSearchBot("Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)") {
		t.Fatal("Googlebot doit être reconnu")
	}
	if !IsSearchBot("bingbot/2.0") {
		t.Fatal("Bingbot doit être reconnu")
	}
	if IsSearchBot("Mozilla/5.0 (Macintosh) Chrome/120") {
		t.Fatal("un navigateur ne doit pas être un moteur de recherche")
	}
	if !IsAutomatedAgent("python-requests/2.31") || !IsAutomatedAgent("curl/8.0") || !IsAutomatedAgent("") {
		t.Fatal("agents automatisés attendus")
	}
	if IsAutomatedAgent("Mozilla/5.0 (iPhone) Mobile/15E148") {
		t.Fatal("un navigateur mobile ne doit pas être classé automatisé")
	}
	if !IsSuspiciousPath("/.env") || !IsSuspiciousPath("/wp-admin/install.php") || !IsSuspiciousPath("/v1/../etc/passwd") {
		t.Fatal("chemins suspects attendus")
	}
	if IsSuspiciousPath("/v1/articles/mon-article") {
		t.Fatal("un chemin d'article normal ne doit pas être suspect")
	}
	if !IsExemptPath("/health") || !IsExemptPath("/v1/admin/security/overview") || IsExemptPath("/v1/articles") {
		t.Fatal("exemptions incorrectes")
	}
	if !IsPublicFormPath("/v1/home/subscribe") || !IsPublicFormPath("/v1/publications/mon-media/subscribe") || IsPublicFormPath("/v1/articles") {
		t.Fatal("chemins de formulaires publics incorrects")
	}
}

func TestMiddlewareBloqueBalayageEtRafale(t *testing.T) {
	d := New(nil, nil)
	h := d.Middleware(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusOK) }))

	// Chemin suspect : bloqué immédiatement.
	req := httptest.NewRequest(http.MethodGet, "http://api.test/.env", nil)
	req.Header.Set("User-Agent", "Mozilla/5.0")
	req.RemoteAddr = "203.0.113.5:1234"
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusTooManyRequests {
		t.Fatalf("balayage: code = %d, attendu 429", rec.Code)
	}

	// IP bloquée : même une requête normale est refusée ensuite.
	okReq := httptest.NewRequest(http.MethodGet, "http://api.test/v1/articles", nil)
	okReq.Header.Set("User-Agent", "Mozilla/5.0")
	okReq.RemoteAddr = "203.0.113.5:1234"
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, okReq)
	if rec.Code != http.StatusTooManyRequests {
		t.Fatalf("IP bloquée: code = %d, attendu 429", rec.Code)
	}

	// Rafale anonyme : au-delà du seuil, 429.
	ip := "198.51.100.7:4321"
	var blocked bool
	for i := 0; i < anonIPPerMinute+5; i++ {
		req := httptest.NewRequest(http.MethodGet, "http://api.test/v1/articles", nil)
		req.Header.Set("User-Agent", "Mozilla/5.0")
		req.RemoteAddr = ip
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code == http.StatusTooManyRequests {
			blocked = true
			break
		}
	}
	if !blocked {
		t.Fatal("rafale anonyme non bloquée")
	}

	// Moteur de recherche légitime : jamais bloqué même après beaucoup de requêtes.
	botIP := "192.0.2.9:1111"
	for i := 0; i < anonIPPerMinute+20; i++ {
		req := httptest.NewRequest(http.MethodGet, "http://api.test/v1/articles", nil)
		req.Header.Set("User-Agent", "Mozilla/5.0 (compatible; Googlebot/2.1)")
		req.RemoteAddr = botIP
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("Googlebot bloqué à la requête %d (code %d)", i, rec.Code)
		}
	}

	// Agent automatisé inconnu : bloqué après un petit seuil.
	agentIP := "192.0.2.50:9999"
	blocked = false
	for i := 0; i < unknownAgentPerMin+3; i++ {
		req := httptest.NewRequest(http.MethodGet, "http://api.test/v1/articles", nil)
		req.Header.Set("User-Agent", "python-requests/2.31")
		req.RemoteAddr = agentIP
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code == http.StatusTooManyRequests {
			blocked = true
			break
		}
	}
	if !blocked {
		t.Fatal("agent automatisé non bloqué")
	}

	// Requête authentifiée : hors comptage anonyme.
	authIP := "198.51.100.99:1111"
	for i := 0; i < anonIPPerMinute+10; i++ {
		req := httptest.NewRequest(http.MethodGet, "http://api.test/v1/articles", nil)
		req.Header.Set("Authorization", "Bearer x")
		req.Header.Set("User-Agent", "Mozilla/5.0")
		req.RemoteAddr = authIP
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("requête authentifiée bloquée à %d", i)
		}
	}
}

func TestRejectAutomatedAgent(t *testing.T) {
	h := RejectAutomatedAgent(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusOK) }))
	cases := []struct {
		ua   string
		want int
	}{
		{"python-requests/2.31", http.StatusForbidden},
		{"curl/8.0", http.StatusForbidden},
		{"Mozilla/5.0 (Macintosh; Intel Mac OS X) AppleWebKit/537.36 Chrome/120", http.StatusOK},
		{"Mozilla/5.0 (compatible; Googlebot/2.1)", http.StatusOK},
		{"", http.StatusOK},
	}
	for _, tc := range cases {
		req := httptest.NewRequest(http.MethodPost, "http://api.test/v1/home/subscribe", nil)
		if tc.ua != "" {
			req.Header.Set("User-Agent", tc.ua)
		}
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != tc.want {
			t.Errorf("UA %q: code = %d, attendu %d", tc.ua, rec.Code, tc.want)
		}
	}
}

func TestBlocExpire(t *testing.T) {
	d := New(nil, nil)
	now := time.Now()
	d.now = func() time.Time { return now }
	d.localBlocks["203.0.113.9"] = now.Add(BlockDuration)
	if _, ok := d.blockedUntil("203.0.113.9"); !ok {
		t.Fatal("blocage attendu")
	}
	now = now.Add(BlockDuration + time.Second)
	if until, ok := d.blockedUntil("203.0.113.9"); !ok || until.After(now) {
		t.Fatal("le blocage doit expirer")
	}
}

func TestInternalDockerIPExempt(t *testing.T) {
	d := New(nil, nil)
	h := d.Middleware(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusOK) }))

	for _, addr := range []string{"172.19.0.9:44123", "10.0.1.5:1234", "127.0.0.1:8080"} {
		for i := 0; i < unknownAgentPerMin+15; i++ {
			req := httptest.NewRequest(http.MethodGet, "http://api.test/v1/home/feed", nil)
			req.RemoteAddr = addr // UA vide intentionnellement (appel SSR interne)
			rec := httptest.NewRecorder()
			h.ServeHTTP(rec, req)
			if rec.Code != http.StatusOK {
				t.Fatalf("IP interne %s bloquée à la requête %d (code %d)", addr, i, rec.Code)
			}
		}
	}

	// Contrôle : une IP publique avec UA vide reste bloquée après unknownAgentPerMin.
	blocked := false
	for i := 0; i < unknownAgentPerMin+3; i++ {
		req := httptest.NewRequest(http.MethodGet, "http://api.test/v1/home/feed", nil)
		req.RemoteAddr = "192.0.2.50:9999"
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code == http.StatusTooManyRequests {
			blocked = true
			break
		}
	}
	if !blocked {
		t.Fatal("une IP publique avec UA vide doit rester bloquée")
	}
}

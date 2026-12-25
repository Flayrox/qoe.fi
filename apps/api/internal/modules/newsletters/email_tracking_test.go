package newsletters

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
	db "github.com/qoefi/api/internal/database"
	"github.com/qoefi/api/internal/emailtrack"
	"github.com/qoefi/api/internal/middleware"
	"github.com/qoefi/api/internal/workers"
)

func newTrackingRouter(t *testing.T) http.Handler {
	t.Helper()
	middleware.SetAuthzResolver(middleware.NewDBInputsResolver(poolTest))
	svc := NewService(db.New(poolTest), nil)
	svc.SetPool(poolTest)
	h := NewHandler(svc)
	r := chi.NewRouter()
	h.Register(r)
	h.RegisterPublic(r)
	return r
}

func TestHTTP_EmailClickRedirectAndStats(t *testing.T) {
	ctx := context.Background()
	seedNewsletterEnv(t, ctx)
	if _, err := poolTest.Exec(ctx, `DELETE FROM "EmailClick" WHERE "publisherId" = $1`, pubID); err != nil {
		t.Fatalf("cleanup clicks: %v", err)
	}
	if _, err := poolTest.Exec(ctx, `DELETE FROM "EmailTrackedLink" WHERE "publisherId" = $1`, pubID); err != nil {
		t.Fatalf("cleanup links: %v", err)
	}
	t.Cleanup(func() {
		_, _ = poolTest.Exec(context.Background(), `DELETE FROM "EmailClick" WHERE "publisherId" = $1`, pubID)
		_, _ = poolTest.Exec(context.Background(), `DELETE FROM "EmailTrackedLink" WHERE "publisherId" = $1`, pubID)
	})

	r := newTrackingRouter(t)

	// Statistiques sans authentification : refus.
	if w := nlReq(r, http.MethodGet, "/v1/newsletters/stats?publisherId="+pubID, "", ""); w.Code != http.StatusUnauthorized {
		t.Fatalf("stats sans auth = %d, attendu 401", w.Code)
	}

	// Un lien suivi émis pour un abonné.
	htmlOut, _ := emailtrack.TrackHTMLText(ctx, poolTest,
		emailtrack.MessageRef{Type: emailtrack.TypeNewsletterIssue, ID: "issue_track", PublisherID: pubID},
		"reader@test.dev", "https://api.qoe.test",
		`<p><a href="https://example.test/article">Lire l'article</a></p>`, "", nil)
	idx := strings.Index(htmlOut, emailtrack.ClickPathPrefix)
	if idx < 0 {
		t.Fatalf("lien suivi absent : %s", htmlOut)
	}
	token := htmlOut[idx+len(emailtrack.ClickPathPrefix):]
	if end := strings.IndexAny(token, "\"' <"); end >= 0 {
		token = token[:end]
	}

	// Jeton inconnu : 404 propre.
	w404 := nlReq(r, http.MethodGet, "/v1/email/click/jeton-inconnu", "", "")
	if w404.Code != http.StatusNotFound {
		t.Fatalf("jeton inconnu = %d, attendu 404", w404.Code)
	}

	// Redirection 302 vers la destination stockée, sans cache ni referer.
	w := nlReq(r, http.MethodGet, "/v1/email/click/"+token, "", "")
	if w.Code != http.StatusFound {
		t.Fatalf("clic = %d, attendu 302 (%s)", w.Code, w.Body.String())
	}
	if loc := w.Header().Get("Location"); loc != "https://example.test/article" {
		t.Fatalf("Location = %q, attendu https://example.test/article", loc)
	}
	if w.Header().Get("Cache-Control") != "no-store" {
		t.Errorf("Cache-Control = %q, attendu no-store", w.Header().Get("Cache-Control"))
	}
	if w.Header().Get("Referrer-Policy") != "no-referrer" {
		t.Errorf("Referrer-Policy = %q, attendu no-referrer", w.Header().Get("Referrer-Policy"))
	}

	// Statistiques du propriétaire : 1 clic, 1 destinataire, 1 lien.
	wStats := nlReq(r, http.MethodGet, "/v1/newsletters/stats?publisherId="+pubID, ownerID, "")
	if wStats.Code != http.StatusOK {
		t.Fatalf("stats owner = %d, attendu 200 (%s)", wStats.Code, wStats.Body.String())
	}
	var stats emailtrack.PublisherStats
	if err := json.Unmarshal(wStats.Body.Bytes(), &stats); err != nil {
		t.Fatalf("decode stats: %v", err)
	}
	if stats.Clicks != 1 || stats.UniqueRecipients != 1 || len(stats.Links) != 1 {
		t.Fatalf("stats inattendues : %+v", stats)
	}
	if stats.Links[0].URL != "https://example.test/article" || stats.Links[0].Clicks != 1 {
		t.Fatalf("lien inattendu : %+v", stats.Links[0])
	}

	// Un étranger ne voit pas les statistiques de la publication.
	wStranger := nlReq(r, http.MethodGet, "/v1/newsletters/stats?publisherId="+pubID, stranger, "")
	if wStranger.Code != http.StatusForbidden {
		t.Fatalf("stats étranger = %d, attendu 403", wStranger.Code)
	}

	// La désinscription en un clic reste directe et fonctionnelle.
	sig := workers.SignUnsubscribe(pubID, "reader@test.dev")
	if wUnsub := nlReq(r, http.MethodPost,
		"/v1/newsletters/unsubscribe?pub="+pubID+"&email=reader@test.dev&sig="+sig,
		"", "List-Unsubscribe=One-Click"); wUnsub.Code != http.StatusOK {
		t.Fatalf("désinscription one-click = %d, attendu 200", wUnsub.Code)
	}
}

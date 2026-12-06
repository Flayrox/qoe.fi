package newsletters

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	db "github.com/qoefi/api/internal/database"
	"github.com/qoefi/api/internal/middleware"
	"github.com/qoefi/api/internal/workers"
)

// Tests HTTP du handler newsletters : auth requise, CRUD brouillon, envoi
// (avec erreur claire hors DRAFT), désabonnement public, et rate-limit
// anti-spam sur /send quand un limiteur Redis est branché.

func newHTTPRouter(t *testing.T, withSendLimit bool) http.Handler {
	t.Helper()
	// Même resolver que le serveur réel : le garde newsletter résout la
	// permission média (ou PERSONAL) au lieu de refuser faute de preuve.
	middleware.SetAuthzResolver(middleware.NewDBInputsResolver(poolTest))
	h := NewHandler(NewService(db.New(poolTest), nil))
	if withSendLimit {
		h.SetSendRateLimit(nil, time.Hour, 2) // rc nil → middleware no-op
	}
	r := chi.NewRouter()
	h.Register(r)
	h.RegisterPublic(r)
	return r
}

func nlReq(r http.Handler, method, path, userID, body string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	if userID != "" {
		ctx := context.WithValue(req.Context(), middleware.UserIDKey, userID)
		req = req.WithContext(ctx)
	}
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)
	return w
}

// Le digest ne doit jamais être généré sans authentification, ni tenter une
// requête DB quand le corps JSON est invalide. Ces deux gardes se testent sans
// base : elles s'arrêtent avant le service.
func TestHTTP_NewsletterDigestValidation(t *testing.T) {
	r := newHTTPRouter(t, false)

	w := nlReq(r, http.MethodPost, "/v1/newsletters/digest", "", `{"publisherId":"pub_1"}`)
	if w.Code != http.StatusUnauthorized {
		t.Fatalf("digest sans auth = %d, attendu 401", w.Code)
	}

	w = nlReq(r, http.MethodPost, "/v1/newsletters/digest", ownerID, `{oops`)
	if w.Code != http.StatusBadRequest {
		t.Fatalf("digest JSON invalide = %d, attendu 400", w.Code)
	}
}

func TestHTTP_NewsletterAuthRequired(t *testing.T) {
	ctx := context.Background()
	seedNewsletterEnv(t, ctx)
	r := newHTTPRouter(t, false)

	// Sans userID dans le contexte → 401 sur toutes les routes créateur.
	for _, tc := range []struct{ method, path string }{
		{http.MethodGet, "/v1/newsletters"},
		{http.MethodPost, "/v1/newsletters"},
		{http.MethodPost, "/v1/newsletters/x/send"},
	} {
		w := nlReq(r, tc.method, tc.path, "", `{}`)
		if w.Code != http.StatusUnauthorized {
			t.Fatalf("%s %s = %d, attendu 401", tc.method, tc.path, w.Code)
		}
	}

	// Le désabonnement exige une signature HMAC valide (RFC 8058 anti-IDOR).
	// 1. Sans signature -> 403 Forbidden.
	wNoSig := nlReq(r, http.MethodGet, "/v1/newsletters/unsubscribe?pub="+pubID+"&email=reader@test.dev", "", "")
	if wNoSig.Code != http.StatusForbidden {
		t.Fatalf("unsubscribe without sig = %d, want 403", wNoSig.Code)
	}

	// 2. Avec signature falsifiée -> 403 Forbidden.
	wBadSig := nlReq(r, http.MethodGet, "/v1/newsletters/unsubscribe?pub="+pubID+"&email=reader@test.dev&sig=bad_sig_123", "", "")
	if wBadSig.Code != http.StatusForbidden {
		t.Fatalf("unsubscribe with bad sig = %d, want 403", wBadSig.Code)
	}

	// 3. Avec signature valide en GET.
	validSig := workers.SignUnsubscribe(pubID, "reader@test.dev")
	w := nlReq(r, http.MethodGet, "/v1/newsletters/unsubscribe?publisherId="+pubID+"&email=reader@test.dev&sig="+validSig, "", "")
	if w.Code != http.StatusOK || !strings.Contains(w.Body.String(), "désabonné") {
		t.Fatalf("unsubscribe GET = %d %s", w.Code, w.Body.String())
	}

	// 4. Avec signature valide en POST RFC 8058 (One-Click).
	wPost := nlReq(r, http.MethodPost, "/v1/newsletters/unsubscribe?pub="+pubID+"&email=reader@test.dev&sig="+validSig, "", "List-Unsubscribe=One-Click")
	if wPost.Code != http.StatusOK || !strings.Contains(wPost.Body.String(), "Unsubscribed successfully") {
		t.Fatalf("unsubscribe POST RFC 8058 = %d %s", wPost.Code, wPost.Body.String())
	}
}

func TestHTTP_NewsletterCrudAndSend(t *testing.T) {
	ctx := context.Background()
	seedNewsletterEnv(t, ctx)
	r := newHTTPRouter(t, false)

	// JSON invalide → 400.
	w := nlReq(r, http.MethodPost, "/v1/newsletters", ownerID, "{oops")
	if w.Code != http.StatusBadRequest {
		t.Fatalf("create json = %d, attendu 400", w.Code)
	}

	// Création d'un brouillon.
	w = nlReq(r, http.MethodPost, "/v1/newsletters", ownerID,
		`{"publisherId":"`+pubID+`","subject":"Sujet","previewText":"Aperçu","html":"<p>Bonjour</p>"}`)
	if w.Code != http.StatusOK || !strings.Contains(w.Body.String(), `"status":"DRAFT"`) {
		t.Fatalf("create = %d %s", w.Code, w.Body.String())
	}
	var id string
	_ = poolTest.QueryRow(ctx, `SELECT id FROM "NewsletterIssue" LIMIT 1`).Scan(&id)

	// Liste.
	w = nlReq(r, http.MethodGet, "/v1/newsletters?publisherId="+pubID, ownerID, "")
	if w.Code != http.StatusOK || !strings.Contains(w.Body.String(), "Sujet") {
		t.Fatalf("list = %d %s", w.Code, w.Body.String())
	}

	// Mise à jour du brouillon.
	w = nlReq(r, http.MethodPatch, "/v1/newsletters/"+id, ownerID,
		`{"publisherId":"`+pubID+`","subject":"Sujet 2","html":"<p>MàJ</p>"}`)
	if w.Code != http.StatusOK || !strings.Contains(w.Body.String(), "Sujet 2") {
		t.Fatalf("update = %d %s", w.Code, w.Body.String())
	}

	// Envoi → SENDING.
	w = nlReq(r, http.MethodPost, "/v1/newsletters/"+id+"/send", ownerID, "")
	if w.Code != http.StatusOK {
		t.Fatalf("send = %d %s", w.Code, w.Body.String())
	}

	// Second envoi (issue plus DRAFT) → 400 avec message clair (anti-spam).
	w = nlReq(r, http.MethodPost, "/v1/newsletters/"+id+"/send", ownerID, "")
	if w.Code != http.StatusBadRequest || !strings.Contains(w.Body.String(), "brouillons") {
		t.Fatalf("second send = %d %s, attendu 400 errNotDraft", w.Code, w.Body.String())
	}

	// Suppression d'un brouillon (en créer un autre d'abord).
	w = nlReq(r, http.MethodPost, "/v1/newsletters", ownerID,
		`{"publisherId":"`+pubID+`","subject":"À supprimer","html":"<p>x</p>"}`)
	if w.Code != http.StatusOK {
		t.Fatalf("create 2 = %d", w.Code)
	}
	var id2 string
	_ = poolTest.QueryRow(ctx, `SELECT id FROM "NewsletterIssue" WHERE subject = 'À supprimer'`).Scan(&id2)
	w = nlReq(r, http.MethodDelete, "/v1/newsletters/"+id2, ownerID, "")
	if w.Code != http.StatusOK {
		t.Fatalf("delete = %d %s", w.Code, w.Body.String())
	}
	var remain int
	_ = poolTest.QueryRow(ctx, `SELECT COUNT(*) FROM "NewsletterIssue"`).Scan(&remain)
	if remain != 1 {
		t.Fatalf("issues restantes = %d, attendu 1", remain)
	}
}

func TestHTTP_NewsletterForbiddenForStranger(t *testing.T) {
	ctx := context.Background()
	seedNewsletterEnv(t, ctx)
	r := newHTTPRouter(t, false)

	// L'étranger (pas owner de la publication) ne peut pas lister la
	// publication de l'owner → 403.
	w := nlReq(r, http.MethodGet, "/v1/newsletters?publisherId="+pubID, stranger, "")
	if w.Code != http.StatusForbidden {
		t.Fatalf("list étranger = %d, attendu 403", w.Code)
	}
}

func TestHTTP_NewsletterSendRateLimited(t *testing.T) {
	ctx := context.Background()
	seedNewsletterEnv(t, ctx)

	// rc nil → le middleware est no-op : le rate-limit ne bloque rien, mais
	// le chemin de montage (route avec middleware) est exercé.
	r := newHTTPRouter(t, true)
	w := nlReq(r, http.MethodPost, "/v1/newsletters/nonexistent/send", ownerID, "")
	// Issue inexistante → le garde fail-closed refuse AVANT le handler (403),
	// sans révéler si l'édition existe. Le routeur est bien monté.
	if w.Code != http.StatusForbidden {
		t.Fatalf("send route limitée = %d %s, attendu 403 (garde fail-closed)", w.Code, w.Body.String())
	}
}

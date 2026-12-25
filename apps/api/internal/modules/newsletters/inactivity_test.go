package newsletters

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
	db "github.com/qoefi/api/internal/database"
	"github.com/qoefi/api/internal/modules/articles"
)

func newInactivityRouter(svc *Service) http.Handler {
	h := NewHandler(svc)
	r := chi.NewRouter()
	h.Register(r)
	h.RegisterPublic(r)
	return r
}

func keepReq(r http.Handler, method, path string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, path, nil)
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)
	return w
}

func TestKeepLink_SignatureAndReactivation(t *testing.T) {
	ctx := context.Background()
	seedNewsletterEnv(t, ctx)
	const email = "pause@test.dev"
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "Subscriber" (id, email, "publisherId", "receiveArticles", "isPaused",
			"pausedAt", "pauseReason", "inactivityReminderSentAt", "lastActivityAt",
			"confirmedAt", locale, "createdAt", "updatedAt")
		VALUES ('sub_pause_keep', $1, $2, false, true,
			now() - interval '10 days', 'inactivity', now() - interval '40 days',
			now() - interval '200 days', now() - interval '200 days', 'fr', now(), now())`,
		email, pubID); err != nil {
		t.Fatalf("seed paused: %v", err)
	}
	svc := NewService(db.New(poolTest), nil)
	svc.SetPool(poolTest)
	r := newInactivityRouter(svc)
	sig := articles.SignKeep(pubID, email)
	if sig == "" {
		t.Fatal("signature keep vide")
	}
	validPath := "/v1/newsletters/keep?pub=" + pubID + "&email=" + email + "&sig=" + sig

	// Signature falsifiée : 403 avant toute lecture/écriture.
	wBad := keepReq(r, http.MethodGet, validPath+"x")
	if wBad.Code != http.StatusForbidden {
		t.Fatalf("keep sig invalide = %d, attendu 403", wBad.Code)
	}

	// GET valide : page de succès et abonnement réactivé, rappel/pause effacés.
	w := keepReq(r, http.MethodGet, validPath)
	if w.Code != http.StatusOK || !strings.Contains(w.Body.String(), "restez abonné") {
		t.Fatalf("keep GET = %d %s", w.Code, w.Body.String())
	}
	var receive, paused bool
	var pausedAt, reminder, lastActivity *string
	if err := poolTest.QueryRow(ctx, `
		SELECT "receiveArticles", "isPaused", "pausedAt"::text, "inactivityReminderSentAt"::text, "lastActivityAt"::text
		FROM "Subscriber" WHERE id = 'sub_pause_keep'`).Scan(&receive, &paused, &pausedAt, &reminder, &lastActivity); err != nil {
		t.Fatalf("read subscriber: %v", err)
	}
	if !receive || paused || pausedAt != nil || reminder != nil || lastActivity == nil {
		t.Fatalf("réactivation incomplète: receive=%v paused=%v pausedAt=%v reminder=%v lastActivity=%v",
			receive, paused, pausedAt, reminder, lastActivity)
	}

	// Déjà désabonné : le lien ne réabonne jamais.
	const optout = "optout@test.dev"
	wOpt := keepReq(r, http.MethodGet, "/v1/newsletters/keep?pub="+pubID+"&email="+optout+"&sig="+articles.SignKeep(pubID, optout))
	if wOpt.Code != http.StatusOK || !strings.Contains(wOpt.Body.String(), "non réactivé") {
		t.Fatalf("keep désabonné = %d %s", wOpt.Code, wOpt.Body.String())
	}
	_ = poolTest.QueryRow(ctx, `SELECT "receiveArticles" FROM "Subscriber" WHERE email = $1`, optout).Scan(&receive)
	if receive {
		t.Fatal("un désabonné a été réabonné par le lien keep")
	}

	// Adresse sous opposition (désinscription durable) : jamais réactivée, même en pause.
	const suppressed = "oppose@test.dev"
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "Subscriber" (id, email, "publisherId", "receiveArticles", "isPaused", "pauseReason", "confirmedAt", "createdAt", "updatedAt")
		VALUES ('sub_supp_keep', $1, $2, false, true, 'inactivity', now() - interval '200 days', now(), now())`, suppressed, pubID); err != nil {
		t.Fatalf("seed suppressed: %v", err)
	}
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "EmailSuppression" (id, email, scope, "publisherId", reason, source)
		VALUES ('supp_keep_1', $1, 'publisher', $2, 'unsubscribe', 'test')`, suppressed, pubID); err != nil {
		t.Fatalf("seed suppression: %v", err)
	}
	wSupp := keepReq(r, http.MethodGet, "/v1/newsletters/keep?pub="+pubID+"&email="+suppressed+"&sig="+articles.SignKeep(pubID, suppressed))
	if wSupp.Code != http.StatusOK || !strings.Contains(wSupp.Body.String(), "non réactivé") {
		t.Fatalf("keep supprimé = %d %s", wSupp.Code, wSupp.Body.String())
	}
	var suppPaused bool
	_ = poolTest.QueryRow(ctx, `SELECT "isPaused" FROM "Subscriber" WHERE id = 'sub_supp_keep'`).Scan(&suppPaused)
	if !suppPaused {
		t.Fatal("une adresse sous opposition a été sortie de pause")
	}

	// Inconnu : 404.
	const unknown = "inconnu@test.dev"
	wUnknown := keepReq(r, http.MethodGet, "/v1/newsletters/keep?pub="+pubID+"&email="+unknown+"&sig="+articles.SignKeep(pubID, unknown))
	if wUnknown.Code != http.StatusNotFound || !strings.Contains(wUnknown.Body.String(), "introuvable") {
		t.Fatalf("keep inconnu = %d %s", wUnknown.Code, wUnknown.Body.String())
	}

	// POST (texte simple) sur un abonné actif : 200 Subscription kept.
	wPost := keepReq(r, http.MethodPost, "/v1/newsletters/keep?pub="+pubID+"&email=reader@test.dev&sig="+articles.SignKeep(pubID, "reader@test.dev"))
	if wPost.Code != http.StatusOK || !strings.Contains(wPost.Body.String(), "Subscription kept") {
		t.Fatalf("keep POST = %d %s", wPost.Code, wPost.Body.String())
	}
}

func TestKeepLink_EnglishLocale(t *testing.T) {
	ctx := context.Background()
	seedNewsletterEnv(t, ctx)
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "Subscriber" (id, email, "publisherId", locale, "receiveArticles", "confirmedAt", "createdAt", "updatedAt")
		VALUES ('sub_en_keep', 'english@test.dev', $1, 'en', true, now(), now(), now())`, pubID); err != nil {
		t.Fatalf("seed: %v", err)
	}
	svc := NewService(db.New(poolTest), nil)
	svc.SetPool(poolTest)
	r := newInactivityRouter(svc)
	w := keepReq(r, http.MethodGet, "/v1/newsletters/keep?pub="+pubID+"&email=english@test.dev&sig="+articles.SignKeep(pubID, "english@test.dev"))
	if w.Code != http.StatusOK || !strings.Contains(w.Body.String(), "still subscribed") {
		t.Fatalf("keep EN = %d %s", w.Code, w.Body.String())
	}
}

func TestUnsubscribeClearsPauseAndRecordsActivity(t *testing.T) {
	ctx := context.Background()
	seedNewsletterEnv(t, ctx)
	if _, err := poolTest.Exec(ctx, `
		UPDATE "Subscriber"
		SET "isPaused" = true, "pausedAt" = now() - interval '5 days', "pauseReason" = 'inactivity',
		    "inactivityReminderSentAt" = now() - interval '35 days'
		WHERE id = 'sub_1'`); err != nil {
		t.Fatalf("seed paused: %v", err)
	}
	svc := NewService(db.New(poolTest), nil)
	svc.SetPool(poolTest)
	if err := svc.Unsubscribe(ctx, pubID, "reader@test.dev"); err != nil {
		t.Fatalf("unsubscribe: %v", err)
	}
	var receive, paused bool
	var pausedAt, reminder, lastActivity *string
	if err := poolTest.QueryRow(ctx, `
		SELECT "receiveArticles", "isPaused", "pausedAt"::text, "inactivityReminderSentAt"::text, "lastActivityAt"::text
		FROM "Subscriber" WHERE id = 'sub_1'`).Scan(&receive, &paused, &pausedAt, &reminder, &lastActivity); err != nil {
		t.Fatalf("read: %v", err)
	}
	if receive || paused || pausedAt != nil || reminder != nil || lastActivity == nil {
		t.Fatalf("désinscription incomplète: receive=%v paused=%v pausedAt=%v reminder=%v lastActivity=%v",
			receive, paused, pausedAt, reminder, lastActivity)
	}
}

package creator

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	db "github.com/qoefi/api/internal/database"
	authmw "github.com/qoefi/api/internal/middleware"
	"github.com/qoefi/api/internal/modules/billing"
	"github.com/qoefi/api/internal/modules/mediaassets"
)

// TestCreatorAPI_ParityRoutesScope vérifie le moindre privilège des routes
// ajoutées pour la parité studio : lecture, écriture, analytique.
func TestCreatorAPI_ParityRoutesScope(t *testing.T) {
	r := chi.NewRouter()
	h := NewHandler(nil, nil, "")
	h.RegisterAPIKey(r)

	cases := []struct {
		method, path string
		scopes       []string
	}{
		{http.MethodGet, "/v1/creator/agenda", []string{authmw.ScopeAnalytics}},
		{http.MethodGet, "/v1/creator/schedule", []string{authmw.ScopeAnalytics}},
		{http.MethodGet, "/v1/creator/media", []string{authmw.ScopeAnalytics}},
		{http.MethodGet, "/v1/creator/newsletters", []string{authmw.ScopeAnalytics}},
		{http.MethodGet, "/v1/creator/stats", []string{authmw.ScopeRead}},
		{http.MethodGet, "/v1/creator/revenue", []string{authmw.ScopeRead}},
		{http.MethodGet, "/v1/creator/newsletters/stats", []string{authmw.ScopeRead}},
		{http.MethodPost, "/v1/creator/agenda/entries", []string{authmw.ScopeRead}},
		{http.MethodPatch, "/v1/creator/agenda/entries/x", []string{authmw.ScopeRead}},
		{http.MethodDelete, "/v1/creator/agenda/entries/x", []string{authmw.ScopeRead}},
	}
	for _, tc := range cases {
		req := httptest.NewRequest(tc.method, tc.path, nil)
		req = req.WithContext(context.WithValue(req.Context(), authmw.ScopesKey, tc.scopes))
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		if w.Code != http.StatusForbidden {
			t.Errorf("%s %s avec scopes %v : code %d, attendu 403", tc.method, tc.path, tc.scopes, w.Code)
		}
	}
}

func parityTestRouter(t *testing.T, withMedia bool) http.Handler {
	t.Helper()
	h := NewHandler(poolTest, nil, "").WithBilling(billing.NewService(poolTest), nil)
	if withMedia {
		h.WithMediaUpload(nil, mediaassets.NewService(poolTest))
	}
	r := chi.NewRouter()
	r.Group(func(api chi.Router) {
		api.Use(authmw.APIKeyAuth(db.New(poolTest)))
		h.RegisterAPIKey(api)
	})
	return r
}

func TestCreatorAPI_ParityEndpoints(t *testing.T) {
	requirePool(t)
	ctx := context.Background()
	if _, err := poolTest.Exec(ctx, `TRUNCATE TABLE
		"EmailClick", "EmailTrackedLink",
		"ReadingSession", "AgendaPreference", "AgendaEntry",
		"NewsletterIssue", "Subscriber", "MediaAsset",
		"ApiKey", "Article", "Category", "_CoAuthors", "Publisher", "User" CASCADE`); err != nil {
		t.Fatalf("truncate: %v", err)
	}

	pubID := "pub_parity_001"
	userID := "00000000-0000-0000-0000-00000000f001"
	if _, err := poolTest.Exec(ctx,
		`INSERT INTO "Publisher" (id, type, name, slug, "createdAt", "updatedAt")
		 VALUES ($1, 'PERSONAL', 'Parité', 'parite', now(), now())`, pubID); err != nil {
		t.Fatalf("publication: %v", err)
	}
	if _, err := poolTest.Exec(ctx,
		`INSERT INTO "User" (id, email, username, name, role, "publisherId", "createdAt", "updatedAt")
		 VALUES ($1, 'parite@test.dev', 'parite', 'Parité', 'creator', $2, now(), now())`,
		userID, pubID); err != nil {
		t.Fatalf("user: %v", err)
	}
	if _, err := poolTest.Exec(ctx,
		`INSERT INTO "Category" (id, name, slug, description, "publisherId")
		 VALUES ('cat_parity', 'Parité', 'parite-cat', NULL, $1)`, pubID); err != nil {
		t.Fatalf("category: %v", err)
	}
	schedAt := time.Now().UTC().Add(2 * time.Hour)
	for _, a := range []struct {
		id, title, status string
		published         bool
		scheduled         *time.Time
	}{
		{"art_parity_draft", "Brouillon parité", "DRAFT", false, nil},
		{"art_parity_sched", "Programmé parité", "SCHEDULED", false, &schedAt},
		{"art_parity_pub", "Publié parité", "PUBLISHED", true, nil},
	} {
		if _, err := poolTest.Exec(ctx, `
			INSERT INTO "Article" (id, title, slug, content, published, visibility,
			                       "readingTime", status, "publisherId", "authorId",
			                       "categoryId", "scheduledAt", "createdAt", "updatedAt")
			VALUES ($1, $2, $3, '<p>Contenu de test ' || $2 || '</p>', $4, 'PUBLIC',
			        3, $5, $6, $7, 'cat_parity', $8,
			        now() - interval '1 day', now())`,
			a.id, a.title, strings.ReplaceAll(a.id, "_", "-"), a.published, a.status,
			pubID, userID, a.scheduled); err != nil {
			t.Fatalf("article %s: %v", a.id, err)
		}
	}
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "ReadingSession" (id, "articleId", source, status, "scrollDepth", "dwellSeconds", "createdAt")
		VALUES ('rs_parity_1', 'art_parity_pub', 'direct', 'completed', 80, 120, now() - interval '1 hour'),
		       ('rs_parity_2', 'art_parity_pub', 'feed', 'skipped', 30, 20, now() - interval '2 hours')`); err != nil {
		t.Fatalf("reading session: %v", err)
	}
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "Subscriber" (id, email, status, "isActive", "isPremium", "receiveArticles",
		                          "publisherId", "createdAt", "updatedAt")
		VALUES ('sub_parity_1', 'abonne@test.dev', 'ACTIVE', true, true, true, $1, now(), now())`, pubID); err != nil {
		t.Fatalf("subscriber: %v", err)
	}
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "AgendaEntry" (id, "userId", "publisherId", kind, title, notes, "dueAt", "createdAt", "updatedAt")
		VALUES ('agenda_parity_1', $1::uuid, $2, 'deadline', 'Échéance parité', 'Relire', now() + interval '3 days', now(), now())`,
		userID, pubID); err != nil {
		t.Fatalf("agenda entry: %v", err)
	}
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "NewsletterIssue" (id, "publisherId", subject, html, status,
		                               "totalRecipients", "sentCount", "failedCount",
		                               "createdAt", "updatedAt")
		VALUES ('nl_parity_1', $1, 'Lettre parité', '<p>Bonjour</p>', 'SENT', 10, 9, 1, now(), now())`, pubID); err != nil {
		t.Fatalf("newsletter: %v", err)
	}

	r := parityTestRouter(t, true)
	key := insertAPIKey(t, userID, "parite", authmw.AllScopes)
	do := func(method, path, body string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(method, path, strings.NewReader(body))
		req.Header.Set("Authorization", "Bearer "+key)
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		return w
	}

	// Agenda : articles + échéance + préférences.
	w := do(http.MethodGet, "/v1/creator/agenda", "")
	if w.Code != http.StatusOK {
		t.Fatalf("agenda = %d %s", w.Code, w.Body.String())
	}
	var agenda struct {
		Items []struct {
			ID    string `json:"id"`
			Kind  string `json:"kind"`
			State string `json:"state"`
		} `json:"items"`
		Preferences map[string]any `json:"preferences"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &agenda); err != nil {
		t.Fatalf("agenda json: %v", err)
	}
	foundSched, foundEntry := false, false
	for _, it := range agenda.Items {
		if it.ID == "art_parity_sched" && it.State == "scheduled" {
			foundSched = true
		}
		if it.ID == "agenda_parity_1" && it.Kind == "deadline" {
			foundEntry = true
		}
	}
	if !foundSched || !foundEntry {
		t.Fatalf("agenda incomplet (scheduled=%v entry=%v) : %s", foundSched, foundEntry, w.Body.String())
	}
	if agenda.Preferences["timezone"] == nil {
		t.Fatal("préférences d'agenda absentes")
	}

	// Programmation : seul l'article SCHEDULED, trié par scheduledAt.
	w = do(http.MethodGet, "/v1/creator/schedule", "")
	if w.Code != http.StatusOK {
		t.Fatalf("schedule = %d %s", w.Code, w.Body.String())
	}
	var sched struct {
		Items []struct {
			ID string `json:"id"`
		} `json:"items"`
		Total int `json:"total"`
	}
	_ = json.Unmarshal(w.Body.Bytes(), &sched)
	if sched.Total != 1 || len(sched.Items) != 1 || sched.Items[0].ID != "art_parity_sched" {
		t.Fatalf("schedule inattendu : %s", w.Body.String())
	}
	if w := do(http.MethodGet, "/v1/creator/schedule?from=pas-une-date", ""); w.Code != http.StatusBadRequest {
		t.Fatalf("schedule from invalide = %d, attendu 400", w.Code)
	}

	// Statistiques : comptes, abonnés, vues, top articles.
	w = do(http.MethodGet, "/v1/creator/stats?period=30d", "")
	if w.Code != http.StatusOK {
		t.Fatalf("stats = %d %s", w.Code, w.Body.String())
	}
	var stats struct {
		Articles struct {
			Total, Published, Drafts, Scheduled int
		} `json:"articles"`
		Subscribers struct {
			Total, Active, Premium int
		} `json:"subscribers"`
		Views struct {
			Total int `json:"total"`
		} `json:"views"`
		TopArticles []struct {
			ID    string `json:"id"`
			Views int    `json:"views"`
		} `json:"topArticles"`
	}
	_ = json.Unmarshal(w.Body.Bytes(), &stats)
	if stats.Articles.Total < 3 || stats.Articles.Drafts < 1 || stats.Articles.Scheduled < 1 || stats.Articles.Published < 1 {
		t.Fatalf("comptes articles inattendus : %+v", stats.Articles)
	}
	if stats.Subscribers.Total != 1 || stats.Subscribers.Premium != 1 {
		t.Fatalf("abonnés inattendus : %+v", stats.Subscribers)
	}
	if stats.Views.Total < 2 || len(stats.TopArticles) == 0 || stats.TopArticles[0].ID != "art_parity_pub" {
		t.Fatalf("vues/top articles inattendus : %s", w.Body.String())
	}
	if w := do(http.MethodGet, "/v1/creator/stats?period=1y", ""); w.Code != http.StatusBadRequest {
		t.Fatalf("stats period invalide = %d, attendu 400", w.Code)
	}

	// Revenus : forme stable même sans Stripe configuré.
	w = do(http.MethodGet, "/v1/creator/revenue", "")
	if w.Code != http.StatusOK {
		t.Fatalf("revenue = %d %s", w.Code, w.Body.String())
	}
	var rev struct {
		Earnings struct {
			PublisherID string `json:"publisherId"`
		} `json:"earnings"`
		Tiers      []any          `json:"tiers"`
		Commission int            `json:"commissionPercent"`
		Connect    map[string]any `json:"connect"`
	}
	_ = json.Unmarshal(w.Body.Bytes(), &rev)
	if rev.Earnings.PublisherID != pubID || rev.Tiers == nil || rev.Commission != 10 || rev.Connect == nil {
		t.Fatalf("revenus inattendus : %s", w.Body.String())
	}

	// Newsletters et clics.
	w = do(http.MethodGet, "/v1/creator/newsletters", "")
	if w.Code != http.StatusOK || !strings.Contains(w.Body.String(), "nl_parity_1") {
		t.Fatalf("newsletters = %d %s", w.Code, w.Body.String())
	}
	w = do(http.MethodGet, "/v1/creator/newsletters/stats", "")
	if w.Code != http.StatusOK {
		t.Fatalf("newsletters/stats = %d %s", w.Code, w.Body.String())
	}

	// Médiathèque : liste vide mais valide.
	w = do(http.MethodGet, "/v1/creator/media", "")
	if w.Code != http.StatusOK {
		t.Fatalf("media = %d %s", w.Code, w.Body.String())
	}
	var media struct {
		Items []any `json:"items"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &media); err != nil || media.Items == nil {
		t.Fatalf("media json inattendu : %s", w.Body.String())
	}

	// Entrées d'agenda : création, modification, suppression.
	w = do(http.MethodPost, "/v1/creator/agenda/entries", `{"kind":"idea","title":"Idée API","notes":"À creuser"}`)
	if w.Code != http.StatusCreated {
		t.Fatalf("create entry = %d %s", w.Code, w.Body.String())
	}
	var created struct {
		ID string `json:"id"`
	}
	_ = json.Unmarshal(w.Body.Bytes(), &created)
	if created.ID == "" {
		t.Fatalf("id d'entrée absent : %s", w.Body.String())
	}
	w = do(http.MethodPatch, "/v1/creator/agenda/entries/"+created.ID, `{"title":"Idée API modifiée"}`)
	if w.Code != http.StatusOK || !strings.Contains(w.Body.String(), "Idée API modifiée") {
		t.Fatalf("patch entry = %d %s", w.Code, w.Body.String())
	}
	w = do(http.MethodDelete, "/v1/creator/agenda/entries/"+created.ID, "")
	if w.Code != http.StatusOK {
		t.Fatalf("delete entry = %d %s", w.Code, w.Body.String())
	}
	if w := do(http.MethodDelete, "/v1/creator/agenda/entries/"+created.ID, ""); w.Code != http.StatusNotFound {
		t.Fatalf("delete entry inexistante = %d, attendu 404", w.Code)
	}
}

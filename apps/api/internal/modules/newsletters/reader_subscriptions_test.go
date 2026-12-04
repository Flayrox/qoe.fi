package newsletters

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	db "github.com/qoefi/api/internal/database"
	"github.com/qoefi/api/internal/middleware"
)

const testReaderUUID = "11111111-2222-3333-4444-555555555555"

type fakeReaderSubsQuerier struct {
	newsletterQuerier

	userEmail     string
	userEmailErr  error
	listRows      []db.ListReaderSubscriptionsRow
	listErr       error
	lastListArg   db.ListReaderSubscriptionsParams
	resolvedPubID string
	resolvePubErr error
	statusRow     db.GetReaderSubscriptionByPublisherRow
	statusErr     error
	updateRow     db.UpdateReaderSubscriptionRow
	updateErr     error
	lastUpdateArg db.UpdateReaderSubscriptionParams
	deleteID      string
	deleteErr     error
	lastDeleteArg db.DeleteReaderSubscriptionParams
}

func (f *fakeReaderSubsQuerier) GetUserEmail(_ context.Context, _ string) (string, error) {
	return f.userEmail, f.userEmailErr
}

func (f *fakeReaderSubsQuerier) ListReaderSubscriptions(_ context.Context, arg db.ListReaderSubscriptionsParams) ([]db.ListReaderSubscriptionsRow, error) {
	f.lastListArg = arg
	return f.listRows, f.listErr
}

func (f *fakeReaderSubsQuerier) ResolvePublisherIDForSubscription(_ context.Context, _ string) (string, error) {
	return f.resolvedPubID, f.resolvePubErr
}

func (f *fakeReaderSubsQuerier) GetReaderSubscriptionByPublisher(_ context.Context, _ db.GetReaderSubscriptionByPublisherParams) (db.GetReaderSubscriptionByPublisherRow, error) {
	return f.statusRow, f.statusErr
}

func (f *fakeReaderSubsQuerier) UpdateReaderSubscription(_ context.Context, arg db.UpdateReaderSubscriptionParams) (db.UpdateReaderSubscriptionRow, error) {
	f.lastUpdateArg = arg
	return f.updateRow, f.updateErr
}

func (f *fakeReaderSubsQuerier) DeleteReaderSubscription(_ context.Context, arg db.DeleteReaderSubscriptionParams) (string, error) {
	f.lastDeleteArg = arg
	return f.deleteID, f.deleteErr
}

func newReaderSubsRouter(q newsletterQuerier) http.Handler {
	h := NewHandler(NewService(q, nil))
	r := chi.NewRouter()
	h.Register(r)
	return r
}

func doReaderSubsReq(r http.Handler, method, path, userID string, claims map[string]any, body string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	ctx := req.Context()
	if userID != "" {
		ctx = context.WithValue(ctx, middleware.UserIDKey, userID)
	}
	if claims != nil {
		ctx = context.WithValue(ctx, middleware.ClaimsKey, claims)
	}
	req = req.WithContext(ctx)
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)
	return w
}

func TestHTTP_ReaderSubscriptions_AuthRequired(t *testing.T) {
	r := newReaderSubsRouter(&fakeReaderSubsQuerier{})

	cases := []struct {
		method string
		path   string
		body   string
	}{
		{http.MethodGet, "/v1/me/subscriptions", ""},
		{http.MethodGet, "/v1/me/subscriptions/status?publisherId=pub-1", ""},
		{http.MethodPatch, "/v1/me/subscriptions/sub-1", `{"receiveArticles":false}`},
		{http.MethodDelete, "/v1/me/subscriptions/sub-1", ""},
	}

	for _, tc := range cases {
		// Sans session → 401
		if w := doReaderSubsReq(r, tc.method, tc.path, "", nil, tc.body); w.Code != http.StatusUnauthorized {
			t.Errorf("%s %s anonyme = %d, attendu 401", tc.method, tc.path, w.Code)
		}
		// UserID sans claims JWT (ex. clé API) → 401
		if w := doReaderSubsReq(r, tc.method, tc.path, testReaderUUID, nil, tc.body); w.Code != http.StatusUnauthorized {
			t.Errorf("%s %s sans claims = %d, attendu 401", tc.method, tc.path, w.Code)
		}
	}
}

func TestHTTP_ListMySubscriptions(t *testing.T) {
	t.Run("vide retourne toujours un tableau JSON jamais null", func(t *testing.T) {
		q := &fakeReaderSubsQuerier{listRows: nil, userEmail: "reader@example.com"}
		r := newReaderSubsRouter(q)

		// Claims sans email : fallback via GetUserEmail
		w := doReaderSubsReq(r, http.MethodGet, "/v1/me/subscriptions", testReaderUUID, map[string]any{"sub": testReaderUUID}, "")
		if w.Code != http.StatusOK {
			t.Fatalf("status = %d, attendu 200 (%s)", w.Code, w.Body.String())
		}
		if strings.TrimSpace(w.Body.String()) != `{"subscriptions":[]}` {
			t.Fatalf("body = %s, attendu {\"subscriptions\":[]}", w.Body.String())
		}
		if q.lastListArg.Email != "reader@example.com" {
			t.Fatalf("fallback email = %q, attendu reader@example.com", q.lastListArg.Email)
		}
	})

	t.Run("liste peuplee avec publisher et champs nullables", func(t *testing.T) {
		created := time.Date(2026, 11, 15, 10, 30, 0, 0, time.UTC)
		q := &fakeReaderSubsQuerier{
			listRows: []db.ListReaderSubscriptionsRow{
				{
					ID:                 "sub-1",
					PublisherId:        "pub-1",
					Email:              "reader@example.com",
					ReceiveArticles:    true,
					IsActive:           true,
					IsPremium:          false,
					Status:             db.SubscriptionStatusACTIVE,
					CreatedAt:          pgtype.Timestamp{Time: created, Valid: true},
					PublisherID:        "pub-1",
					PublisherName:      "Le Journal",
					PublisherSlug:      "le-journal",
					PublisherSubdomain: pgtype.Text{String: "lejournal", Valid: true},
					PublisherLogoUrl:   pgtype.Text{Valid: false},
					PublisherType:      db.PublisherTypeMEDIA,
				},
			},
		}
		r := newReaderSubsRouter(q)

		w := doReaderSubsReq(r, http.MethodGet, "/v1/me/subscriptions", testReaderUUID, map[string]any{
			"sub":   testReaderUUID,
			"email": "Reader@Example.com",
		}, "")
		if w.Code != http.StatusOK {
			t.Fatalf("status = %d, attendu 200 (%s)", w.Code, w.Body.String())
		}
		if q.lastListArg.Email != "reader@example.com" {
			t.Fatalf("email normalise = %q, attendu reader@example.com", q.lastListArg.Email)
		}

		var got struct {
			Subscriptions []ReaderSubscription `json:"subscriptions"`
		}
		if err := json.Unmarshal(w.Body.Bytes(), &got); err != nil {
			t.Fatalf("json: %v (%s)", err, w.Body.String())
		}
		if len(got.Subscriptions) != 1 {
			t.Fatalf("len = %d, attendu 1", len(got.Subscriptions))
		}
		item := got.Subscriptions[0]
		if item.ID != "sub-1" || item.PublisherID != "pub-1" || !item.ReceiveArticles || !item.IsActive || item.IsPremium {
			t.Fatalf("unexpected item: %+v", item)
		}
		if item.Status != "ACTIVE" || item.CreatedAt != "2026-11-15T10:30:00Z" {
			t.Fatalf("status/createdAt = %q / %q", item.Status, item.CreatedAt)
		}
		if item.Publisher.ID != "pub-1" || item.Publisher.Name != "Le Journal" || item.Publisher.Slug != "le-journal" || item.Publisher.Type != "MEDIA" {
			t.Fatalf("unexpected publisher: %+v", item.Publisher)
		}
		if item.Publisher.Subdomain == nil || *item.Publisher.Subdomain != "lejournal" {
			t.Fatalf("subdomain = %v, attendu lejournal", item.Publisher.Subdomain)
		}
		if item.Publisher.LogoURL != nil {
			t.Fatalf("logoUrl = %v, attendu nil", item.Publisher.LogoURL)
		}
	})
}

func TestHTTP_GetMySubscriptionStatus(t *testing.T) {
	claims := map[string]any{"sub": testReaderUUID, "email": "reader@example.com"}

	t.Run("publisherId manquant retourne 400", func(t *testing.T) {
		r := newReaderSubsRouter(&fakeReaderSubsQuerier{})
		w := doReaderSubsReq(r, http.MethodGet, "/v1/me/subscriptions/status", testReaderUUID, claims, "")
		if w.Code != http.StatusBadRequest {
			t.Fatalf("status = %d, attendu 400", w.Code)
		}
	})

	t.Run("publisher inconnu retourne 200 non abonne", func(t *testing.T) {
		q := &fakeReaderSubsQuerier{resolvePubErr: pgx.ErrNoRows}
		r := newReaderSubsRouter(q)
		w := doReaderSubsReq(r, http.MethodGet, "/v1/me/subscriptions/status?publisherId=inconnu", testReaderUUID, claims, "")
		if w.Code != http.StatusOK {
			t.Fatalf("status = %d, attendu 200", w.Code)
		}
		var got ReaderSubscriptionStatus
		if err := json.Unmarshal(w.Body.Bytes(), &got); err != nil {
			t.Fatalf("json: %v", err)
		}
		if got.Subscribed || got.ReceiveArticles || got.IsActive || got.SubscriptionID != nil {
			t.Fatalf("unexpected status: %+v", got)
		}
	})

	t.Run("publisher connu mais lecteur non abonne retourne 200 false", func(t *testing.T) {
		q := &fakeReaderSubsQuerier{resolvedPubID: "pub-1", statusErr: pgx.ErrNoRows}
		r := newReaderSubsRouter(q)
		w := doReaderSubsReq(r, http.MethodGet, "/v1/me/subscriptions/status?publisherId=le-journal", testReaderUUID, claims, "")
		if w.Code != http.StatusOK {
			t.Fatalf("status = %d, attendu 200", w.Code)
		}
		var got ReaderSubscriptionStatus
		if err := json.Unmarshal(w.Body.Bytes(), &got); err != nil {
			t.Fatalf("json: %v", err)
		}
		if got.Subscribed || got.ReceiveArticles || got.IsActive || got.SubscriptionID != nil {
			t.Fatalf("unexpected status: %+v", got)
		}
	})

	t.Run("abonne actif retourne subscribed=true et subscriptionId", func(t *testing.T) {
		q := &fakeReaderSubsQuerier{
			resolvedPubID: "pub-1",
			statusRow: db.GetReaderSubscriptionByPublisherRow{
				ID:              "sub-42",
				ReceiveArticles: true,
				IsActive:        true,
			},
		}
		r := newReaderSubsRouter(q)
		w := doReaderSubsReq(r, http.MethodGet, "/v1/me/subscriptions/status?publisherId=pub-1", testReaderUUID, claims, "")
		if w.Code != http.StatusOK {
			t.Fatalf("status = %d, attendu 200", w.Code)
		}
		var got ReaderSubscriptionStatus
		if err := json.Unmarshal(w.Body.Bytes(), &got); err != nil {
			t.Fatalf("json: %v", err)
		}
		if !got.Subscribed || !got.ReceiveArticles || !got.IsActive || got.SubscriptionID == nil || *got.SubscriptionID != "sub-42" {
			t.Fatalf("unexpected status: %+v", got)
		}
	})

	t.Run("abonne en pause retourne subscribed=false mais isActive=true", func(t *testing.T) {
		q := &fakeReaderSubsQuerier{
			resolvedPubID: "pub-1",
			statusRow: db.GetReaderSubscriptionByPublisherRow{
				ID:              "sub-42",
				ReceiveArticles: false,
				IsActive:        true,
			},
		}
		r := newReaderSubsRouter(q)
		w := doReaderSubsReq(r, http.MethodGet, "/v1/me/subscriptions/status?publisherId=pub-1", testReaderUUID, claims, "")
		if w.Code != http.StatusOK {
			t.Fatalf("status = %d, attendu 200", w.Code)
		}
		var got ReaderSubscriptionStatus
		if err := json.Unmarshal(w.Body.Bytes(), &got); err != nil {
			t.Fatalf("json: %v", err)
		}
		if got.Subscribed || got.ReceiveArticles || !got.IsActive || got.SubscriptionID == nil || *got.SubscriptionID != "sub-42" {
			t.Fatalf("unexpected status: %+v", got)
		}
	})
}

func TestHTTP_UpdateMySubscription(t *testing.T) {
	claims := map[string]any{"sub": testReaderUUID, "email": "reader@example.com"}

	t.Run("JSON invalide retourne 400", func(t *testing.T) {
		r := newReaderSubsRouter(&fakeReaderSubsQuerier{})
		w := doReaderSubsReq(r, http.MethodPatch, "/v1/me/subscriptions/sub-1", testReaderUUID, claims, "{")
		if w.Code != http.StatusBadRequest {
			t.Fatalf("status = %d, attendu 400", w.Code)
		}
	})

	t.Run("receiveArticles absent retourne 400", func(t *testing.T) {
		r := newReaderSubsRouter(&fakeReaderSubsQuerier{})
		w := doReaderSubsReq(r, http.MethodPatch, "/v1/me/subscriptions/sub-1", testReaderUUID, claims, `{}`)
		if w.Code != http.StatusBadRequest {
			t.Fatalf("status = %d, attendu 400 (%s)", w.Code, w.Body.String())
		}
	})

	t.Run("abonnement inexistant ou autre lecteur retourne 404", func(t *testing.T) {
		q := &fakeReaderSubsQuerier{updateErr: pgx.ErrNoRows}
		r := newReaderSubsRouter(q)
		w := doReaderSubsReq(r, http.MethodPatch, "/v1/me/subscriptions/sub-other", testReaderUUID, claims, `{"receiveArticles":false}`)
		if w.Code != http.StatusNotFound {
			t.Fatalf("status = %d, attendu 404 (%s)", w.Code, w.Body.String())
		}
	})

	t.Run("bascule receiveArticles et isActive retourne 200", func(t *testing.T) {
		q := &fakeReaderSubsQuerier{
			updateRow: db.UpdateReaderSubscriptionRow{
				ReceiveArticles: true,
				IsActive:        true,
			},
		}
		r := newReaderSubsRouter(q)
		w := doReaderSubsReq(r, http.MethodPatch, "/v1/me/subscriptions/sub-1", testReaderUUID, claims, `{"receiveArticles":true,"isActive":true}`)
		if w.Code != http.StatusOK {
			t.Fatalf("status = %d, attendu 200 (%s)", w.Code, w.Body.String())
		}
		if !q.lastUpdateArg.ReceiveArticles || !q.lastUpdateArg.IsActive.Valid || !q.lastUpdateArg.IsActive.Bool {
			t.Fatalf("unexpected sql args: %+v", q.lastUpdateArg)
		}
		var got UpdateReaderSubscriptionResult
		if err := json.Unmarshal(w.Body.Bytes(), &got); err != nil {
			t.Fatalf("json: %v", err)
		}
		if !got.Success || !got.ReceiveArticles || !got.IsActive {
			t.Fatalf("unexpected response: %+v", got)
		}
	})
}

func TestHTTP_DeleteMySubscription(t *testing.T) {
	claims := map[string]any{"sub": testReaderUUID, "email": "reader@example.com"}

	t.Run("abonnement inexistant ou autre lecteur retourne 404", func(t *testing.T) {
		q := &fakeReaderSubsQuerier{deleteErr: pgx.ErrNoRows}
		r := newReaderSubsRouter(q)
		w := doReaderSubsReq(r, http.MethodDelete, "/v1/me/subscriptions/sub-other", testReaderUUID, claims, "")
		if w.Code != http.StatusNotFound {
			t.Fatalf("status = %d, attendu 404 (%s)", w.Code, w.Body.String())
		}
	})

	t.Run("desabonnement valide retourne 200 success=true", func(t *testing.T) {
		q := &fakeReaderSubsQuerier{deleteID: "sub-1"}
		r := newReaderSubsRouter(q)
		w := doReaderSubsReq(r, http.MethodDelete, "/v1/me/subscriptions/sub-1", testReaderUUID, claims, "")
		if w.Code != http.StatusOK {
			t.Fatalf("status = %d, attendu 200 (%s)", w.Code, w.Body.String())
		}
		if q.lastDeleteArg.ID != "sub-1" || q.lastDeleteArg.Email != "reader@example.com" {
			t.Fatalf("unexpected sql args: %+v", q.lastDeleteArg)
		}
		var got struct {
			Success bool `json:"success"`
		}
		if err := json.Unmarshal(w.Body.Bytes(), &got); err != nil {
			t.Fatalf("json: %v", err)
		}
		if !got.Success {
			t.Fatalf("expected success=true, got %+v", got)
		}
	})
}

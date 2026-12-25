package posts

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/qoefi/api/internal/middleware"
)

func seedDraftPost(t *testing.T, id, authorID, content string) {
	t.Helper()
	if _, err := poolTest.Exec(context.Background(), `
		INSERT INTO "Post" (id, content, "authorId", "createdAt", "updatedAt", tags, visibility,
		                    "contentVisibility", "isDraft", "replyRestriction",
		                    "likeCount", "repostCount", "replyCount")
		VALUES ($1, $2, $3, now(), now(), ARRAY[]::text[], 'public', 'PUBLIC', true, 'everyone', 0, 0, 0)`,
		id, content, authorID); err != nil {
		t.Fatalf("seed draft post: %v", err)
	}
}

func postScheduleState(t *testing.T, id string) (isDraft bool, scheduledAt pgtype.Timestamp) {
	t.Helper()
	if err := poolTest.QueryRow(context.Background(),
		`SELECT "isDraft", "scheduledAt" FROM "Post" WHERE id = $1`, id).Scan(&isDraft, &scheduledAt); err != nil {
		t.Fatalf("lire pensée %s: %v", id, err)
	}
	return isDraft, scheduledAt
}

func TestScheduleThought_ScheduleRescheduleAndReturnToDraft(t *testing.T) {
	fx := seedPosts(t)
	svc := newTestService()
	ctx := context.Background()
	seedDraftPost(t, "post_sched_draft", fx.AuthorID, "Pensée à programmer")
	future := time.Now().UTC().Add(2 * time.Hour).Truncate(time.Second)

	if err := svc.ScheduleThought(ctx, "post_sched_draft", fx.AuthorID, &future); err != nil {
		t.Fatalf("ScheduleThought: %v", err)
	}
	isDraft, scheduled := postScheduleState(t, "post_sched_draft")
	if isDraft {
		t.Fatal("une pensée programmée ne doit plus être un brouillon")
	}
	if !scheduled.Valid || !scheduled.Time.UTC().Equal(future) {
		t.Fatalf("scheduledAt = %+v, attendu %v", scheduled, future)
	}

	// Report : on peut changer la date d'une pensée déjà programmée.
	later := future.Add(24 * time.Hour)
	if err := svc.ScheduleThought(ctx, "post_sched_draft", fx.AuthorID, &later); err != nil {
		t.Fatalf("reschedule: %v", err)
	}
	_, scheduled = postScheduleState(t, "post_sched_draft")
	if !scheduled.Valid || !scheduled.Time.UTC().Equal(later) {
		t.Fatalf("scheduledAt après report = %+v", scheduled)
	}

	// Annulation → retour en brouillon.
	if err := svc.ScheduleThought(ctx, "post_sched_draft", fx.AuthorID, nil); err != nil {
		t.Fatalf("annulation: %v", err)
	}
	isDraft, scheduled = postScheduleState(t, "post_sched_draft")
	if !isDraft || scheduled.Valid {
		t.Fatalf("retour brouillon = isDraft:%v scheduledAt:%+v", isDraft, scheduled)
	}
	// Idempotent sur un brouillon.
	if err := svc.ScheduleThought(ctx, "post_sched_draft", fx.AuthorID, nil); err != nil {
		t.Fatalf("annulation brouillon: %v", err)
	}
}

func TestScheduleThought_RejectsInvalidCases(t *testing.T) {
	fx := seedPosts(t)
	svc := newTestService()
	ctx := context.Background()

	// Pensée déjà publiée (fixture post_test_001) : ni reprogrammation ni brouillon.
	future := time.Now().UTC().Add(time.Hour)
	if err := svc.ScheduleThought(ctx, fx.PostID, fx.AuthorID, &future); !errors.Is(err, ErrSchedulePublished) {
		t.Fatalf("reprogrammer une pensée publiée: err = %v", err)
	}
	if err := svc.ScheduleThought(ctx, fx.PostID, fx.AuthorID, nil); !errors.Is(err, ErrSchedulePublished) {
		t.Fatalf("repasser une pensée publiée en brouillon: err = %v", err)
	}

	// Date passée.
	seedDraftPost(t, "post_sched_past", fx.AuthorID, "Date passée")
	past := time.Now().UTC().Add(-time.Minute)
	err := svc.ScheduleThought(ctx, "post_sched_past", fx.AuthorID, &past)
	var schedErr *ScheduleError
	if !errors.As(err, &schedErr) {
		t.Fatalf("date passée: err = %v, attendu ScheduleError", err)
	}

	// Pensée d'un autre auteur.
	seedDraftPost(t, "post_sched_other", fx.ViewerID, "À Bob")
	if err := svc.ScheduleThought(ctx, "post_sched_other", fx.AuthorID, &future); !errors.Is(err, ErrScheduleForbidden) {
		t.Fatalf("pensée d'un autre: err = %v", err)
	}
	// Pensée inexistante.
	if err := svc.ScheduleThought(ctx, "post_sched_missing", fx.AuthorID, &future); !errors.Is(err, errThoughtNotFound) {
		t.Fatalf("pensée inexistante: err = %v", err)
	}
	// Une réponse ne se programme pas.
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "Post" (id, content, "authorId", "createdAt", "updatedAt", tags, visibility,
		                    "contentVisibility", "isDraft", "parentId", "replyRestriction",
		                    "likeCount", "repostCount", "replyCount")
		VALUES ('post_sched_reply', 'Réponse', $1, now(), now(), ARRAY[]::text[], 'public',
		        'PUBLIC', true, $2, 'everyone', 0, 0, 0)`, fx.AuthorID, fx.PostID); err != nil {
		t.Fatalf("seed reply: %v", err)
	}
	if err := svc.ScheduleThought(ctx, "post_sched_reply", fx.AuthorID, &future); !errors.As(err, &schedErr) {
		t.Fatalf("réponse: err = %v, attendu ScheduleError", err)
	}
}

func TestScheduleThought_Handler(t *testing.T) {
	fx := seedPosts(t)
	svc := newTestService()
	seedDraftPost(t, "post_sched_http", fx.AuthorID, "Pensée HTTP")

	r := chi.NewRouter()
	r.Use(func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
			ctx := context.WithValue(req.Context(), middleware.UserIDKey, fx.AuthorID)
			next.ServeHTTP(w, req.WithContext(ctx))
		})
	})
	NewHandler(svc).RegisterProtected(r)

	future := time.Now().UTC().Add(time.Hour).Truncate(time.Second)
	payload, _ := json.Marshal(map[string]any{"scheduledAt": future.Format(time.RFC3339)})
	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/v1/posts/post_sched_http/schedule", bytes.NewReader(payload))
	req.Header.Set("Content-Type", "application/json")
	r.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("POST schedule = %d: %s", rec.Code, rec.Body.String())
	}
	var out map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
		t.Fatalf("decode: %v", err)
	}
	if out["scheduled"] != true || out["scheduledAt"] != future.Format(time.RFC3339) {
		t.Fatalf("réponse = %+v", out)
	}

	// Annulation avec scheduledAt null.
	rec = httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodPost, "/v1/posts/post_sched_http/schedule", bytes.NewBufferString(`{"scheduledAt":null}`))
	req.Header.Set("Content-Type", "application/json")
	r.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("POST cancel = %d: %s", rec.Code, rec.Body.String())
	}
	isDraft, scheduled := postScheduleState(t, "post_sched_http")
	if !isDraft || scheduled.Valid {
		t.Fatalf("annulation HTTP = isDraft:%v scheduledAt:%+v", isDraft, scheduled)
	}

	// Date invalide → 400.
	rec = httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodPost, "/v1/posts/post_sched_http/schedule", bytes.NewBufferString(`{"scheduledAt":"demain"}`))
	req.Header.Set("Content-Type", "application/json")
	r.ServeHTTP(rec, req)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("date invalide = %d", rec.Code)
	}

	// Pensée publiée → 400.
	rec = httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodPost, "/v1/posts/"+fx.PostID+"/schedule", bytes.NewBufferString(`{"scheduledAt":null}`))
	req.Header.Set("Content-Type", "application/json")
	r.ServeHTTP(rec, req)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("pensée publiée = %d: %s", rec.Code, rec.Body.String())
	}
}

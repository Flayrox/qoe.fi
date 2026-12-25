package agenda

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/qoefi/api/internal/middleware"
	"github.com/qoefi/api/internal/testutil"
)

var poolTest *pgxpool.Pool

func TestMain(m *testing.M) {
	poolTest = testutil.MustPoolMain()
	code := m.Run()
	if poolTest != nil {
		testutil.Cleanup()
	}
	os.Exit(code)
}

const outsiderID = "00000000-0000-0000-0000-0000000000ff"

func requirePool(t *testing.T) {
	t.Helper()
	if poolTest == nil {
		t.Fatal("PostgreSQL de test indisponible : lancez `pnpm db:local:start` à la racine du dépôt")
	}
}

func seedAgenda(t *testing.T) *testutil.WebhookFixtures {
	t.Helper()
	requirePool(t)
	fx, err := testutil.SeedWebhooks(context.Background(), poolTest)
	if err != nil {
		t.Fatalf("seed webhooks: %v", err)
	}
	// Utilisateur réel sans publication ni média : permet de tester les accès
	// refusés et les contraintes de clé étrangère sur les pensées.
	if _, err := poolTest.Exec(context.Background(), `
		INSERT INTO "User" (id, email, username, name, role, "createdAt", "updatedAt")
		VALUES ($1, 'outsider@test.dev', 'outsider', 'Outsider', 'user', now(), now())`, outsiderID); err != nil {
		t.Fatalf("seed outsider: %v", err)
	}
	return fx
}

func insertArticle(t *testing.T, id, status string, published bool, scheduledAt *time.Time, updatedAt time.Time, fx *testutil.WebhookFixtures) {
	t.Helper()
	var sched any
	if scheduledAt != nil {
		sched = scheduledAt.UTC()
	}
	if _, err := poolTest.Exec(context.Background(), `
		INSERT INTO "Article" (id, title, slug, content, published, visibility, "readingTime", status,
		                        "publisherId", "authorId", "scheduledAt", "createdAt", "updatedAt")
		VALUES ($1, $2, $3, '<p>Test</p>', $4, 'PUBLIC', 3, $5, $6, $7, $8, $9, $9)`,
		id, "Titre "+id, "slug-"+id, published, status, fx.PublisherID, fx.OwnerID, sched, updatedAt.UTC()); err != nil {
		t.Fatalf("insert article %s: %v", id, err)
	}
}

func insertThought(t *testing.T, id, authorID, content string, isDraft bool, scheduledAt *time.Time, updatedAt time.Time) {
	t.Helper()
	var sched any
	if scheduledAt != nil {
		sched = scheduledAt.UTC()
	}
	if _, err := poolTest.Exec(context.Background(), `
		INSERT INTO "Post" (id, content, "authorId", "createdAt", "updatedAt", tags, visibility,
		                    "contentVisibility", "isDraft", "scheduledAt", "replyRestriction",
		                    "likeCount", "repostCount", "replyCount")
		VALUES ($1, $2, $3, $4, $4, ARRAY[]::text[], 'public', 'PUBLIC', $5, $6, 'everyone', 0, 0, 0)`,
		id, content, authorID, updatedAt.UTC(), isDraft, sched); err != nil {
		t.Fatalf("insert thought %s: %v", id, err)
	}
}

func TestGetAgenda_AggregatesAndClassifiesItems(t *testing.T) {
	fx := seedAgenda(t)
	svc := NewService(poolTest)
	ctx := context.Background()
	now := time.Now().UTC().Truncate(time.Second)

	insertArticle(t, "art_draft", "DRAFT", false, nil, now.Add(-3*time.Hour), fx)
	insertArticle(t, "art_sched", "SCHEDULED", false, ptrTime(now.Add(24*time.Hour)), now.Add(-2*time.Hour), fx)
	insertArticle(t, "art_pub", "PUBLISHED", true, nil, now.Add(-5*time.Hour), fx)
	insertThought(t, "th_pub", fx.OwnerID, "Pensée publiée avec un texte assez long", false, nil, now.Add(-4*time.Hour))
	insertThought(t, "th_sched", fx.OwnerID, "Pensée programmée", false, ptrTime(now.Add(48*time.Hour)), now.Add(-time.Hour))
	insertThought(t, "th_draft", fx.OwnerID, "Pensée brouillon", true, nil, now.Add(-30*time.Minute))
	// Pensée d'un autre utilisateur : ne doit jamais apparaître dans l'agenda de l'owner.
	insertThought(t, "th_other", outsiderID, "Pensée d'un autre", false, nil, now)

	created, err := svc.CreateEntry(ctx, fx.OwnerID, EntryInput{
		Kind:  "idea",
		Title: "Idée de dossier",
	})
	if err != nil {
		t.Fatalf("CreateEntry idea: %v", err)
	}
	if _, err := svc.CreateEntry(ctx, fx.OwnerID, EntryInput{
		Kind:  "deadline",
		Title: "Rendre le dossier",
		DueAt: ptrString(now.Add(72 * time.Hour).Format(time.RFC3339)),
	}); err != nil {
		t.Fatalf("CreateEntry deadline: %v", err)
	}

	resp, err := svc.GetAgenda(ctx, fx.OwnerID, fx.PublisherID)
	if err != nil {
		t.Fatalf("GetAgenda: %v", err)
	}
	if resp.Preferences.PublisherID != fx.PublisherID || resp.Preferences.Timezone != defaultTimezone ||
		resp.Preferences.WeekStart != 1 || resp.Preferences.DefaultView != "month" {
		t.Fatalf("préférences par défaut inattendues: %+v", resp.Preferences)
	}
	if len(resp.Publications) == 0 || resp.Publications[0].ID != fx.PublisherID {
		t.Fatalf("publications = %+v", resp.Publications)
	}

	byID := map[string]Item{}
	for _, it := range resp.Items {
		byID[it.ID] = it
	}
	if len(resp.Items) != 8 {
		t.Fatalf("items = %d, attendu 8 (%+v)", len(resp.Items), byID)
	}
	if _, ok := byID["th_other"]; ok {
		t.Fatal("la pensée d'un autre auteur ne doit pas apparaître")
	}
	if it := byID["art_draft"]; it.Kind != "article" || it.State != "draft" || it.PublisherID != fx.PublisherID {
		t.Fatalf("art_draft = %+v", it)
	}
	if it := byID["art_sched"]; it.State != "scheduled" || it.ScheduledAt == nil {
		t.Fatalf("art_sched = %+v", it)
	}
	if it := byID["art_pub"]; it.State != "published" || it.PublishedAt == nil {
		t.Fatalf("art_pub = %+v", it)
	}
	if it := byID["th_pub"]; it.Kind != "thought" || it.State != "published" {
		t.Fatalf("th_pub = %+v", it)
	}
	if it := byID["th_sched"]; it.State != "scheduled" || it.ScheduledAt == nil {
		t.Fatalf("th_sched = %+v", it)
	}
	if it := byID["th_draft"]; it.State != "draft" {
		t.Fatalf("th_draft = %+v", it)
	}
	if it := byID[created.ID]; it.Kind != "idea" || it.State != "idea" || it.Notes != nil {
		t.Fatalf("idée = %+v", it)
	}

	// Les items sont triés par date croissante.
	for i := 1; i < len(resp.Items); i++ {
		if resp.Items[i].Date.Before(resp.Items[i-1].Date) {
			t.Fatalf("items non triés à l'index %d", i)
		}
	}

	// Sans publisherId explicite, la publication personnelle est résolue.
	same, err := svc.GetAgenda(ctx, fx.OwnerID, "")
	if err != nil {
		t.Fatalf("GetAgenda sans publisherId: %v", err)
	}
	if same.Preferences.PublisherID != fx.PublisherID {
		t.Fatalf("publication résolue = %q", same.Preferences.PublisherID)
	}

	// Un membre du média (viewer) accède aussi à l'agenda de la publication.
	if _, err := svc.GetAgenda(ctx, fx.ViewerID, fx.PublisherID); err != nil {
		t.Fatalf("GetAgenda viewer média: %v", err)
	}
	// Un inconnu n'y accède pas.
	if _, err := svc.GetAgenda(ctx, outsiderID, fx.PublisherID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("GetAgenda outsider: err = %v, attendu ErrNotFound", err)
	}
}

func TestPreferences_UpdatePersistAndValidate(t *testing.T) {
	fx := seedAgenda(t)
	svc := NewService(poolTest)
	ctx := context.Background()

	tz := "America/Montreal"
	weekStart := 0
	view := "week"
	prefs, err := svc.UpdatePreferences(ctx, fx.OwnerID, PreferencesPatch{
		PublisherID: fx.PublisherID,
		Timezone:    &tz,
		WeekStart:   &weekStart,
		DefaultView: &view,
	})
	if err != nil {
		t.Fatalf("UpdatePreferences: %v", err)
	}
	if prefs.Timezone != tz || prefs.WeekStart != 0 || prefs.DefaultView != "week" {
		t.Fatalf("prefs = %+v", prefs)
	}

	// Mise à jour partielle : les autres champs restent.
	viewMonth := "month"
	prefs, err = svc.UpdatePreferences(ctx, fx.OwnerID, PreferencesPatch{DefaultView: &viewMonth})
	if err != nil {
		t.Fatalf("UpdatePreferences partiel: %v", err)
	}
	if prefs.Timezone != tz || prefs.WeekStart != 0 || prefs.DefaultView != "month" {
		t.Fatalf("prefs après partiel = %+v", prefs)
	}

	read, err := svc.GetPreferences(ctx, fx.OwnerID, fx.PublisherID)
	if err != nil {
		t.Fatalf("GetPreferences: %v", err)
	}
	if read.Timezone != tz || read.WeekStart != 0 || read.DefaultView != "month" {
		t.Fatalf("prefs relues = %+v", read)
	}

	badTZ := "Pas/Un-Fuseau"
	if _, err := svc.UpdatePreferences(ctx, fx.OwnerID, PreferencesPatch{Timezone: &badTZ}); err == nil {
		t.Fatal("fuseau invalide accepté")
	} else {
		var ie *InputError
		if !errors.As(err, &ie) {
			t.Fatalf("err = %v, attendu InputError", err)
		}
	}
	badWeek := 3
	if _, err := svc.UpdatePreferences(ctx, fx.OwnerID, PreferencesPatch{WeekStart: &badWeek}); err == nil {
		t.Fatal("weekStart invalide accepté")
	}
	badView := "year"
	if _, err := svc.UpdatePreferences(ctx, fx.OwnerID, PreferencesPatch{DefaultView: &badView}); err == nil {
		t.Fatal("vue invalide acceptée")
	}
	if _, err := svc.UpdatePreferences(ctx, outsiderID, PreferencesPatch{DefaultView: &viewMonth}); !errors.Is(err, ErrNotFound) {
		t.Fatalf("outsider: err = %v, attendu ErrNotFound", err)
	}
}

func TestEntries_CRUDAndValidation(t *testing.T) {
	fx := seedAgenda(t)
	svc := NewService(poolTest)
	ctx := context.Background()
	future := time.Now().UTC().Add(24 * time.Hour).Truncate(time.Second)

	idea, err := svc.CreateEntry(ctx, fx.OwnerID, EntryInput{
		PublisherID: fx.PublisherID,
		Kind:        "idea",
		Title:       "  Idée   à creuser ",
		Notes:       ptrString("Quelques notes"),
	})
	if err != nil {
		t.Fatalf("CreateEntry idea: %v", err)
	}
	if idea.Title != "Idée à creuser" || idea.State != "idea" || idea.Notes == nil || *idea.Notes != "Quelques notes" {
		t.Fatalf("idée = %+v", idea)
	}

	if _, err := svc.CreateEntry(ctx, fx.OwnerID, EntryInput{Kind: "deadline", Title: "Sans date"}); err == nil {
		t.Fatal("échéance sans date acceptée")
	} else {
		var ie *InputError
		if !errors.As(err, &ie) {
			t.Fatalf("err = %v, attendu InputError", err)
		}
	}
	if _, err := svc.CreateEntry(ctx, fx.OwnerID, EntryInput{Kind: "autre", Title: "X"}); err == nil {
		t.Fatal("type invalide accepté")
	}
	if _, err := svc.CreateEntry(ctx, fx.OwnerID, EntryInput{Kind: "idea", Title: "   "}); err == nil {
		t.Fatal("titre vide accepté")
	}
	if _, err := svc.CreateEntry(ctx, fx.OwnerID, EntryInput{Kind: "idea", Title: "Idée", DueAt: ptrString("demain")}); err == nil {
		t.Fatal("date invalide acceptée")
	}

	deadline, err := svc.CreateEntry(ctx, fx.ViewerID, EntryInput{
		PublisherID: fx.PublisherID,
		Kind:        "deadline",
		Title:       "Échéance média",
		DueAt:       ptrString(future.Format(time.RFC3339)),
	})
	if err != nil {
		t.Fatalf("CreateEntry deadline: %v", err)
	}
	if deadline.DueAt == nil || !deadline.DueAt.Equal(future) {
		t.Fatalf("dueAt = %v, attendu %v", deadline.DueAt, future)
	}

	// Un membre du média peut modifier l'entrée partagée.
	newTitle := "Idée creusée"
	emptyNotes := ""
	updated, err := svc.UpdateEntry(ctx, fx.EditorID, idea.ID, EntryPatch{
		Title: &newTitle,
		Notes: &emptyNotes,
		DueAt: ptrString(future.Format(time.RFC3339)),
	})
	if err != nil {
		t.Fatalf("UpdateEntry: %v", err)
	}
	if updated.Title != newTitle || updated.Notes != nil || updated.DueAt == nil {
		t.Fatalf("entrée mise à jour = %+v", updated)
	}

	// Une échéance ne peut pas perdre sa date.
	if _, err := svc.UpdateEntry(ctx, fx.OwnerID, deadline.ID, EntryPatch{DueAt: ptrString("")}); err == nil {
		t.Fatal("échéance sans date acceptée à la mise à jour")
	}
	// Un tiers ne peut ni modifier ni supprimer.
	if _, err := svc.UpdateEntry(ctx, outsiderID, idea.ID, EntryPatch{Title: &newTitle}); !errors.Is(err, ErrNotFound) {
		t.Fatalf("outsider update: err = %v", err)
	}
	if err := svc.DeleteEntry(ctx, outsiderID, idea.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("outsider delete: err = %v", err)
	}
	if err := svc.DeleteEntry(ctx, fx.OwnerID, idea.ID); err != nil {
		t.Fatalf("DeleteEntry: %v", err)
	}
	if _, err := svc.UpdateEntry(ctx, fx.OwnerID, idea.ID, EntryPatch{Title: &newTitle}); !errors.Is(err, ErrNotFound) {
		t.Fatalf("update après suppression: err = %v", err)
	}
}

func TestHandler_RoutesAndErrors(t *testing.T) {
	fx := seedAgenda(t)
	svc := NewService(poolTest)

	r := chi.NewRouter()
	r.Use(func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
			ctx := context.WithValue(req.Context(), middleware.UserIDKey, fx.OwnerID)
			next.ServeHTTP(w, req.WithContext(ctx))
		})
	})
	NewHandler(svc).RegisterProtected(r)

	// GET agenda
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/v1/agenda?publisherId="+fx.PublisherID, nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("GET agenda = %d: %s", rec.Code, rec.Body.String())
	}
	var payload Response
	if err := json.Unmarshal(rec.Body.Bytes(), &payload); err != nil {
		t.Fatalf("decode agenda: %v", err)
	}
	if payload.Preferences.PublisherID != fx.PublisherID {
		t.Fatalf("publisherId = %q", payload.Preferences.PublisherID)
	}

	// PATCH préférences invalide → 400
	body := bytes.NewBufferString(`{"publisherId":"` + fx.PublisherID + `","weekStart":4}`)
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodPatch, "/v1/agenda/preferences", body))
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("PATCH prefs invalide = %d", rec.Code)
	}

	// POST entrée invalide → 400
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/v1/agenda/entries", bytes.NewBufferString(`{"kind":"idea","title":""}`)))
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("POST entrée vide = %d", rec.Code)
	}

	// POST entrée valide → 201
	rec = httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/v1/agenda/entries",
		bytes.NewBufferString(`{"publisherId":"`+fx.PublisherID+`","kind":"idea","title":"Depuis HTTP"}`))
	req.Header.Set("Content-Type", "application/json")
	r.ServeHTTP(rec, req)
	if rec.Code != http.StatusCreated {
		t.Fatalf("POST entrée = %d: %s", rec.Code, rec.Body.String())
	}
	var item Item
	if err := json.Unmarshal(rec.Body.Bytes(), &item); err != nil {
		t.Fatalf("decode item: %v", err)
	}
	if item.ID == "" || item.State != "idea" {
		t.Fatalf("item = %+v", item)
	}

	// DELETE entrée → 200 puis 404
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodDelete, "/v1/agenda/entries/"+item.ID, nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("DELETE entrée = %d: %s", rec.Code, rec.Body.String())
	}
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodDelete, "/v1/agenda/entries/"+item.ID, nil))
	if rec.Code != http.StatusNotFound {
		t.Fatalf("DELETE entrée absente = %d", rec.Code)
	}

	// Sans utilisateur dans le contexte → 401.
	unauth := chi.NewRouter()
	NewHandler(svc).RegisterProtected(unauth)
	rec = httptest.NewRecorder()
	unauth.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/v1/agenda", nil))
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("GET agenda sans auth = %d", rec.Code)
	}
}

func ptrTime(t time.Time) *time.Time { return &t }
func ptrString(s string) *string     { return &s }

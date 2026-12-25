package newsletters

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"
	"testing"
	"time"
)

func TestHTTP_NewsletterScheduleRoutes(t *testing.T) {
	ctx := context.Background()
	seedNewsletterEnv(t, ctx)
	r := newHTTPRouter(t, false)

	// Auth requise sur les deux routes.
	for _, tc := range []struct{ method, path string }{
		{http.MethodPost, "/v1/newsletters/x/schedule"},
		{http.MethodDelete, "/v1/newsletters/x/schedule"},
	} {
		w := nlReq(r, tc.method, tc.path, "", `{"scheduledAt":"2030-01-01T10:00:00Z"}`)
		if w.Code != http.StatusUnauthorized {
			t.Fatalf("%s %s sans auth = %d, attendu 401", tc.method, tc.path, w.Code)
		}
	}

	// Création d'un brouillon.
	w := nlReq(r, http.MethodPost, "/v1/newsletters", ownerID,
		`{"publisherId":"`+pubID+`","subject":"À programmer","html":"<p>Contenu</p>"}`)
	if w.Code != http.StatusOK {
		t.Fatalf("create = %d %s", w.Code, w.Body.String())
	}
	var created struct {
		ID string `json:"id"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &created); err != nil || created.ID == "" {
		t.Fatalf("création sans id: %s (%v)", w.Body.String(), err)
	}

	// JSON invalide et date invalide / passée → 400.
	w = nlReq(r, http.MethodPost, "/v1/newsletters/"+created.ID+"/schedule", ownerID, `{oops`)
	if w.Code != http.StatusBadRequest {
		t.Fatalf("JSON invalide = %d, attendu 400", w.Code)
	}
	w = nlReq(r, http.MethodPost, "/v1/newsletters/"+created.ID+"/schedule", ownerID, `{"scheduledAt":"pas-une-date"}`)
	if w.Code != http.StatusBadRequest {
		t.Fatalf("date invalide = %d, attendu 400", w.Code)
	}
	past := time.Now().UTC().Add(-time.Minute).Format(time.RFC3339)
	w = nlReq(r, http.MethodPost, "/v1/newsletters/"+created.ID+"/schedule", ownerID, `{"scheduledAt":"`+past+`"}`)
	if w.Code != http.StatusBadRequest {
		t.Fatalf("date passée = %d %s, attendu 400", w.Code, w.Body.String())
	}

	// Programmation valide.
	future := time.Now().UTC().Add(2 * time.Hour).Truncate(time.Second)
	w = nlReq(r, http.MethodPost, "/v1/newsletters/"+created.ID+"/schedule", ownerID,
		`{"scheduledAt":"`+future.Format(time.RFC3339)+`"}`)
	if w.Code != http.StatusOK || !strings.Contains(w.Body.String(), `"scheduledAt"`) {
		t.Fatalf("schedule = %d %s", w.Code, w.Body.String())
	}
	var scheduledAt *string
	if err := poolTest.QueryRow(ctx, `SELECT "scheduledAt"::text FROM "NewsletterIssue" WHERE id = $1`, created.ID).Scan(&scheduledAt); err != nil {
		t.Fatalf("lecture scheduledAt: %v", err)
	}
	if scheduledAt == nil {
		t.Fatal("scheduledAt non enregistré en base")
	}

	// Étranger → 403.
	w = nlReq(r, http.MethodPost, "/v1/newsletters/"+created.ID+"/schedule", stranger,
		`{"scheduledAt":"`+future.Add(time.Hour).Format(time.RFC3339)+`"}`)
	if w.Code != http.StatusForbidden {
		t.Fatalf("schedule étranger = %d, attendu 403", w.Code)
	}

	// PATCH éditorial conserve la programmation.
	w = nlReq(r, http.MethodPatch, "/v1/newsletters/"+created.ID, ownerID,
		`{"subject":"À programmer — modifié","html":"<p>Contenu 2</p>"}`)
	if w.Code != http.StatusOK {
		t.Fatalf("patch = %d %s", w.Code, w.Body.String())
	}
	var stillScheduled *string
	if err := poolTest.QueryRow(ctx, `SELECT "scheduledAt"::text FROM "NewsletterIssue" WHERE id = $1`, created.ID).Scan(&stillScheduled); err != nil {
		t.Fatalf("relecture après patch: %v", err)
	}
	if stillScheduled == nil {
		t.Fatal("PATCH a effacé scheduledAt")
	}

	// Annulation.
	w = nlReq(r, http.MethodDelete, "/v1/newsletters/"+created.ID+"/schedule", ownerID, "")
	if w.Code != http.StatusOK || !strings.Contains(w.Body.String(), `"scheduledAt":null`) {
		t.Fatalf("cancel = %d %s", w.Code, w.Body.String())
	}
	var cleared *string
	if err := poolTest.QueryRow(ctx, `SELECT "scheduledAt"::text FROM "NewsletterIssue" WHERE id = $1`, created.ID).Scan(&cleared); err != nil {
		t.Fatalf("relecture après annulation: %v", err)
	}
	if cleared != nil {
		t.Fatalf("scheduledAt après annulation = %v, attendu NULL", *cleared)
	}

	// Reprogrammer puis envoyer immédiatement : scheduledAt est effacé, et
	// programmer une issue SENDING est refusé.
	w = nlReq(r, http.MethodPost, "/v1/newsletters/"+created.ID+"/schedule", ownerID,
		`{"scheduledAt":"`+future.Format(time.RFC3339)+`"}`)
	if w.Code != http.StatusOK {
		t.Fatalf("reschedule = %d %s", w.Code, w.Body.String())
	}
	w = nlReq(r, http.MethodPost, "/v1/newsletters/"+created.ID+"/send", ownerID, "")
	if w.Code != http.StatusOK {
		t.Fatalf("send = %d %s", w.Code, w.Body.String())
	}
	var afterSend *string
	if err := poolTest.QueryRow(ctx, `SELECT "scheduledAt"::text FROM "NewsletterIssue" WHERE id = $1`, created.ID).Scan(&afterSend); err != nil {
		t.Fatalf("lecture scheduledAt après send: %v", err)
	}
	if afterSend != nil {
		t.Fatalf("scheduledAt après send = %v, attendu NULL", *afterSend)
	}
	w = nlReq(r, http.MethodPost, "/v1/newsletters/"+created.ID+"/schedule", ownerID,
		`{"scheduledAt":"`+future.Add(time.Hour).Format(time.RFC3339)+`"}`)
	if w.Code != http.StatusBadRequest {
		t.Fatalf("schedule SENDING = %d %s, attendu 400", w.Code, w.Body.String())
	}
}

package newsletters

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgtype"
)

func TestNewsletterScheduleLifecycle(t *testing.T) {
	ctx := context.Background()
	seedNewsletterEnv(t, ctx)
	svc := newTestService()

	issue, err := svc.CreateDraft(ctx, ownerID, CreateInput{
		PublisherID: pubID,
		Subject:     "Programmée",
		Html:        "<p>Bonjour</p>",
	})
	if err != nil {
		t.Fatalf("create: %v", err)
	}

	future := time.Now().UTC().Add(time.Hour).Truncate(time.Second)
	scheduled, err := svc.Schedule(ctx, ownerID, issue.ID, future)
	if err != nil {
		t.Fatalf("schedule: %v", err)
	}
	if scheduled.ScheduledAt == nil {
		t.Fatal("scheduledAt nil après programmation")
	}
	parsed, err := time.Parse(time.RFC3339, *scheduled.ScheduledAt)
	if err != nil || !parsed.Equal(future) {
		t.Fatalf("scheduledAt = %v (%v), attendu %v", scheduled.ScheduledAt, err, future)
	}
	var stored pgtype.Timestamp
	if err := poolTest.QueryRow(ctx, `SELECT "scheduledAt" FROM "NewsletterIssue" WHERE id = $1`, issue.ID).Scan(&stored); err != nil {
		t.Fatalf("lecture scheduledAt: %v", err)
	}
	if !stored.Valid || !stored.Time.UTC().Equal(future) {
		t.Fatalf("scheduledAt en base = %+v, attendu %v", stored, future)
	}

	// Une mise à jour éditoriale du brouillon n'efface pas la programmation.
	updated, err := svc.UpdateDraft(ctx, ownerID, issue.ID, CreateInput{
		Subject: "Programmée — corrigée",
		Html:    "<p>Bonjour 2</p>",
	})
	if err != nil {
		t.Fatalf("update: %v", err)
	}
	if updated.ScheduledAt == nil {
		t.Fatal("PATCH a effacé scheduledAt")
	}
	var stillScheduled pgtype.Timestamp
	if err := poolTest.QueryRow(ctx, `SELECT "scheduledAt" FROM "NewsletterIssue" WHERE id = $1`, issue.ID).Scan(&stillScheduled); err != nil {
		t.Fatalf("relecture scheduledAt: %v", err)
	}
	if !stillScheduled.Valid || !stillScheduled.Time.UTC().Equal(future) {
		t.Fatalf("scheduledAt perdu après PATCH: %+v", stillScheduled)
	}

	// Annulation.
	cancelled, err := svc.CancelSchedule(ctx, ownerID, issue.ID)
	if err != nil {
		t.Fatalf("cancel: %v", err)
	}
	if cancelled.ScheduledAt != nil {
		t.Fatalf("scheduledAt = %v, attendu nil", *cancelled.ScheduledAt)
	}
	var cleared pgtype.Timestamp
	if err := poolTest.QueryRow(ctx, `SELECT "scheduledAt" FROM "NewsletterIssue" WHERE id = $1`, issue.ID).Scan(&cleared); err != nil {
		t.Fatalf("relecture scheduledAt annulé: %v", err)
	}
	if cleared.Valid {
		t.Fatalf("scheduledAt en base = %+v, attendu NULL", cleared)
	}

	// Reprogrammation puis envoi immédiat : l'envoi annule la planification.
	if _, err := svc.Schedule(ctx, ownerID, issue.ID, future); err != nil {
		t.Fatalf("reschedule: %v", err)
	}
	if err := svc.Send(ctx, ownerID, issue.ID); err != nil {
		t.Fatalf("send: %v", err)
	}
	var status string
	var afterSend pgtype.Timestamp
	if err := poolTest.QueryRow(ctx, `SELECT status, "scheduledAt" FROM "NewsletterIssue" WHERE id = $1`, issue.ID).Scan(&status, &afterSend); err != nil {
		t.Fatalf("état après send: %v", err)
	}
	if status != "SENDING" || afterSend.Valid {
		t.Fatalf("après send : status=%s scheduledAt=%+v, attendu SENDING/NULL", status, afterSend)
	}
	if _, err := svc.Schedule(ctx, ownerID, issue.ID, future); !errors.Is(err, errNotDraft) {
		t.Fatalf("schedule SENDING = %v, attendu errNotDraft", err)
	}
	if _, err := svc.CancelSchedule(ctx, ownerID, issue.ID); !errors.Is(err, errNotDraft) {
		t.Fatalf("cancel SENDING = %v, attendu errNotDraft", err)
	}
}

func TestNewsletterScheduleValidationAndOwnership(t *testing.T) {
	ctx := context.Background()
	seedNewsletterEnv(t, ctx)
	svc := newTestService()
	issue, err := svc.CreateDraft(ctx, ownerID, CreateInput{
		PublisherID: pubID, Subject: "Validation", Html: "<p>OK</p>",
	})
	if err != nil {
		t.Fatalf("create: %v", err)
	}

	if _, err := svc.Schedule(ctx, ownerID, issue.ID, time.Now().UTC().Add(-time.Minute)); !errors.Is(err, errInvalidSchedule) {
		t.Fatalf("date passée = %v, attendu errInvalidSchedule", err)
	}
	if _, err := svc.Schedule(ctx, ownerID, issue.ID, time.Now().UTC().Add(400*24*time.Hour)); !errors.Is(err, errInvalidSchedule) {
		t.Fatalf("date trop lointaine = %v, attendu errInvalidSchedule", err)
	}
	if _, err := svc.Schedule(ctx, stranger, issue.ID, time.Now().UTC().Add(time.Hour)); !errors.Is(err, errForbidden) {
		t.Fatalf("étranger = %v, attendu errForbidden", err)
	}
	if _, err := svc.CancelSchedule(ctx, stranger, issue.ID); !errors.Is(err, errForbidden) {
		t.Fatalf("cancel étranger = %v, attendu errForbidden", err)
	}
	if _, err := svc.Schedule(ctx, ownerID, "issue_inconnue", time.Now().UTC().Add(time.Hour)); !errors.Is(err, errNotFound) {
		t.Fatalf("issue inconnue = %v, attendu errNotFound", err)
	}
}

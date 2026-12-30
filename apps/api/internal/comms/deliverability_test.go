package comms

import (
	"context"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/qoefi/api/internal/testutil"
)

func resetDeliverabilityEmail(t *testing.T, ctx context.Context, pool *pgxpool.Pool, email string) {
	t.Helper()
	if _, err := pool.Exec(ctx, `DELETE FROM "EmailDeliverabilityEvent" WHERE LOWER(email) = LOWER($1)`, email); err != nil {
		t.Fatalf("cleanup events: %v", err)
	}
	if _, err := pool.Exec(ctx, `DELETE FROM "EmailSuppression" WHERE LOWER(email) = LOWER($1)`, email); err != nil {
		t.Fatalf("cleanup suppressions: %v", err)
	}
}

func TestRecordDeliverabilityEvent_SoftBounceThresholdAndDeliveredReset(t *testing.T) {
	ctx := context.Background()
	pool := testutil.MustPool(t)
	email := "deliv-soft@test.dev"
	resetDeliverabilityEmail(t, ctx, pool, email)
	t.Cleanup(func() { resetDeliverabilityEmail(t, ctx, pool, email) })

	// Horodatages explicites et espacés : la colonne est en millisecondes,
	// des événements trop rapprochés rendraient l'ordre ambigu.
	base := time.Now().UTC().Add(-time.Hour)

	for i := 0; i < SoftBounceThreshold-1; i++ {
		suppressed, err := RecordDeliverabilityEvent(ctx, pool, DeliverabilityEvent{
			Email: email, EventType: "soft_bounce", Provider: "resend",
			OccurredAt: base.Add(time.Duration(i) * time.Second),
		})
		if err != nil {
			t.Fatalf("soft_bounce %d: %v", i+1, err)
		}
		if suppressed {
			t.Fatalf("suppression prématurée au rebond %d", i+1)
		}
	}

	// Une livraison remet le compteur à zéro : le rebond suivant ne supprime pas.
	deliveredAt := base.Add(10 * time.Second)
	if suppressed, err := RecordDeliverabilityEvent(ctx, pool, DeliverabilityEvent{
		Email: email, EventType: "delivered", Provider: "resend", OccurredAt: deliveredAt,
	}); err != nil || suppressed {
		t.Fatalf("delivered = %v, %v", suppressed, err)
	}
	next := deliveredAt.Add(time.Second)
	if suppressed, err := RecordDeliverabilityEvent(ctx, pool, DeliverabilityEvent{
		Email: email, EventType: "soft_bounce", Provider: "resend", OccurredAt: next,
	}); err != nil || suppressed {
		t.Fatalf("soft_bounce après livraison = %v, %v", suppressed, err)
	}

	// On remonte à SoftBounceThreshold rebonds depuis la dernière livraison.
	for i := 0; i < SoftBounceThreshold-2; i++ {
		next = next.Add(time.Second)
		if suppressed, err := RecordDeliverabilityEvent(ctx, pool, DeliverabilityEvent{
			Email: email, EventType: "soft_bounce", Provider: "resend", OccurredAt: next,
		}); err != nil || suppressed {
			t.Fatalf("soft_bounce intermédiaire = %v, %v", suppressed, err)
		}
	}
	suppressed, err := RecordDeliverabilityEvent(ctx, pool, DeliverabilityEvent{
		Email: email, EventType: "soft_bounce", Provider: "resend", OccurredAt: next.Add(time.Second),
	})
	if err != nil {
		t.Fatalf("soft_bounce final: %v", err)
	}
	if !suppressed {
		t.Fatalf("attendu suppression au %de rebond mou", SoftBounceThreshold)
	}
	var reason string
	if err := pool.QueryRow(ctx, `
		SELECT reason FROM "EmailSuppression"
		WHERE LOWER(email) = LOWER($1) AND scope = 'global'`, email).Scan(&reason); err != nil {
		t.Fatalf("lecture suppression: %v", err)
	}
	if reason != "soft_bounce" {
		t.Errorf("raison suppression = %q, attendu soft_bounce", reason)
	}
}

func TestRecordDeliverabilityEvent_HardBounceComplaintAndDedupe(t *testing.T) {
	ctx := context.Background()
	pool := testutil.MustPool(t)
	email := "deliv-hard@test.dev"
	resetDeliverabilityEmail(t, ctx, pool, email)
	t.Cleanup(func() { resetDeliverabilityEmail(t, ctx, pool, email) })

	ev := DeliverabilityEvent{
		Email: email, EventType: "hard_bounce", Provider: "resend",
		ProviderEventID: "msg_1:email.bounced", Diagnostic: "550 user unknown",
		OccurredAt: time.Now().UTC(),
	}
	suppressed, err := RecordDeliverabilityEvent(ctx, pool, ev)
	if err != nil || !suppressed {
		t.Fatalf("hard_bounce = %v, %v", suppressed, err)
	}
	// Rejeu du même événement fournisseur : pas de doublon journalisé, pas d'erreur.
	if _, err := RecordDeliverabilityEvent(ctx, pool, ev); err != nil {
		t.Fatalf("rejeu hard_bounce: %v", err)
	}
	var count int
	if err := pool.QueryRow(ctx, `
		SELECT COUNT(*)::int FROM "EmailDeliverabilityEvent"
		WHERE LOWER(email) = LOWER($1) AND "providerEventId" = $2`, email, ev.ProviderEventID).Scan(&count); err != nil {
		t.Fatalf("count events: %v", err)
	}
	if count != 1 {
		t.Errorf("événements dédupliqués = %d, attendu 1", count)
	}
	var reason string
	if err := pool.QueryRow(ctx, `
		SELECT reason FROM "EmailSuppression"
		WHERE LOWER(email) = LOWER($1) AND scope = 'global'`, email).Scan(&reason); err != nil {
		t.Fatalf("lecture suppression: %v", err)
	}
	if reason != "hard_bounce" {
		t.Errorf("raison = %q, attendu hard_bounce", reason)
	}

	// Plainte : suppression globale immédiate, sans écraser une ligne existante.
	complaintEmail := "deliv-complaint@test.dev"
	resetDeliverabilityEmail(t, ctx, pool, complaintEmail)
	t.Cleanup(func() { resetDeliverabilityEmail(t, ctx, pool, complaintEmail) })
	if suppressed, err := RecordDeliverabilityEvent(ctx, pool, DeliverabilityEvent{
		Email: complaintEmail, EventType: "complaint", Provider: "resend",
	}); err != nil || !suppressed {
		t.Fatalf("complaint = %v, %v", suppressed, err)
	}
	if err := pool.QueryRow(ctx, `
		SELECT reason FROM "EmailSuppression"
		WHERE LOWER(email) = LOWER($1) AND scope = 'global'`, complaintEmail).Scan(&reason); err != nil {
		t.Fatalf("lecture suppression plainte: %v", err)
	}
	if reason != "complaint" {
		t.Errorf("raison plainte = %q, attendu complaint", reason)
	}
}

func TestRecordSuppression_SoftBounceAndExistingReasonNoConflict(t *testing.T) {
	ctx := context.Background()
	pool := testutil.MustPool(t)
	email := "deliv-conflict@test.dev"
	resetDeliverabilityEmail(t, ctx, pool, email)
	t.Cleanup(func() { resetDeliverabilityEmail(t, ctx, pool, email) })

	if err := RecordSuppression(ctx, pool, email, "global", nil, "soft_bounce", "test"); err != nil {
		t.Fatalf("soft_bounce: %v", err)
	}
	// Une autre raison sur la même adresse ne doit pas violer l'index unique.
	if err := RecordSuppression(ctx, pool, email, "global", nil, "complaint", "test"); err != nil {
		t.Fatalf("complaint sur adresse déjà supprimée: %v", err)
	}
}

func TestRecordDeliverabilityEvent_StoresPublisherID(t *testing.T) {
	ctx := context.Background()
	pool := testutil.MustPool(t)
	email := "deliv-pub-attr@test.dev"
	pubID := "pub_deliv_attr_test"
	resetDeliverabilityEmail(t, ctx, pool, email)
	t.Cleanup(func() { resetDeliverabilityEmail(t, ctx, pool, email) })

	suppressed, err := RecordDeliverabilityEvent(ctx, pool, DeliverabilityEvent{
		Email:       email,
		EventType:   "hard_bounce",
		Provider:    "stalwart",
		Diagnostic:  "550 user unknown",
		PublisherID: pubID,
	})
	if err != nil || !suppressed {
		t.Fatalf("hard_bounce avec publisherId = (%v, %v), attendu (true, nil)", suppressed, err)
	}

	var storedPub string
	if err := pool.QueryRow(ctx, `
		SELECT COALESCE("publisherId", '') FROM "EmailDeliverabilityEvent"
		WHERE LOWER(email) = LOWER($1) AND "eventType" = 'hard_bounce'
		ORDER BY "createdAt" DESC LIMIT 1`, email).Scan(&storedPub); err != nil {
		t.Fatalf("lecture EmailDeliverabilityEvent: %v", err)
	}
	if storedPub != pubID {
		t.Fatalf("publisherId stocké = %q, attendu %q", storedPub, pubID)
	}

	var scope, reason string
	if err := pool.QueryRow(ctx, `
		SELECT scope, reason FROM "EmailSuppression"
		WHERE LOWER(email) = LOWER($1) AND scope = 'global'
		LIMIT 1`, email).Scan(&scope, &reason); err != nil {
		t.Fatalf("lecture EmailSuppression globale: %v", err)
	}
	if scope != "global" || reason != "hard_bounce" {
		t.Fatalf("suppression = (%q, %q), attendu (global, hard_bounce)", scope, reason)
	}
}

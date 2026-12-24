package workers

import (
	"context"
	"testing"
	"time"

	"github.com/qoefi/api/internal/subscriptions"
	"github.com/qoefi/api/internal/testutil"
)

// Un litige Stripe coupe le Plus Stripe du compte et enregistre le dossier ;
// un octroi manuel du même compte n'est PAS écrasé (grantedBy != 'stripe').
func TestStripe_Dispute_RemovesPlus_RecordsDispute_KeepsManual(t *testing.T) {
	requirePool(t)
	ctx := context.Background()
	fx, err := testutil.SeedWebhooks(ctx, poolTest)
	if err != nil {
		t.Fatalf("seed: %v", err)
	}
	worker := NewStripeWorker(poolTest, nil)
	now := time.Now().UTC()
	const subID = "sub_dispute_1"
	if _, err := poolTest.Exec(ctx, `DELETE FROM "SubscriptionGrant" WHERE "subjectId" = $1`, fx.OwnerID); err != nil {
		t.Fatalf("clean grants: %v", err)
	}
	if _, err := poolTest.Exec(ctx, `DELETE FROM "StripeDispute" WHERE id IN ('dp_worker_test_1')`); err != nil {
		t.Fatalf("clean dispute: %v", err)
	}

	if _, err := subscriptions.EnsurePlanGrant(ctx, poolTest,
		subscriptions.SubjectUser, fx.OwnerID, subscriptions.PlanPlus,
		now, now.AddDate(0, 1, 0), "stripe", "stripe:"+subID, now); err != nil {
		t.Fatalf("octroi Stripe: %v", err)
	}
	manualEnd := now.AddDate(0, 0, 30)
	if _, err := subscriptions.GrantPlan(ctx, poolTest,
		subscriptions.SubjectUser, fx.OwnerID, subscriptions.PlanPlus,
		now, &manualEnd, "staff-manual", "offert", now); err != nil {
		t.Fatalf("octroi manuel: %v", err)
	}

	if err := worker.HandleStripeEvent(ctx, stripeTask(t, "evt_dispute_1", "charge.dispute.created", map[string]any{
		"object": map[string]any{
			"id":       "dp_worker_test_1",
			"charge":   "ch_test_1",
			"amount":   float64(399),
			"currency": "eur",
			"reason":   "fraudulent",
			"status":   "needs_response",
			"created":  float64(now.Unix()),
			"metadata": map[string]any{"userId": fx.OwnerID},
			"evidence_details": map[string]any{
				"due_by": float64(now.Add(7 * 24 * time.Hour).Unix()),
			},
		},
	})); err != nil {
		t.Fatalf("dispute.created: %v", err)
	}

	var stripeActive, manualActive bool
	if err := poolTest.QueryRow(ctx, `
		SELECT
		  EXISTS(SELECT 1 FROM "SubscriptionGrant"
		          WHERE "subjectId" = $1 AND "plan" = 'plus' AND "grantedBy" = 'stripe'
		            AND ("endsAt" IS NULL OR "endsAt" > $2::timestamp)),
		  EXISTS(SELECT 1 FROM "SubscriptionGrant"
		          WHERE "subjectId" = $1 AND "plan" = 'plus' AND "grantedBy" = 'staff-manual'
		            AND ("endsAt" IS NULL OR "endsAt" > $2::timestamp))`,
		fx.OwnerID, time.Now().UTC()).Scan(&stripeActive, &manualActive); err != nil {
		t.Fatalf("lecture octrois: %v", err)
	}
	if stripeActive {
		t.Fatal("octroi Plus Stripe encore effectif après litige")
	}
	if !manualActive {
		t.Fatal("octroi Plus manuel écrasé par le litige Stripe")
	}

	var amount int
	var reason, status, email string
	var evidenceDue *time.Time
	if err := poolTest.QueryRow(ctx, `
		SELECT "amountCents", reason, status, email, "evidenceDueBy"
		  FROM "StripeDispute" WHERE id = 'dp_worker_test_1'`).
		Scan(&amount, &reason, &status, &email, &evidenceDue); err != nil {
		t.Fatalf("lecture litige: %v", err)
	}
	if amount != 399 || reason != "fraudulent" || status != "needs_response" || evidenceDue == nil || email == "" {
		t.Fatalf("litige mal enregistré: amount=%d reason=%q status=%q email=%q due=%v", amount, reason, status, email, evidenceDue)
	}

	// Clôture : statut mis à jour, résolution humaine non écrasée.
	if err := worker.HandleStripeEvent(ctx, stripeTask(t, "evt_dispute_2", "charge.dispute.closed", map[string]any{
		"object": map[string]any{
			"id":       "dp_worker_test_1",
			"charge":   "ch_test_1",
			"status":   "won",
			"amount":   float64(399),
			"currency": "eur",
			"reason":   "fraudulent",
		},
	})); err != nil {
		t.Fatalf("dispute.closed: %v", err)
	}
	if err := poolTest.QueryRow(ctx, `SELECT status FROM "StripeDispute" WHERE id = 'dp_worker_test_1'`).Scan(&status); err != nil {
		t.Fatalf("statut après clôture: %v", err)
	}
	if status != "won" {
		t.Fatalf("statut = %q, attendu won", status)
	}
}

// Un renouvellement Stripe (subscription.updated actif) prolonge l'octroi
// Stripe mais ne touche jamais l'octroi manuel du même compte.
func TestStripe_SubscriptionUpdated_DoesNotOverwriteManualGrant(t *testing.T) {
	requirePool(t)
	ctx := context.Background()
	fx, err := testutil.SeedWebhooks(ctx, poolTest)
	if err != nil {
		t.Fatalf("seed: %v", err)
	}
	worker := NewStripeWorker(poolTest, nil)
	now := time.Now().UTC()
	if _, err := poolTest.Exec(ctx, `DELETE FROM "SubscriptionGrant" WHERE "subjectId" = $1`, fx.OwnerID); err != nil {
		t.Fatalf("clean grants: %v", err)
	}
	manualEnd := now.AddDate(0, 0, 10).Truncate(time.Second)
	manual, err := subscriptions.GrantPlan(ctx, poolTest,
		subscriptions.SubjectUser, fx.OwnerID, subscriptions.PlanPlus,
		now, &manualEnd, "staff-manual", "offert", now)
	if err != nil {
		t.Fatalf("octroi manuel: %v", err)
	}
	if err := worker.HandleStripeEvent(ctx, stripeTask(t, "evt_sub_updated_manual", "customer.subscription.updated", map[string]any{
		"object": map[string]any{
			"id":                 "sub_manual_check",
			"status":             "active",
			"current_period_end": float64(now.AddDate(0, 1, 0).Unix()),
			"metadata":           map[string]any{"plan": "plus", "userId": fx.OwnerID},
		},
	})); err != nil {
		t.Fatalf("subscription.updated: %v", err)
	}
	var grantedBy, note string
	var endsAt *time.Time
	if err := poolTest.QueryRow(ctx, `
		SELECT "grantedBy", note, "endsAt" FROM "SubscriptionGrant" WHERE id = $1`, manual.ID).
		Scan(&grantedBy, &note, &endsAt); err != nil {
		t.Fatalf("relecture octroi manuel: %v", err)
	}
	if grantedBy != "staff-manual" || note != "offert" || endsAt == nil || !endsAt.Equal(manualEnd) {
		t.Fatalf("octroi manuel modifié par le webhook: by=%q note=%q endsAt=%v (attendu %v)", grantedBy, note, endsAt, manualEnd)
	}
}

// Le rattachement par User.stripeCustomerId suffit quand le litige n'a pas de
// metadata (cas réel d'un événement charge.dispute.* sans contexte Checkout).
func TestStripe_Dispute_ResolvesByCustomerID(t *testing.T) {
	requirePool(t)
	ctx := context.Background()
	fx, err := testutil.SeedWebhooks(ctx, poolTest)
	if err != nil {
		t.Fatalf("seed: %v", err)
	}
	const customerID = "cus_dispute_lookup"
	if _, err := poolTest.Exec(ctx, `UPDATE "User" SET "stripeCustomerId" = $2 WHERE id = $1::uuid`,
		fx.OwnerID, customerID); err != nil {
		t.Fatalf("link customer: %v", err)
	}
	if _, err := poolTest.Exec(ctx, `DELETE FROM "SubscriptionGrant" WHERE "subjectId" = $1`, fx.OwnerID); err != nil {
		t.Fatalf("clean grants: %v", err)
	}
	if _, err := poolTest.Exec(ctx, `DELETE FROM "StripeDispute" WHERE id = 'dp_worker_test_2'`); err != nil {
		t.Fatalf("clean dispute: %v", err)
	}
	now := time.Now().UTC()
	if _, err := subscriptions.EnsurePlanGrant(ctx, poolTest,
		subscriptions.SubjectUser, fx.OwnerID, subscriptions.PlanPlus,
		now, now.AddDate(0, 1, 0), "stripe", "stripe:sub_dispute_2", now); err != nil {
		t.Fatalf("octroi Stripe: %v", err)
	}
	worker := NewStripeWorker(poolTest, nil)
	if err := worker.HandleStripeEvent(ctx, stripeTask(t, "evt_dispute_3", "charge.dispute.created", map[string]any{
		"object": map[string]any{
			"id":       "dp_worker_test_2",
			"charge":   "ch_test_2",
			"customer": customerID,
			"amount":   float64(399),
			"currency": "eur",
			"reason":   "general",
			"status":   "needs_response",
		},
	})); err != nil {
		t.Fatalf("dispute.created: %v", err)
	}
	var uid string
	var active bool
	if err := poolTest.QueryRow(ctx, `SELECT COALESCE("userId"::text, '') FROM "StripeDispute" WHERE id = 'dp_worker_test_2'`).Scan(&uid); err != nil {
		t.Fatalf("litige userId: %v", err)
	}
	if uid != fx.OwnerID {
		t.Fatalf("userId = %q, attendu %q", uid, fx.OwnerID)
	}
	if err := poolTest.QueryRow(ctx, `
		SELECT EXISTS(SELECT 1 FROM "SubscriptionGrant"
		          WHERE "subjectId" = $1 AND "grantedBy" = 'stripe' AND "plan" = 'plus'
		            AND ("endsAt" IS NULL OR "endsAt" > $2::timestamp))`,
		fx.OwnerID, time.Now().UTC()).Scan(&active); err != nil {
		t.Fatalf("octroi: %v", err)
	}
	if active {
		t.Fatal("Plus Stripe encore actif après litige résolu par client Stripe")
	}
}

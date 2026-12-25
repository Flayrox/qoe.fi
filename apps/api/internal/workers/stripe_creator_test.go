package workers

import (
	"context"
	"testing"
)

// Parcours abonnement créateur : la session Checkout pose le droit, la
// facture comptabilise le paiement UNE fois (LTV + part créateur nette de la
// commission). Le premier paiement déclenche les deux événements Stripe ; la
// LTV ne doit pas être comptée deux fois.
func TestStripe_CheckoutPuisInvoice_CompteLePaiementUneFois(t *testing.T) {
	pubID, ownerID := seedStripe(t)
	ctx := context.Background()
	worker := NewStripeWorker(poolTest, nil)
	const email = "abonne-createur@test.dev"

	if err := worker.HandleStripeEvent(ctx, stripeTask(t, "evt_creator_checkout", "checkout.session.completed", map[string]any{
		"object": map[string]any{
			"id":             "cs_test_creator",
			"customer":       "cus_test_creator",
			"subscription":   "sub_test_creator",
			"customer_email": email,
			"amount_total":   float64(500),
			"metadata": map[string]any{
				"plan":            "publication",
				"creatorId":       pubID,
				"subscriberEmail": email,
			},
		},
	})); err != nil {
		t.Fatalf("checkout.session.completed: %v", err)
	}

	// Droit posé, aucun montant encore comptabilisé (la facture arrive après).
	var isPremium bool
	var ltv int32
	var stripeSub string
	if err := poolTest.QueryRow(ctx, `
		SELECT "isPremium", "ltvCents", COALESCE("stripeSubscriptionId", '')
		FROM "Subscriber" WHERE email = $1 AND "publisherId" = $2`, email, pubID).
		Scan(&isPremium, &ltv, &stripeSub); err != nil {
		t.Fatalf("abonné après Checkout: %v", err)
	}
	if !isPremium || ltv != 0 || stripeSub != "sub_test_creator" {
		t.Fatalf("après Checkout: premium=%v ltv=%d sub=%q (attendu true, 0, sub_test_creator)", isPremium, ltv, stripeSub)
	}

	if err := worker.HandleStripeEvent(ctx, stripeTask(t, "evt_creator_invoice", "invoice.payment_succeeded", map[string]any{
		"object": map[string]any{
			"id":             "in_test_creator",
			"subscription":   "sub_test_creator",
			"customer_email": email,
			"amount_paid":    float64(500), // 5,00 €
			"metadata": map[string]any{
				"plan":            "publication",
				"creatorId":       pubID,
				"subscriberEmail": email,
			},
		},
	})); err != nil {
		t.Fatalf("invoice.payment_succeeded: %v", err)
	}

	if err := poolTest.QueryRow(ctx, `
		SELECT "isPremium", "ltvCents" FROM "Subscriber"
		WHERE email = $1 AND "publisherId" = $2`, email, pubID).Scan(&isPremium, &ltv); err != nil {
		t.Fatalf("abonné après facture: %v", err)
	}
	if !isPremium || ltv != 500 {
		t.Fatalf("après facture: premium=%v ltv=%d (attendu true, 500)", isPremium, ltv)
	}

	var balance int32
	if err := poolTest.QueryRow(ctx,
		`SELECT "walletBalanceCents" FROM "User" WHERE id = $1`, ownerID).Scan(&balance); err != nil {
		t.Fatalf("wallet: %v", err)
	}
	if balance != 450 {
		t.Fatalf("wallet = %d, attendu 450 (500 - 10%% de commission)", balance)
	}
	var txCount int
	if err := poolTest.QueryRow(ctx, `
		SELECT count(*) FROM "WalletTransaction"
		WHERE "userId" = $1::uuid AND type = 'DEPOSIT' AND "amountCents" = 450`, ownerID).Scan(&txCount); err != nil {
		t.Fatalf("mouvements wallet: %v", err)
	}
	if txCount != 1 {
		t.Fatalf("mouvements DEPOSIT = %d, attendu 1", txCount)
	}
}

// Un renouvellement (deuxième facture) ajoute la LTV et crédite la part du
// créateur une fois de plus, sans toucher au droit.
func TestStripe_Renouvellement_ComptabiliseEncore(t *testing.T) {
	pubID, ownerID := seedStripe(t)
	ctx := context.Background()
	worker := NewStripeWorker(poolTest, nil)
	const email = "renouvellement-createur@test.dev"
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "Subscriber" (id, email, "publisherId", status, "isActive", "isPremium", "ltvCents", "updatedAt")
		VALUES (gen_random_uuid()::text, $1, $2, 'ACTIVE', true, true, 500, now())`, email, pubID); err != nil {
		t.Fatalf("abonné: %v", err)
	}
	facture := func(eventID string) error {
		return worker.HandleStripeEvent(ctx, stripeTask(t, eventID, "invoice.payment_succeeded", map[string]any{
			"object": map[string]any{
				"subscription":   "sub_renouv",
				"customer_email": email,
				"amount_paid":    float64(500),
				"metadata": map[string]any{
					"plan":            "publication",
					"creatorId":       pubID,
					"subscriberEmail": email,
				},
			},
		}))
	}
	if err := facture("evt_renouv_1"); err != nil {
		t.Fatalf("facture 1: %v", err)
	}
	if err := facture("evt_renouv_2"); err != nil {
		t.Fatalf("facture 2: %v", err)
	}
	var ltv int32
	if err := poolTest.QueryRow(ctx, `SELECT "ltvCents" FROM "Subscriber" WHERE email = $1 AND "publisherId" = $2`, email, pubID).Scan(&ltv); err != nil {
		t.Fatalf("ltv: %v", err)
	}
	if ltv != 1500 {
		t.Fatalf("ltv = %d, attendu 1500 (500 existant + 2 × 500)", ltv)
	}
	var balance int32
	if err := poolTest.QueryRow(ctx, `SELECT "walletBalanceCents" FROM "User" WHERE id = $1`, ownerID).Scan(&balance); err != nil {
		t.Fatalf("wallet: %v", err)
	}
	if balance != 900 {
		t.Fatalf("wallet = %d, attendu 900 (2 × 450)", balance)
	}
}

package workers

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"

	"github.com/qoefi/api/internal/modules/admin"
	"github.com/qoefi/api/internal/modules/billing"
	"github.com/qoefi/api/internal/subscriptions"
)

// Cycle complet paiement → remboursement admin partiel → litige (retenu puis
// gagné) → remboursement Stripe du solde : LTV, portefeuille créateur,
// commissions, journal d'audit et abonnement restent cohérents à chaque étape.
func TestStripe_CyclePaiementRemboursementLitige(t *testing.T) {
	requirePool(t)
	ctx := context.Background()
	pubID, ownerID := seedStripe(t)
	const (
		adminID    = "00000000-0000-0000-0000-0000000000f1"
		email      = "cycle-refund@test.dev"
		invoiceID  = "in_cycle_1"
		chargeID   = "ch_cycle_1"
		piID       = "pi_cycle_1"
		subID      = "sub_cycle_1"
		adminRefID = "re_cycle_admin"
		extRefID   = "re_cycle_stripe"
	)
	if _, err := poolTest.Exec(ctx, `DELETE FROM "StripeRefund"; DELETE FROM "StripePayment"`); err != nil {
		t.Fatalf("clean ledger: %v", err)
	}
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "User" (id, email, username, name, role, "createdAt", "updatedAt")
		VALUES ($1, 'admin-cycle@test.dev', 'admincycle', 'Admin Cycle', 'superadmin', now(), now())`, adminID); err != nil {
		t.Fatalf("admin user: %v", err)
	}
	now := time.Now().UTC()
	if _, err := subscriptions.EnsurePlanGrant(ctx, poolTest, subscriptions.SubjectUser, ownerID,
		subscriptions.PlanPlus, now.Add(-time.Hour), now.AddDate(0, 1, 0), "stripe", "stripe:"+subID, now); err != nil {
		t.Fatalf("octroi Stripe: %v", err)
	}

	// Faux Stripe : enregistre le formulaire et l'en-tête d'idempotence.
	var stripeCalls int32
	var gotCharge, gotAmount, gotReason, gotIdem string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost || r.URL.Path != "/v1/refunds" {
			http.NotFound(w, r)
			return
		}
		atomic.AddInt32(&stripeCalls, 1)
		_ = r.ParseForm()
		gotCharge = r.PostForm.Get("charge")
		gotAmount = r.PostForm.Get("amount")
		gotReason = r.PostForm.Get("metadata[reason]")
		gotIdem = r.Header.Get("Idempotency-Key")
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{
			"id": adminRefID, "amount": 400, "currency": "eur", "status": "succeeded",
		})
	}))
	defer srv.Close()
	adminSvc := admin.NewService(poolTest)
	adminSvc.SetStripeClient(billing.NewStripeClient("sk_test_cycle", srv.URL))
	worker := NewStripeWorker(poolTest, nil)

	// 1) Paiement : LTV +1000, commission 10 % (100), net créateur 900.
	if err := worker.HandleStripeEvent(ctx, stripeTask(t, "evt_cycle_paid", "invoice.payment_succeeded", map[string]any{
		"object": map[string]any{
			"id":             invoiceID,
			"charge":         chargeID,
			"payment_intent": piID,
			"subscription":   subID,
			"customer":       "cus_cycle_1",
			"customer_email": email,
			"amount_paid":    float64(1000),
			"currency":       "eur",
			"created":        float64(now.Unix()),
			"metadata":       map[string]any{"creatorId": pubID, "subscriberEmail": email},
		},
	})); err != nil {
		t.Fatalf("paiement: %v", err)
	}
	pay := billing.NewLedger(poolTest)
	rec, err := pay.GetPayment(ctx, invoiceID)
	if err != nil {
		t.Fatalf("lecture paiement: %v", err)
	}
	if rec.AmountCents != 1000 || rec.FeeCents != 100 || rec.NetCents != 900 || rec.Status != "paid" {
		t.Fatalf("paiement incohérent: %+v", rec)
	}
	assertCycleCounters(t, email, pubID, ownerID, 1000, 900, "paid", true)

	// Rejeu du même paiement : aucun double comptage.
	if err := worker.HandleStripeEvent(ctx, stripeTask(t, "evt_cycle_paid_replay", "invoice.payment_succeeded", map[string]any{
		"object": map[string]any{
			"id": invoiceID, "charge": chargeID, "payment_intent": piID, "subscription": subID,
			"customer_email": email, "amount_paid": float64(1000), "currency": "eur",
			"metadata": map[string]any{"creatorId": pubID, "subscriberEmail": email},
		},
	})); err != nil {
		t.Fatalf("rejeu paiement: %v", err)
	}
	assertCycleCounters(t, email, pubID, ownerID, 1000, 900, "paid", true)

	// 2) Remboursement admin partiel (400) : motif/validation, Stripe appelé,
	// LTV -400, portefeuille -360 (commission au prorata 40), audit écrit.
	if _, err := adminSvc.RefundPayment(ctx, adminID, invoiceID, 400, "  "); err == nil {
		t.Fatal("remboursement sans motif accepté")
	}
	if _, err := adminSvc.RefundPayment(ctx, adminID, invoiceID, 1100, "trop"); err == nil {
		t.Fatal("remboursement supérieur au montant accepté")
	}
	if _, err := adminSvc.RefundPayment(ctx, adminID, invoiceID, 400, "demande client"); err != nil {
		t.Fatalf("remboursement admin: %v", err)
	}
	if atomic.LoadInt32(&stripeCalls) != 1 || gotCharge != chargeID || gotAmount != "400" || gotReason != "demande client" || gotIdem == "" {
		t.Fatalf("appel Stripe inattendu: calls=%d charge=%q amount=%q reason=%q idem=%q",
			stripeCalls, gotCharge, gotAmount, gotReason, gotIdem)
	}
	rec, _ = pay.GetPayment(ctx, invoiceID)
	if rec.RefundedCents != 400 || rec.ReversedCents != 400 || rec.Status != "partially_refunded" {
		t.Fatalf("après remboursement admin: %+v", rec)
	}
	assertCycleCounters(t, email, pubID, ownerID, 600, 540, "partially_refunded", true)
	refunds, err := pay.ListRefunds(ctx, 10)
	if err != nil || len(refunds) != 1 || refunds[0].ID != adminRefID || refunds[0].Source != "admin" ||
		refunds[0].AmountCents != 400 || refunds[0].FeeCents != 40 || refunds[0].NetCents != 360 ||
		refunds[0].Reason != "demande client" || refunds[0].CreatedBy != adminID {
		t.Fatalf("journal remboursements inattendu: %+v err=%v", refunds, err)
	}
	var auditCount int
	if err := poolTest.QueryRow(ctx, `
		SELECT count(*) FROM "AdminAuditLog"
		WHERE action = 'payment.refund' AND "targetId" = $1 AND "actorId" = $2::uuid
		  AND reason = 'demande client' AND "before" IS NOT NULL AND "after" IS NOT NULL`,
		invoiceID, adminID).Scan(&auditCount); err != nil {
		t.Fatalf("lecture audit: %v", err)
	}
	if auditCount != 1 {
		t.Fatalf("audit payment.refund = %d, attendu 1", auditCount)
	}

	// 3) Litige Stripe sur le solde (600) : retenu → LTV 0, portefeuille 0,
	// abonnement coupé (Subscriber + octroi Stripe), statut disputed.
	if err := worker.HandleStripeEvent(ctx, stripeTask(t, "evt_cycle_dispute", "charge.dispute.created", map[string]any{
		"object": map[string]any{
			"id": "dp_cycle_1", "charge": chargeID, "payment_intent": piID,
			"amount": float64(600), "currency": "eur", "reason": "fraudulent",
			"status": "needs_response", "created": float64(now.Unix()),
			"metadata": map[string]any{},
		},
	})); err != nil {
		t.Fatalf("litige créé: %v", err)
	}
	rec, _ = pay.GetPayment(ctx, invoiceID)
	if rec.RefundedCents != 400 || rec.DisputedCents != 600 || rec.ReversedCents != 1000 || rec.Status != "disputed" {
		t.Fatalf("après litige retenu: %+v", rec)
	}
	assertCycleCounters(t, email, pubID, ownerID, 0, 0, "disputed", false)
	assertStripeGrantCut(t, ownerID)

	// Litige gagné : les montants retenus sont restitués (LTV 600, portefeuille
	// 540). L'accès reste coupé : un litige gagné ne réactive pas le droit.
	if err := worker.HandleStripeEvent(ctx, stripeTask(t, "evt_cycle_dispute_won", "charge.dispute.closed", map[string]any{
		"object": map[string]any{
			"id": "dp_cycle_1", "charge": chargeID, "payment_intent": piID,
			"amount": float64(600), "currency": "eur", "reason": "fraudulent",
			"status": "won", "created": float64(now.Unix()),
			"metadata": map[string]any{},
		},
	})); err != nil {
		t.Fatalf("litige gagné: %v", err)
	}
	rec, _ = pay.GetPayment(ctx, invoiceID)
	if rec.RefundedCents != 400 || rec.DisputedCents != 0 || rec.ReversedCents != 400 || rec.Status != "partially_refunded" {
		t.Fatalf("après litige gagné: %+v", rec)
	}
	assertCycleCounters(t, email, pubID, ownerID, 600, 540, "partially_refunded", false)

	// 4) Remboursement déclenché côté Stripe (webhook charge.refunded) sur le
	// solde : mêmes effets (LTV 0, portefeuille 0, abonnement coupé).
	chargeRefunded := stripeTask(t, "evt_cycle_stripe_refund", "charge.refunded", map[string]any{
		"object": map[string]any{
			"id": chargeID, "payment_intent": piID, "amount": float64(1000),
			"amount_refunded": float64(1000), "refunded": true,
			"refunds": map[string]any{"data": []any{
				map[string]any{"id": extRefID, "amount": float64(600), "status": "succeeded", "reason": "requested_by_customer"},
			}},
		},
	})
	if err := worker.HandleStripeEvent(ctx, chargeRefunded); err != nil {
		t.Fatalf("charge.refunded: %v", err)
	}
	rec, _ = pay.GetPayment(ctx, invoiceID)
	if rec.RefundedCents != 1000 || rec.DisputedCents != 0 || rec.ReversedCents != 1000 || rec.Status != "refunded" || rec.RefundableCents != 0 {
		t.Fatalf("après remboursement Stripe: %+v", rec)
	}
	assertCycleCounters(t, email, pubID, ownerID, 0, 0, "refunded", false)
	assertStripeGrantCut(t, ownerID)
	refunds, _ = pay.ListRefunds(ctx, 10)
	if len(refunds) != 2 {
		t.Fatalf("remboursements = %d, attendu 2", len(refunds))
	}

	// Rejeu du webhook : idempotent, rien ne débite une seconde fois.
	if err := worker.HandleStripeEvent(ctx, chargeRefunded); err != nil {
		t.Fatalf("rejeu charge.refunded: %v", err)
	}
	assertCycleCounters(t, email, pubID, ownerID, 0, 0, "refunded", false)
	refunds, _ = pay.ListRefunds(ctx, 10)
	if len(refunds) != 2 {
		t.Fatalf("remboursements après rejeu = %d, attendu 2", len(refunds))
	}
}

func assertCycleCounters(t *testing.T, email, pubID, ownerID string, wantLTV, wantWallet int, wantPaymentStatus string, wantActive bool) {
	t.Helper()
	ctx := context.Background()
	var ltv int32
	var active, premium bool
	var status string
	if err := poolTest.QueryRow(ctx, `
		SELECT "ltvCents", "isActive", "isPremium", status::text FROM "Subscriber"
		WHERE email = $1 AND "publisherId" = $2`, email, pubID).Scan(&ltv, &active, &premium, &status); err != nil {
		t.Fatalf("lecture abonné: %v", err)
	}
	if int(ltv) != wantLTV || active != wantActive || premium != wantActive {
		t.Fatalf("abonné: ltv=%d active=%v premium=%v status=%s (attendu ltv=%d actif=%v)",
			ltv, active, premium, status, wantLTV, wantActive)
	}
	var wallet int32
	if err := poolTest.QueryRow(ctx, `SELECT "walletBalanceCents" FROM "User" WHERE id = $1`, ownerID).Scan(&wallet); err != nil {
		t.Fatalf("lecture portefeuille: %v", err)
	}
	if int(wallet) != wantWallet {
		t.Fatalf("portefeuille = %d, attendu %d", wallet, wantWallet)
	}
	var payStatus string
	if err := poolTest.QueryRow(ctx, `SELECT status FROM "StripePayment" ORDER BY "createdAt" DESC LIMIT 1`).Scan(&payStatus); err != nil {
		t.Fatalf("lecture statut paiement: %v", err)
	}
	if payStatus != wantPaymentStatus {
		t.Fatalf("statut paiement = %q, attendu %q", payStatus, wantPaymentStatus)
	}
	// Cohérence globale : somme des mouvements du portefeuille = solde courant.
	var sum int64
	if err := poolTest.QueryRow(ctx, `SELECT COALESCE(sum("amountCents"), 0) FROM "WalletTransaction" WHERE "userId" = $1::uuid`, ownerID).Scan(&sum); err != nil {
		t.Fatalf("somme mouvements: %v", err)
	}
	if int(sum) != wantWallet {
		t.Fatalf("somme mouvements portefeuille = %d, solde = %d", sum, wantWallet)
	}
}

func assertStripeGrantCut(t *testing.T, ownerID string) {
	t.Helper()
	var active bool
	if err := poolTest.QueryRow(context.Background(), `
		SELECT EXISTS(SELECT 1 FROM "SubscriptionGrant"
		              WHERE "subjectId" = $1 AND plan = 'plus' AND "grantedBy" = 'stripe'
		                AND ("endsAt" IS NULL OR "endsAt" > now()))`, ownerID).Scan(&active); err != nil {
		t.Fatalf("lecture octroi: %v", err)
	}
	if active {
		t.Fatal("octroi Plus Stripe encore effectif après remboursement/litige")
	}
}

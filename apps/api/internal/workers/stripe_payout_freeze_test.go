package workers

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/qoefi/api/internal/modules/admin"
	"github.com/qoefi/api/internal/modules/billing"
)

// Un litige relié à un paiement créateur met les versements Connect en pause
// (cadence manual), enregistre raison/date, alerte l'admin, puis les reprend
// quand le litige est gagné. L'écran revenus expose gains, solde, versements,
// remboursements, litiges et gel.
func TestStripe_LitigeGelVersementsEtRevenus(t *testing.T) {
	requirePool(t)
	ctx := context.Background()
	pubID, _ := seedStripe(t)
	const (
		accountID = "acct_freeze_1"
		email     = "freeze@test.dev"
		invoiceID = "in_freeze_1"
		chargeID  = "ch_freeze_1"
		adminID   = "00000000-0000-0000-0000-0000000000f2"
	)
	if _, err := poolTest.Exec(ctx, `DELETE FROM "StripeRefund"; DELETE FROM "StripePayment"; DELETE FROM "CreatorPayoutFreeze"; DELETE FROM "StripeDispute"`); err != nil {
		t.Fatalf("clean: %v", err)
	}
	if _, err := poolTest.Exec(ctx, `UPDATE "Publisher" SET "stripeAccountId" = $2 WHERE id = $1`, pubID, accountID); err != nil {
		t.Fatalf("compte connect: %v", err)
	}
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "User" (id, email, username, name, role, "createdAt", "updatedAt")
		VALUES ($1, 'admin-freeze@test.dev', 'adminfreeze', 'Admin Freeze', 'superadmin', now(), now())`, adminID); err != nil {
		t.Fatalf("admin: %v", err)
	}

	var mu sync.Mutex
	var schedules []string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch {
		case r.Method == http.MethodGet && r.URL.Path == "/v1/accounts/"+accountID:
			_, _ = w.Write([]byte(`{"id":"` + accountID + `","details_submitted":true,"charges_enabled":true,"payouts_enabled":true,
				"settings":{"payouts":{"schedule":{"interval":"daily","delay_days":2}}}}`))
		case r.Method == http.MethodPost && r.URL.Path == "/v1/accounts/"+accountID:
			_ = r.ParseForm()
			mu.Lock()
			schedules = append(schedules, r.PostForm.Get("settings[payouts][schedule][interval]"))
			mu.Unlock()
			_, _ = w.Write([]byte(`{"id":"` + accountID + `"}`))
		case r.Method == http.MethodGet && r.URL.Path == "/v1/balance":
			_, _ = w.Write([]byte(`{"available":[{"amount":200,"currency":"eur"}],"pending":[{"amount":700,"currency":"eur"}]}`))
		case r.Method == http.MethodGet && r.URL.Path == "/v1/payouts":
			_, _ = w.Write([]byte(`{"data":[{"id":"po_freeze_1","amount":500,"currency":"eur","status":"pending","arrival_date":1790000000}]}`))
		case r.Method == http.MethodPost && r.URL.Path == "/v1/accounts/"+accountID+"/login_links":
			_, _ = w.Write([]byte(`{"url":"https://connect.stripe.test/express/login"}`))
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()
	client := billing.NewStripeClient("sk_test_freeze", srv.URL)
	worker := NewStripeWorker(poolTest, nil)
	worker.SetStripeClient(client)

	// Paiement net : 1000 - 10 % = 900.
	if err := worker.HandleStripeEvent(ctx, stripeTask(t, "evt_freeze_paid", "invoice.payment_succeeded", map[string]any{
		"object": map[string]any{
			"id": invoiceID, "charge": chargeID, "payment_intent": "pi_freeze_1",
			"subscription": "sub_freeze_1", "customer": "cus_freeze_1", "customer_email": email,
			"amount_paid": float64(1000), "currency": "eur", "created": float64(time.Now().Unix()),
			"metadata": map[string]any{"creatorId": pubID, "subscriberEmail": email},
		},
	})); err != nil {
		t.Fatalf("paiement: %v", err)
	}

	// Écran revenus : gains, solde Stripe, prochain versement, lien dashboard.
	svc := billing.NewService(poolTest)
	earn, err := svc.CreatorEarnings(ctx, pubID, client)
	if err != nil {
		t.Fatalf("revenus: %v", err)
	}
	if earn.TotalEarnedCents != 900 || earn.PendingBalanceCents != 700 || earn.AvailableCents != 200 ||
		earn.PayoutSchedule != "daily" || len(earn.NextPayouts) != 1 || earn.NextPayouts[0].AmountCents != 500 ||
		earn.StripeDashboardUrl == "" || !earn.Connected || len(earn.Refunds) != 0 || len(earn.Disputes) != 0 {
		t.Fatalf("revenus initiaux incohérents: %+v", earn)
	}

	// Remboursement partiel Stripe (300) : net restant 630, remboursement listé.
	if err := worker.HandleStripeEvent(ctx, stripeTask(t, "evt_freeze_refund", "refund.created", map[string]any{
		"object": map[string]any{
			"id": "re_freeze_1", "charge": chargeID, "amount": float64(300),
			"status": "succeeded", "reason": "requested_by_customer",
		},
	})); err != nil {
		t.Fatalf("remboursement: %v", err)
	}
	earn, _ = svc.CreatorEarnings(ctx, pubID, client)
	if earn.TotalEarnedCents != 630 || len(earn.Refunds) != 1 || earn.Refunds[0].AmountCents != 300 {
		t.Fatalf("revenus après remboursement: %+v", earn)
	}

	// Litige sur le solde (700) : versements gelés via cadence manual.
	if err := worker.HandleStripeEvent(ctx, stripeTask(t, "evt_freeze_dispute", "charge.dispute.created", map[string]any{
		"object": map[string]any{
			"id": "dp_freeze_1", "charge": chargeID, "amount": float64(700),
			"currency": "eur", "reason": "fraudulent", "status": "needs_response",
			"created": float64(time.Now().Unix()),
		},
	})); err != nil {
		t.Fatalf("litige: %v", err)
	}
	mu.Lock()
	gotSchedules := append([]string(nil), schedules...)
	mu.Unlock()
	if len(gotSchedules) != 1 || gotSchedules[0] != "manual" {
		t.Fatalf("appels cadence Stripe = %v, attendu [manual]", gotSchedules)
	}
	var status, reason, previous, errMsg string
	var frozenAt time.Time
	var releasedAt *time.Time
	if err := poolTest.QueryRow(ctx, `
		SELECT status, reason, "previousSchedule", error, "frozenAt", "releasedAt"
		  FROM "CreatorPayoutFreeze" WHERE "disputeId" = 'dp_freeze_1'`).
		Scan(&status, &reason, &previous, &errMsg, &frozenAt, &releasedAt); err != nil {
		t.Fatalf("lecture gel: %v", err)
	}
	if status != "frozen" || reason != "fraudulent" || previous != "daily" || errMsg != "" || frozenAt.IsZero() || releasedAt != nil {
		t.Fatalf("gel incohérent: status=%q reason=%q previous=%q err=%q frozen=%v released=%v",
			status, reason, previous, errMsg, frozenAt, releasedAt)
	}
	// Alerte admin : le gel est visible dans l'overview de la console.
	adminSvc := admin.NewService(poolTest)
	overview, err := adminSvc.PaymentsOverview(ctx, adminID)
	if err != nil {
		t.Fatalf("overview admin: %v", err)
	}
	if len(overview.PayoutFreezes) != 1 || overview.PayoutFreezes[0].Status != "frozen" ||
		overview.PayoutFreezes[0].DisputeID != "dp_freeze_1" {
		t.Fatalf("alertes admin gel = %+v", overview.PayoutFreezes)
	}
	earn, _ = svc.CreatorEarnings(ctx, pubID, client)
	if earn.TotalEarnedCents != 0 || len(earn.Disputes) != 1 || earn.PayoutFreeze == nil ||
		earn.PayoutFreeze.Status != "frozen" || earn.PayoutFreeze.ReleasedAt != nil {
		t.Fatalf("revenus pendant gel: %+v", earn)
	}

	// Litige gagné : la cadence d'origine (daily) est restaurée et le gel levé.
	if err := worker.HandleStripeEvent(ctx, stripeTask(t, "evt_freeze_won", "charge.dispute.closed", map[string]any{
		"object": map[string]any{
			"id": "dp_freeze_1", "charge": chargeID, "amount": float64(700),
			"currency": "eur", "reason": "fraudulent", "status": "won",
			"created": float64(time.Now().Unix()),
		},
	})); err != nil {
		t.Fatalf("litige gagné: %v", err)
	}
	mu.Lock()
	gotSchedules = append([]string(nil), schedules...)
	mu.Unlock()
	if len(gotSchedules) != 2 || gotSchedules[1] != "daily" {
		t.Fatalf("appels cadence Stripe = %v, attendu [manual daily]", gotSchedules)
	}
	if err := poolTest.QueryRow(ctx, `
		SELECT status, error, "releasedAt" FROM "CreatorPayoutFreeze" WHERE "disputeId" = 'dp_freeze_1'`).
		Scan(&status, &errMsg, &releasedAt); err != nil {
		t.Fatalf("relecture gel: %v", err)
	}
	if status != "released" || errMsg != "" || releasedAt == nil {
		t.Fatalf("gel non levé: status=%q err=%q released=%v", status, errMsg, releasedAt)
	}
	earn, _ = svc.CreatorEarnings(ctx, pubID, client)
	if earn.TotalEarnedCents != 630 || earn.PayoutFreeze == nil || earn.PayoutFreeze.Status != "released" {
		t.Fatalf("revenus après levée: %+v", earn)
	}
}

// Permission Stripe insuffisante : le gel local est marqué failed avec
// l'erreur, aucun forçage, et le webhook n'échoue pas en boucle.
func TestStripe_LitigeGelVersementsPermissionRefusee(t *testing.T) {
	requirePool(t)
	ctx := context.Background()
	pubID, _ := seedStripe(t)
	const (
		accountID = "acct_freeze_refuse"
		email     = "freeze-refuse@test.dev"
		chargeID  = "ch_freeze_refuse"
	)
	if _, err := poolTest.Exec(ctx, `DELETE FROM "StripeRefund"; DELETE FROM "StripePayment"; DELETE FROM "CreatorPayoutFreeze"; DELETE FROM "StripeDispute"`); err != nil {
		t.Fatalf("clean: %v", err)
	}
	if _, err := poolTest.Exec(ctx, `UPDATE "Publisher" SET "stripeAccountId" = $2 WHERE id = $1`, pubID, accountID); err != nil {
		t.Fatalf("compte connect: %v", err)
	}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch {
		case r.Method == http.MethodGet && r.URL.Path == "/v1/accounts/"+accountID:
			_, _ = w.Write([]byte(`{"id":"` + accountID + `","settings":{"payouts":{"schedule":{"interval":"daily"}}}}`))
		case r.Method == http.MethodPost && r.URL.Path == "/v1/accounts/"+accountID:
			w.WriteHeader(http.StatusForbidden)
			_ = json.NewEncoder(w).Encode(map[string]any{
				"error": map[string]any{"message": "You do not have permission to update accounts."},
			})
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()
	worker := NewStripeWorker(poolTest, nil)
	worker.SetStripeClient(billing.NewStripeClient("sk_test_freeze", srv.URL))

	if err := worker.HandleStripeEvent(ctx, stripeTask(t, "evt_freeze_refuse_paid", "invoice.payment_succeeded", map[string]any{
		"object": map[string]any{
			"id": "in_freeze_refuse", "charge": chargeID, "customer_email": email,
			"amount_paid": float64(1000), "currency": "eur",
			"metadata": map[string]any{"creatorId": pubID, "subscriberEmail": email},
		},
	})); err != nil {
		t.Fatalf("paiement: %v", err)
	}
	if err := worker.HandleStripeEvent(ctx, stripeTask(t, "evt_freeze_refuse_dispute", "charge.dispute.created", map[string]any{
		"object": map[string]any{
			"id": "dp_freeze_refuse", "charge": chargeID, "amount": float64(1000),
			"currency": "eur", "reason": "fraudulent", "status": "needs_response",
			"created": float64(time.Now().Unix()),
		},
	})); err != nil {
		t.Fatalf("le webhook ne doit pas échouer sur permission refusée: %v", err)
	}
	var status, errMsg string
	var releasedAt *time.Time
	if err := poolTest.QueryRow(ctx, `
		SELECT status, error, "releasedAt" FROM "CreatorPayoutFreeze" WHERE "disputeId" = 'dp_freeze_refuse'`).
		Scan(&status, &errMsg, &releasedAt); err != nil {
		t.Fatalf("lecture gel refusé: %v", err)
	}
	if status != "failed" || !strings.Contains(errMsg, "403") || !strings.Contains(errMsg, "permission") || releasedAt != nil {
		t.Fatalf("gel refusé incohérent: status=%q err=%q released=%v", status, errMsg, releasedAt)
	}
}

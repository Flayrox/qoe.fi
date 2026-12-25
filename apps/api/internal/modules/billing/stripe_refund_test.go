package billing

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestStripeRefund_EnvoieChargeMontantMetadataIdempotence(t *testing.T) {
	var gotPath, gotCharge, gotAmount, gotReason, gotMetadataReason, gotIdem, gotAuth string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotPath = r.URL.Path
		gotAuth = r.Header.Get("Authorization")
		gotIdem = r.Header.Get("Idempotency-Key")
		_ = r.ParseForm()
		gotCharge = r.PostForm.Get("charge")
		gotAmount = r.PostForm.Get("amount")
		gotReason = r.PostForm.Get("reason")
		gotMetadataReason = r.PostForm.Get("metadata[reason]")
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{
			"id": "re_test_1", "amount": 400, "currency": "eur", "status": "succeeded",
		})
	}))
	defer srv.Close()
	c := NewStripeClient("sk_test_refund", srv.URL)
	ref, err := c.Refund(context.Background(), RefundParams{
		ChargeID: "ch_1", AmountCents: 400, Reason: "demande client",
		Metadata:       map[string]string{"reason": "demande client", "paymentId": "in_1"},
		IdempotencyKey: "refund-in_1-abc",
	})
	if err != nil {
		t.Fatalf("Refund: %v", err)
	}
	if ref.ID != "re_test_1" || ref.Amount != 400 || ref.Status != "succeeded" {
		t.Fatalf("remboursement décodé: %+v", ref)
	}
	if gotPath != "/v1/refunds" || gotAuth != "Bearer sk_test_refund" ||
		gotCharge != "ch_1" || gotAmount != "400" || gotMetadataReason != "demande client" ||
		gotIdem != "refund-in_1-abc" {
		t.Fatalf("requête inattendue: path=%q auth=%q charge=%q amount=%q meta=%q idem=%q",
			gotPath, gotAuth, gotCharge, gotAmount, gotMetadataReason, gotIdem)
	}
	// Le motif libre ne doit jamais partir dans l'énumération `reason` Stripe.
	if gotReason != "" {
		t.Fatalf("reason Stripe = %q, attendu vide pour un motif libre", gotReason)
	}
}

func TestStripeRefund_PaymentIntentEtValidation(t *testing.T) {
	var gotPI string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_ = r.ParseForm()
		gotPI = r.PostForm.Get("payment_intent")
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"id":"re_test_2","amount":500,"currency":"eur","status":"pending"}`))
	}))
	defer srv.Close()
	c := NewStripeClient("sk_test_refund", srv.URL)
	if _, err := c.Refund(context.Background(), RefundParams{PaymentIntentID: "pi_1", AmountCents: 500, Reason: "duplicate"}); err != nil {
		t.Fatalf("Refund: %v", err)
	}
	if gotPI != "pi_1" {
		t.Fatalf("payment_intent = %q", gotPI)
	}
	if _, err := c.Refund(context.Background(), RefundParams{AmountCents: 500}); err == nil {
		t.Fatal("Refund sans charge ni payment_intent accepté")
	}
	if _, err := NewStripeClient("", "").Refund(context.Background(), RefundParams{ChargeID: "ch_1"}); !errors.Is(err, ErrNotConfigured) {
		t.Fatalf("non configuré = %v, attendu ErrNotConfigured", err)
	}
}

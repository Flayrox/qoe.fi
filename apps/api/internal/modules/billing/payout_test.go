package billing

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestStripe_SetPayoutScheduleEtSolde(t *testing.T) {
	var gotInterval, gotStripeAccount, gotLoginPath string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch {
		case r.Method == http.MethodGet && r.URL.Path == "/v1/accounts/acct_1":
			_, _ = w.Write([]byte(`{"id":"acct_1","details_submitted":true,"charges_enabled":true,"payouts_enabled":true,
				"settings":{"payouts":{"schedule":{"interval":"weekly","delay_days":2}}}}`))
		case r.Method == http.MethodPost && r.URL.Path == "/v1/accounts/acct_1":
			_ = r.ParseForm()
			gotInterval = r.PostForm.Get("settings[payouts][schedule][interval]")
			_, _ = w.Write([]byte(`{"id":"acct_1"}`))
		case r.Method == http.MethodGet && r.URL.Path == "/v1/balance":
			gotStripeAccount = r.Header.Get("Stripe-Account")
			_, _ = w.Write([]byte(`{"available":[{"amount":200,"currency":"eur"}],"pending":[{"amount":700,"currency":"eur"}]}`))
		case r.Method == http.MethodGet && r.URL.Path == "/v1/payouts":
			if r.Header.Get("Stripe-Account") != "acct_1" {
				t.Errorf("Stripe-Account manquant sur /v1/payouts")
			}
			_, _ = w.Write([]byte(`{"data":[{"id":"po_1","amount":500,"currency":"eur","status":"pending","arrival_date":1790000000}]}`))
		case r.Method == http.MethodPost && r.URL.Path == "/v1/accounts/acct_1/login_links":
			gotLoginPath = r.URL.Path
			_, _ = w.Write([]byte(`{"url":"https://connect.stripe.test/express/login"}`))
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()
	c := NewStripeClient("sk_test_payout", srv.URL)
	acct, err := c.GetAccount(context.Background(), "acct_1")
	if err != nil {
		t.Fatalf("GetAccount: %v", err)
	}
	if acct.PayoutSchedule() != "weekly" {
		t.Fatalf("cadence = %q, attendu weekly", acct.PayoutSchedule())
	}
	if err := c.SetPayoutSchedule(context.Background(), "acct_1", "manual"); err != nil {
		t.Fatalf("SetPayoutSchedule: %v", err)
	}
	if gotInterval != "manual" {
		t.Fatalf("interval envoyé = %q", gotInterval)
	}
	if err := c.SetPayoutSchedule(context.Background(), "acct_1", "jamais"); err == nil {
		t.Fatal("cadence invalide acceptée")
	}
	bal, err := c.GetBalance(context.Background(), "acct_1")
	if err != nil {
		t.Fatalf("GetBalance: %v", err)
	}
	if gotStripeAccount != "acct_1" || len(bal.Available) != 1 || bal.Available[0].Amount != 200 ||
		len(bal.Pending) != 1 || bal.Pending[0].Amount != 700 {
		t.Fatalf("solde inattendu: %+v header=%q", bal, gotStripeAccount)
	}
	payouts, err := c.ListPayouts(context.Background(), "acct_1", 3)
	if err != nil || len(payouts) != 1 || payouts[0].ID != "po_1" || payouts[0].Amount != 500 {
		t.Fatalf("payouts inattendus: %+v err=%v", payouts, err)
	}
	link, err := c.CreateLoginLink(context.Background(), "acct_1")
	if err != nil || link != "https://connect.stripe.test/express/login" || gotLoginPath == "" {
		t.Fatalf("login link: %q err=%v path=%q", link, err, gotLoginPath)
	}
}

func TestStripe_SetPayoutSchedule_PermissionRefusee(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusForbidden)
		_ = json.NewEncoder(w).Encode(map[string]any{
			"error": map[string]any{"type": "invalid_request_error", "message": "You do not have permission to update accounts."},
		})
	}))
	defer srv.Close()
	err := NewStripeClient("sk_test_payout", srv.URL).SetPayoutSchedule(context.Background(), "acct_1", "manual")
	if err == nil {
		t.Fatal("refus de permission ignoré")
	}
	if !strings.Contains(err.Error(), "403") || !strings.Contains(err.Error(), "permission") {
		t.Fatalf("erreur = %v, attendu un refus 403 explicite", err)
	}
	if err := NewStripeClient("", "").SetPayoutSchedule(context.Background(), "acct_1", "manual"); !errors.Is(err, ErrNotConfigured) {
		t.Fatalf("non configuré = %v", err)
	}
}

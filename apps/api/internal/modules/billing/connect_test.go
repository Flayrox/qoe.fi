package billing

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestGetAccount(t *testing.T) {
	var gotPath, gotAuth string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotPath = r.URL.Path
		gotAuth = r.Header.Get("Authorization")
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"id":"acct_1","details_submitted":true,"charges_enabled":false,"payouts_enabled":false,
			"requirements":{"currently_due":["external_account","individual.id_number"],"disabled_reason":"requirements.past_due"}}`))
	}))
	defer srv.Close()

	c := NewStripeClient("sk_test_123", srv.URL)
	acct, err := c.GetAccount(context.Background(), "acct_1")
	if err != nil {
		t.Fatalf("GetAccount: %v", err)
	}
	if gotPath != "/v1/accounts/acct_1" || gotAuth != "Bearer sk_test_123" {
		t.Fatalf("requête = %s auth=%q", gotPath, gotAuth)
	}
	if !acct.DetailsSubmitted || acct.ChargesEnabled || acct.PayoutsEnabled {
		t.Fatalf("état mal décodé: %+v", acct)
	}
	if len(acct.Requirements.CurrentlyDue) != 2 || acct.Requirements.DisabledReason != "requirements.past_due" {
		t.Fatalf("exigences mal décodées: %+v", acct.Requirements)
	}

	if _, err := NewStripeClient("", "").GetAccount(context.Background(), "acct_1"); !errors.Is(err, ErrNotConfigured) {
		t.Fatalf("non configuré = %v, attendu ErrNotConfigured", err)
	}
}

func TestCreatePrice(t *testing.T) {
	var gotPath, gotAuth, gotForm string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotPath = r.URL.Path
		gotAuth = r.Header.Get("Authorization")
		_ = r.ParseForm()
		gotForm = r.PostForm.Encode()
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"id":"price_new","active":true,"currency":"eur","unit_amount":500,
			"recurring":{"interval":"month","interval_count":1}}`))
	}))
	defer srv.Close()

	c := NewStripeClient("sk_test_123", srv.URL)
	price, err := c.CreatePrice(context.Background(), "Membre Premium", 500, "month", map[string]string{
		"plan": "publication",
	})
	if err != nil {
		t.Fatalf("CreatePrice: %v", err)
	}
	if price.ID != "price_new" {
		t.Fatalf("id = %q", price.ID)
	}
	if gotPath != "/v1/prices" || gotAuth != "Bearer sk_test_123" {
		t.Fatalf("requête = %s auth=%q", gotPath, gotAuth)
	}
	for _, want := range []string{
		"currency=eur",
		"unit_amount=500",
		"recurring%5Binterval%5D=month",
		"product_data%5Bname%5D=Membre+Premium",
		"metadata%5Bplan%5D=publication",
	} {
		if !strings.Contains(gotForm, want) {
			t.Fatalf("formulaire sans %q : %s", want, gotForm)
		}
	}

	if _, err := NewStripeClient("", "").CreatePrice(context.Background(), "x", 500, "month", nil); !errors.Is(err, ErrNotConfigured) {
		t.Fatalf("non configuré = %v, attendu ErrNotConfigured", err)
	}
}

// Sans identifiant de tarif fourni, le handler crée le tarif Stripe puis le
// revérifie : la formule enregistrée est toujours payable et conforme.
func TestFillMissingTierPrice_AutoCreatePuisVerification(t *testing.T) {
	var created bool
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		if r.Method == http.MethodPost && r.URL.Path == "/v1/prices" {
			created = true
			_, _ = w.Write([]byte(`{"id":"price_auto","active":true,"currency":"eur","unit_amount":700,
				"recurring":{"interval":"month","interval_count":1}}`))
			return
		}
		if r.Method == http.MethodGet && r.URL.Path == "/v1/prices/price_auto" {
			_, _ = w.Write([]byte(`{"id":"price_auto","active":true,"currency":"eur","unit_amount":700,
				"recurring":{"interval":"month","interval_count":1}}`))
			return
		}
		w.WriteHeader(http.StatusNotFound)
	}))
	defer srv.Close()

	h := NewHandler(nil, "")
	h.stripe = NewStripeClient("sk_test_123", srv.URL)

	in := CreateTierInput{Name: "Soutien", MonthlyPriceCents: 700}
	filled, err := h.fillMissingTierPrice(context.Background(), in)
	if err != nil {
		t.Fatalf("fillMissingTierPrice: %v", err)
	}
	if !created || filled.StripePriceIDMonthly != "price_auto" {
		t.Fatalf("tarif non créé: created=%v id=%q", created, filled.StripePriceIDMonthly)
	}
	if err := h.validateTierPrices(context.Background(), filled); err != nil {
		t.Fatalf("tarif auto créé refusé à la revérification: %v", err)
	}

	// Un identifiant fourni n'est jamais remplacé par une création.
	explicit := CreateTierInput{Name: "Soutien", MonthlyPriceCents: 700, StripePriceIDMonthly: "price_manual"}
	kept, err := h.fillMissingTierPrice(context.Background(), explicit)
	if err != nil || kept.StripePriceIDMonthly != "price_manual" {
		t.Fatalf("identifiant explicite modifié: %q, %v", kept.StripePriceIDMonthly, err)
	}

	// Une formule annuelle sans tarif mensuel n'en crée pas un en douce.
	yearly := 7000
	annual := CreateTierInput{Name: "Annuel", MonthlyPriceCents: 700, YearlyPriceCents: &yearly, StripePriceIDYearly: "price_year"}
	kept, err = h.fillMissingTierPrice(context.Background(), annual)
	if err != nil || kept.StripePriceIDMonthly != "" {
		t.Fatalf("formule annuelle : tarif mensuel créé %q, %v", kept.StripePriceIDMonthly, err)
	}

	// Erreur Stripe : erreur explicite, jamais un enregistrement silencieux.
	failSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusInternalServerError)
		_, _ = w.Write([]byte(`{"error":{"message":"boom"}}`))
	}))
	defer failSrv.Close()
	h.stripe = NewStripeClient("sk_test_123", failSrv.URL)
	if _, err := h.fillMissingTierPrice(context.Background(), in); !errors.Is(err, ErrPriceCreationFailed) {
		t.Fatalf("échec Stripe = %v, attendu ErrPriceCreationFailed", err)
	}
}

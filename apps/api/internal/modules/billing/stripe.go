// Package billing — client HTTP minimal de l'API Stripe.
//
// Trois appels suffisent (session Checkout, portail abonné) et un SDK
// ajouterait une dépendance lourde pour du form-encoded : on parle
// directement à l'API REST. La clé secrète ne quitte jamais le serveur.
package billing

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/qoefi/api/internal/resilience"
)

// Price : sous-ensemble de l'objet Price Stripe utile à la vérification des
// formules (montant, devise, cadence, actif).
type Price struct {
	ID         string `json:"id"`
	Active     bool   `json:"active"`
	Currency   string `json:"currency"`
	UnitAmount *int   `json:"unit_amount"`
	Recurring  *struct {
		Interval      string `json:"interval"`
		IntervalCount int    `json:"interval_count"`
	} `json:"recurring"`
}

// StripeClient appelle l'API Stripe. Zero valeur (ou clé vide) = non
// configuré : les routes répondent 503 explicite, jamais un faux succès.
type StripeClient struct {
	secretKey  string
	baseURL    string
	httpClient *http.Client
	cbOnce     sync.Once
	cb         *resilience.CircuitBreaker
}

// NewStripeClient construit le client. baseURL vide → API publique (les
// tests injectent un httptest.Server).
func NewStripeClient(secretKey, baseURL string) *StripeClient {
	if strings.TrimSpace(baseURL) == "" {
		baseURL = "https://api.stripe.com"
	}
	return &StripeClient{
		secretKey:  strings.TrimSpace(secretKey),
		baseURL:    strings.TrimSuffix(baseURL, "/"),
		httpClient: &http.Client{Timeout: 15 * time.Second},
	}
}

func (c *StripeClient) breaker() *resilience.CircuitBreaker {
	if c.cb != nil {
		return c.cb
	}
	c.cbOnce.Do(func() {
		c.cb = resilience.NewCircuitBreaker(resilience.Options{
			Name:             "stripe",
			FailureThreshold: 5,
			Cooldown:         30 * time.Second,
			CallTimeout:      15 * time.Second,
		})
	})
	return c.cb
}

// Configured dit si une clé est présente.
func (c *StripeClient) Configured() bool {
	return c != nil && c.secretKey != ""
}

// CheckoutParams décrit une session d'abonnement.
type CheckoutParams struct {
	PriceID string
	// CustomerEmail pré-remplit le formulaire Stripe (le client est créé
	// côté Stripe : aucune donnée bancaire ne transite par qoe.fi).
	CustomerEmail string
	// SubscriberEmail est l'email du lecteur abonné, dupliqué dans les metadata
	// de la session ET de l'abonnement : les événements customer.subscription.*
	// et invoice.* perdent customer_email, et sans lui l'abonnement créateur
	// n'était jamais désactivé à l'annulation.
	SubscriberEmail string
	UserID          string
	CreatorID       string
	Plan            string
	TierID          string
	// StripeAccount : compte Connect du créateur (destination des fonds).
	StripeAccount string
	// FeePercent : commission plateforme (10 % gratuit, 5 % Pro).
	FeePercent int
	SuccessURL string
	CancelURL  string
}

// CreateCheckoutSession crée une session d'abonnement et renvoie son URL.
func (c *StripeClient) CreateCheckoutSession(ctx context.Context, p CheckoutParams) (string, error) {
	if !c.Configured() {
		return "", ErrNotConfigured
	}
	if strings.TrimSpace(p.PriceID) == "" {
		return "", fmt.Errorf("stripe: tarif manquant")
	}

	form := url.Values{}
	form.Set("mode", "subscription")
	form.Set("line_items[0][price]", p.PriceID)
	form.Set("line_items[0][quantity]", "1")
	form.Set("success_url", p.SuccessURL)
	form.Set("cancel_url", p.CancelURL)
	if p.CustomerEmail != "" {
		form.Set("customer_email", p.CustomerEmail)
	}
	if p.UserID != "" {
		form.Set("client_reference_id", p.UserID)
	}

	// Les metadata sont posées DEUX fois : sur la session (checkout.session
	// .completed) et sur l'abonnement (customer.subscription.*), sinon les
	// événements ultérieurs perdent le lien vers la publication.
	meta := map[string]string{
		"userId":          p.UserID,
		"creatorId":       p.CreatorID,
		"plan":            p.Plan,
		"tierId":          p.TierID,
		"subscriberEmail": p.SubscriberEmail,
	}
	for k, v := range meta {
		if v == "" {
			continue
		}
		form.Set("metadata["+k+"]", v)
		form.Set("subscription_data[metadata]["+k+"]", v)
	}

	if p.StripeAccount != "" {
		form.Set("subscription_data[transfer_data][destination]", p.StripeAccount)
		fee := p.FeePercent
		if fee <= 0 {
			fee = 10
		}
		if fee > 100 {
			fee = 100
		}
		form.Set("subscription_data[application_fee_percent]", strconv.Itoa(fee))
	}

	var out struct {
		ID  string `json:"id"`
		URL string `json:"url"`
	}
	if err := c.post(ctx, "/v1/checkout/sessions", form, &out); err != nil {
		return "", err
	}
	if out.URL == "" {
		return "", fmt.Errorf("stripe: session sans url")
	}
	return out.URL, nil
}

// GetPrice relit un tarif. Sert à refuser un ID saisi par le créateur qui ne
// correspond pas au montant affiché (aucune confiance dans l'entrée client).
func (c *StripeClient) GetPrice(ctx context.Context, priceID string) (Price, error) {
	if !c.Configured() {
		return Price{}, ErrNotConfigured
	}
	priceID = strings.TrimSpace(priceID)
	if priceID == "" {
		return Price{}, fmt.Errorf("stripe: tarif manquant")
	}
	var out Price
	if err := c.get(ctx, "/v1/prices/"+url.PathEscape(priceID), &out); err != nil {
		return Price{}, err
	}
	return out, nil
}

// AccountStatus : état d'onboarding d'un compte Stripe Connect (lecture
// seule, pour afficher au créateur ce qui reste à faire).
type AccountStatus struct {
	ID               string `json:"id"`
	DetailsSubmitted bool   `json:"details_submitted"`
	ChargesEnabled   bool   `json:"charges_enabled"`
	PayoutsEnabled   bool   `json:"payouts_enabled"`
	Requirements     struct {
		CurrentlyDue   []string `json:"currently_due"`
		DisabledReason string   `json:"disabled_reason"`
	} `json:"requirements"`
	Settings struct {
		Payouts struct {
			Schedule struct {
				Interval  string `json:"interval"`
				DelayDays int    `json:"delay_days"`
			} `json:"schedule"`
		} `json:"payouts"`
	} `json:"settings"`
}

// PayoutSchedule renvoie la cadence de versement lue sur le compte.
func (a AccountStatus) PayoutSchedule() string {
	interval := strings.TrimSpace(a.Settings.Payouts.Schedule.Interval)
	if interval == "" {
		return "daily"
	}
	return interval
}

// SetPayoutSchedule met à jour la cadence des versements automatiques du
// compte Connect. `manual` met les versements en pause (rien n'est versé sans
// action explicite) ; remettre la cadence d'origine les reprend.
func (c *StripeClient) SetPayoutSchedule(ctx context.Context, accountID, interval string) error {
	if !c.Configured() {
		return ErrNotConfigured
	}
	accountID = strings.TrimSpace(accountID)
	if accountID == "" {
		return fmt.Errorf("stripe: compte connect manquant")
	}
	interval = strings.TrimSpace(interval)
	switch interval {
	case "daily", "weekly", "monthly", "manual":
	default:
		return fmt.Errorf("stripe: cadence de versement invalide %q", interval)
	}
	form := url.Values{}
	form.Set("settings[payouts][schedule][interval]", interval)
	var out struct {
		ID string `json:"id"`
	}
	if err := c.post(ctx, "/v1/accounts/"+url.PathEscape(accountID), form, &out); err != nil {
		return err
	}
	return nil
}

// BalanceAmount est un montant par devise du solde Stripe.
type BalanceAmount struct {
	Amount   int    `json:"amount"`
	Currency string `json:"currency"`
}

// AccountBalance : sous-ensemble du solde d'un compte Connect.
type AccountBalance struct {
	Available []BalanceAmount `json:"available"`
	Pending   []BalanceAmount `json:"pending"`
}

// GetBalance lit le solde disponible et en attente du compte Connect.
func (c *StripeClient) GetBalance(ctx context.Context, accountID string) (AccountBalance, error) {
	if !c.Configured() {
		return AccountBalance{}, ErrNotConfigured
	}
	accountID = strings.TrimSpace(accountID)
	if accountID == "" {
		return AccountBalance{}, fmt.Errorf("stripe: compte connect manquant")
	}
	var out AccountBalance
	if err := c.doRequest(ctx, http.MethodGet, "/v1/balance", nil,
		map[string]string{"Stripe-Account": accountID}, &out); err != nil {
		return AccountBalance{}, err
	}
	return out, nil
}

// Payout : prochain versement Stripe connu pour un compte Connect.
type Payout struct {
	ID          string `json:"id"`
	Amount      int    `json:"amount"`
	Currency    string `json:"currency"`
	Status      string `json:"status"`
	ArrivalDate int64  `json:"arrival_date"`
}

// ListPayouts lit les derniers versements du compte Connect (les plus
// prochains d'abord côté appelant).
func (c *StripeClient) ListPayouts(ctx context.Context, accountID string, limit int) ([]Payout, error) {
	if !c.Configured() {
		return nil, ErrNotConfigured
	}
	accountID = strings.TrimSpace(accountID)
	if accountID == "" {
		return nil, fmt.Errorf("stripe: compte connect manquant")
	}
	if limit <= 0 || limit > 20 {
		limit = 5
	}
	var out struct {
		Data []Payout `json:"data"`
	}
	path := "/v1/payouts?limit=" + strconv.Itoa(limit)
	if err := c.doRequest(ctx, http.MethodGet, path, nil,
		map[string]string{"Stripe-Account": accountID}, &out); err != nil {
		return nil, err
	}
	if out.Data == nil {
		out.Data = []Payout{}
	}
	return out.Data, nil
}

// CreateLoginLink ouvre le tableau de bord Express du créateur. Best-effort :
// la clé restreinte peut refuser cette écriture, le créateur garde alors le
// lien d'onboarding habituel.
func (c *StripeClient) CreateLoginLink(ctx context.Context, accountID string) (string, error) {
	if !c.Configured() {
		return "", ErrNotConfigured
	}
	accountID = strings.TrimSpace(accountID)
	if accountID == "" {
		return "", fmt.Errorf("stripe: compte connect manquant")
	}
	var out struct {
		URL string `json:"url"`
	}
	if err := c.post(ctx, "/v1/accounts/"+url.PathEscape(accountID)+"/login_links", url.Values{}, &out); err != nil {
		return "", err
	}
	return out.URL, nil
}

// GetAccount relit l'état du compte Connect du créateur.
func (c *StripeClient) GetAccount(ctx context.Context, accountID string) (AccountStatus, error) {
	if !c.Configured() {
		return AccountStatus{}, ErrNotConfigured
	}
	accountID = strings.TrimSpace(accountID)
	if accountID == "" {
		return AccountStatus{}, fmt.Errorf("stripe: compte connect manquant")
	}
	var out AccountStatus
	if err := c.get(ctx, "/v1/accounts/"+url.PathEscape(accountID), &out); err != nil {
		return AccountStatus{}, err
	}
	if out.Requirements.CurrentlyDue == nil {
		out.Requirements.CurrentlyDue = []string{}
	}
	return out, nil
}

// CreatePrice crée sur le compte plateforme le tarif récurrent EUR d'une
// formule. Le produit est créé à la volée (product_data) : aucun tarif n'est
// saisi à la main par le créateur.
func (c *StripeClient) CreatePrice(ctx context.Context, name string, cents int, interval string, metadata map[string]string) (Price, error) {
	if !c.Configured() {
		return Price{}, ErrNotConfigured
	}
	name = strings.TrimSpace(name)
	if name == "" || cents <= 0 {
		return Price{}, fmt.Errorf("stripe: tarif invalide")
	}
	if interval != "year" {
		interval = "month"
	}
	form := url.Values{}
	form.Set("currency", "eur")
	form.Set("unit_amount", strconv.Itoa(cents))
	form.Set("recurring[interval]", interval)
	form.Set("product_data[name]", name)
	for k, v := range metadata {
		if strings.TrimSpace(v) != "" {
			form.Set("metadata["+k+"]", v)
		}
	}
	var out Price
	if err := c.post(ctx, "/v1/prices", form, &out); err != nil {
		return Price{}, err
	}
	if strings.TrimSpace(out.ID) == "" {
		return Price{}, fmt.Errorf("stripe: tarif créé sans id")
	}
	return out, nil
}

// Charge : sous-ensemble de l'objet Charge Stripe utile au rapprochement d'un
// litige (client et metadata posés au Checkout).
type Charge struct {
	ID       string            `json:"id"`
	Customer string            `json:"customer"`
	Metadata map[string]string `json:"metadata"`
}

// GetCharge relit une charge Stripe (résolution du compte lors d'un litige
// quand l'événement dispute ne porte ni metadata ni client).
func (c *StripeClient) GetCharge(ctx context.Context, chargeID string) (Charge, error) {
	if !c.Configured() {
		return Charge{}, ErrNotConfigured
	}
	chargeID = strings.TrimSpace(chargeID)
	if chargeID == "" {
		return Charge{}, fmt.Errorf("stripe: charge manquante")
	}
	var out Charge
	if err := c.get(ctx, "/v1/charges/"+url.PathEscape(chargeID), &out); err != nil {
		return Charge{}, err
	}
	return out, nil
}

// CreatePortalSession ouvre le portail de facturation d'un client existant.
func (c *StripeClient) CreatePortalSession(ctx context.Context, customerID, returnURL string) (string, error) {
	if !c.Configured() {
		return "", ErrNotConfigured
	}
	if strings.TrimSpace(customerID) == "" {
		return "", fmt.Errorf("stripe: client inconnu")
	}
	form := url.Values{}
	form.Set("customer", customerID)
	form.Set("return_url", returnURL)

	var out struct {
		URL string `json:"url"`
	}
	if err := c.post(ctx, "/v1/billing_portal/sessions", form, &out); err != nil {
		return "", err
	}
	if out.URL == "" {
		return "", fmt.Errorf("stripe: portail sans url")
	}
	return out.URL, nil
}

// CreateConnectAccount provisionne un compte Express Stripe Connect pour une
// publication (la destination des paiements d'abonnement).
func (c *StripeClient) CreateConnectAccount(ctx context.Context, email, publisherID string) (string, error) {
	if !c.Configured() {
		return "", ErrNotConfigured
	}
	publisherID = strings.TrimSpace(publisherID)
	if publisherID == "" {
		return "", fmt.Errorf("stripe: publication manquante")
	}
	form := url.Values{}
	form.Set("type", "express")
	form.Set("country", "FR")
	if email = strings.TrimSpace(email); email != "" {
		form.Set("email", email)
	}
	form.Set("capabilities[card_payments][requested]", "true")
	form.Set("capabilities[transfers][requested]", "true")
	form.Set("metadata[publisherId]", publisherID)

	var out struct {
		ID string `json:"id"`
	}
	if err := c.post(ctx, "/v1/accounts", form, &out); err != nil {
		return "", err
	}
	if out.ID == "" {
		return "", fmt.Errorf("stripe: compte connect sans id")
	}
	return out.ID, nil
}

// CreateAccountLink génère le lien Stripe Connect hébergé permettant au
// créateur de finaliser son onboarding bancaire et KYC.
func (c *StripeClient) CreateAccountLink(ctx context.Context, accountID, refreshURL, returnURL string) (string, error) {
	if !c.Configured() {
		return "", ErrNotConfigured
	}
	accountID = strings.TrimSpace(accountID)
	refreshURL = strings.TrimSpace(refreshURL)
	returnURL = strings.TrimSpace(returnURL)
	if accountID == "" {
		return "", fmt.Errorf("stripe: compte connect manquant")
	}
	if refreshURL == "" || returnURL == "" {
		return "", fmt.Errorf("stripe: urls de retour manquantes")
	}
	form := url.Values{}
	form.Set("account", accountID)
	form.Set("type", "account_onboarding")
	form.Set("refresh_url", refreshURL)
	form.Set("return_url", returnURL)

	var out struct {
		URL string `json:"url"`
	}
	if err := c.post(ctx, "/v1/account_links", form, &out); err != nil {
		return "", err
	}
	if out.URL == "" {
		return "", fmt.Errorf("stripe: lien d'onboarding sans url")
	}
	return out.URL, nil
}

// RefundParams décrit un remboursement Stripe (total ou partiel).
type RefundParams struct {
	ChargeID        string
	PaymentIntentID string
	AmountCents     int
	Reason          string
	Metadata        map[string]string
	IdempotencyKey  string
}

// StripeRefund est le sous-ensemble de l'objet Refund Stripe utile ici.
type StripeRefund struct {
	ID       string `json:"id"`
	Amount   int    `json:"amount"`
	Currency string `json:"currency"`
	Status   string `json:"status"`
}

// Refund crée un remboursement Stripe sur une charge ou un PaymentIntent.
// Le motif libre de la console va dans les metadata ; le champ `reason` de
// Stripe n'accepte qu'une liste fermée et n'est envoyé que s'il y correspond.
func (c *StripeClient) Refund(ctx context.Context, p RefundParams) (StripeRefund, error) {
	if !c.Configured() {
		return StripeRefund{}, ErrNotConfigured
	}
	chargeID := strings.TrimSpace(p.ChargeID)
	paymentIntentID := strings.TrimSpace(p.PaymentIntentID)
	if chargeID == "" && paymentIntentID == "" {
		return StripeRefund{}, fmt.Errorf("stripe: charge ou payment_intent manquant")
	}
	form := url.Values{}
	if chargeID != "" {
		form.Set("charge", chargeID)
	} else {
		form.Set("payment_intent", paymentIntentID)
	}
	if p.AmountCents > 0 {
		form.Set("amount", strconv.Itoa(p.AmountCents))
	}
	switch p.Reason {
	case "duplicate", "fraudulent", "requested_by_customer":
		form.Set("reason", p.Reason)
	}
	for k, v := range p.Metadata {
		if strings.TrimSpace(v) != "" {
			form.Set("metadata["+k+"]", v)
		}
	}
	headers := map[string]string{}
	if strings.TrimSpace(p.IdempotencyKey) != "" {
		headers["Idempotency-Key"] = strings.TrimSpace(p.IdempotencyKey)
	}
	var out StripeRefund
	if err := c.postWithHeaders(ctx, "/v1/refunds", form, headers, &out); err != nil {
		return StripeRefund{}, err
	}
	if strings.TrimSpace(out.ID) == "" {
		return StripeRefund{}, fmt.Errorf("stripe: remboursement sans id")
	}
	return out, nil
}

func (c *StripeClient) get(ctx context.Context, path string, out any) error {
	return c.doRequest(ctx, http.MethodGet, path, nil, nil, out)
}

func (c *StripeClient) post(ctx context.Context, path string, form url.Values, out any) error {
	return c.doRequest(ctx, http.MethodPost, path, form, nil, out)
}

func (c *StripeClient) postWithHeaders(ctx context.Context, path string, form url.Values, headers map[string]string, out any) error {
	return c.doRequest(ctx, http.MethodPost, path, form, headers, out)
}

func (c *StripeClient) doRequest(ctx context.Context, method, path string, form url.Values, headers map[string]string, out any) error {
	var encoded string
	if form != nil {
		encoded = form.Encode()
	}
	var clientErr error
	execErr := c.breaker().Execute(ctx, func(callCtx context.Context) error {
		var bodyReader io.Reader
		if form != nil {
			bodyReader = strings.NewReader(encoded)
		}
		req, err := http.NewRequestWithContext(callCtx, method, c.baseURL+path, bodyReader)
		if err != nil {
			clientErr = err
			return nil
		}
		req.Header.Set("Authorization", "Bearer "+c.secretKey)
		for k, v := range headers {
			req.Header.Set(k, v)
		}
		if form != nil {
			req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
		}
		resp, err := c.httpClient.Do(req)
		if err != nil {
			return fmt.Errorf("stripe: %w", err)
		}
		defer resp.Body.Close()

		body, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
		if resp.StatusCode == http.StatusTooManyRequests || resp.StatusCode >= 500 {
			return fmt.Errorf("stripe %d: %s", resp.StatusCode, strings.TrimSpace(string(body)))
		}
		if resp.StatusCode < 200 || resp.StatusCode >= 300 {
			clientErr = fmt.Errorf("stripe %d: %s", resp.StatusCode, strings.TrimSpace(string(body)))
			return nil
		}
		if err := json.Unmarshal(body, out); err != nil {
			return fmt.Errorf("stripe: réponse illisible: %w", err)
		}
		return nil
	})
	if execErr != nil {
		return execErr
	}
	return clientErr
}

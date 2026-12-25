package admin

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/qoefi/api/internal/adminauthz"
	"github.com/qoefi/api/internal/modules/billing"
)

// errRefundProvider : Stripe a refusé ou n'a pas répondu au remboursement.
var errRefundProvider = errors.New("remboursement Stripe indisponible")

// PaymentTier est une formule d'abonnement telle que la console la montre :
// montant affiché et tarif Stripe relié (ou vide = non payable).
type PaymentTier struct {
	ID                   string `json:"id"`
	Name                 string `json:"name"`
	PublisherID          string `json:"publisherId"`
	PublisherName        string `json:"publisherName"`
	MonthlyPriceCents    int    `json:"monthlyPriceCents"`
	YearlyPriceCents     *int   `json:"yearlyPriceCents"`
	StripePriceIDMonthly string `json:"stripePriceIdMonthly"`
	StripePriceIDYearly  string `json:"stripePriceIdYearly"`
}

// PaidSubscription est un abonnement lecteur rattaché à Stripe (état + ids).
type PaidSubscription struct {
	ID                   string `json:"id"`
	Email                string `json:"email"`
	PublisherID          string `json:"publisherId"`
	PublisherName        string `json:"publisherName"`
	Status               string `json:"status"`
	IsActive             bool   `json:"isActive"`
	IsPremium            bool   `json:"isPremium"`
	LtvCents             int    `json:"ltvCents"`
	StripeCustomerID     string `json:"stripeCustomerId"`
	StripeSubscriptionID string `json:"stripeSubscriptionId"`
	TierID               string `json:"tierId"`
}

// StripeGrant est un droit octroyé par Stripe (Plus ou Pro), consultable pour
// vérifier qu'un webhook a bien posé ou coupé le droit.
type StripeGrant struct {
	ID          string  `json:"id"`
	SubjectType string  `json:"subjectType"`
	SubjectID   string  `json:"subjectId"`
	Plan        string  `json:"plan"`
	StartsAt    string  `json:"startsAt"`
	EndsAt      *string `json:"endsAt"`
	Note        string  `json:"note"`
	Effective   bool    `json:"effective"`
}

// PaymentsOverview est l'état Stripe lisible depuis la console : configuration
// (jamais la clé), formules, abonnements payants et droits Stripe.
type PaymentsOverview struct {
	StripeConfigured    bool                    `json:"stripeConfigured"`
	PlusPriceConfigured bool                    `json:"plusPriceConfigured"`
	Tiers               []PaymentTier           `json:"tiers"`
	Subscriptions       []PaidSubscription      `json:"subscriptions"`
	Grants              []StripeGrant           `json:"grants"`
	Payments            []billing.PaymentRecord `json:"payments"`
	Refunds             []billing.RefundRecord  `json:"refunds"`
}

// SetBillingStatus déclare si les variables Stripe sont présentes (booléens
// seulement : aucun secret n'entre dans le service admin).
func (s *Service) SetBillingStatus(stripeConfigured, plusPriceConfigured bool) {
	s.stripeConfigured = stripeConfigured
	s.plusPriceConfigured = plusPriceConfigured
}

// PaymentsOverview lit l'état des paiements pour la console (staff uniquement).
func (s *Service) PaymentsOverview(ctx context.Context, userID string) (PaymentsOverview, error) {
	if err := s.checkSuperadmin(ctx, userID); err != nil {
		return PaymentsOverview{}, err
	}
	out := PaymentsOverview{
		StripeConfigured:    s.stripeConfigured,
		PlusPriceConfigured: s.plusPriceConfigured,
		Tiers:               []PaymentTier{},
		Subscriptions:       []PaidSubscription{},
		Grants:              []StripeGrant{},
		Payments:            []billing.PaymentRecord{},
		Refunds:             []billing.RefundRecord{},
	}
	if s.pool == nil {
		return out, nil
	}

	rows, err := s.pool.Query(ctx, `
		SELECT t."id", t."name", t."monthlyPriceCents", t."yearlyPriceCents",
		       COALESCE(t."stripePriceIdMonthly", ''), COALESCE(t."stripePriceIdYearly", ''),
		       t."publisherId", COALESCE(p."name", '')
		FROM "Tier" t
		LEFT JOIN "Publisher" p ON p."id" = t."publisherId"
		ORDER BY t."createdAt" DESC
		LIMIT 100`)
	if err != nil {
		return PaymentsOverview{}, err
	}
	for rows.Next() {
		var t PaymentTier
		var yearly *int
		if err := rows.Scan(&t.ID, &t.Name, &t.MonthlyPriceCents, &yearly,
			&t.StripePriceIDMonthly, &t.StripePriceIDYearly, &t.PublisherID, &t.PublisherName); err != nil {
			rows.Close()
			return PaymentsOverview{}, err
		}
		t.YearlyPriceCents = yearly
		out.Tiers = append(out.Tiers, t)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return PaymentsOverview{}, err
	}

	rows, err = s.pool.Query(ctx, `
		SELECT s."id", s."email", s."publisherId", COALESCE(p."name", ''),
		       s."status"::text, s."isActive", s."isPremium", s."ltvCents",
		       COALESCE(s."stripeCustomerId", ''), COALESCE(s."stripeSubscriptionId", ''),
		       COALESCE(s."tierId", '')
		FROM "Subscriber" s
		LEFT JOIN "Publisher" p ON p."id" = s."publisherId"
		WHERE s."stripeSubscriptionId" IS NOT NULL OR s."stripeCustomerId" IS NOT NULL
		ORDER BY s."updatedAt" DESC
		LIMIT 100`)
	if err != nil {
		return PaymentsOverview{}, err
	}
	for rows.Next() {
		var sub PaidSubscription
		if err := rows.Scan(&sub.ID, &sub.Email, &sub.PublisherID, &sub.PublisherName,
			&sub.Status, &sub.IsActive, &sub.IsPremium, &sub.LtvCents,
			&sub.StripeCustomerID, &sub.StripeSubscriptionID, &sub.TierID); err != nil {
			rows.Close()
			return PaymentsOverview{}, err
		}
		out.Subscriptions = append(out.Subscriptions, sub)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return PaymentsOverview{}, err
	}

	now := time.Now().UTC()
	rows, err = s.pool.Query(ctx, `
		SELECT "id", "subjectType", "subjectId", "plan", "startsAt", "endsAt", "note"
		FROM "SubscriptionGrant"
		WHERE "grantedBy" = 'stripe'
		ORDER BY "createdAt" DESC
		LIMIT 100`)
	if err != nil {
		return PaymentsOverview{}, err
	}
	for rows.Next() {
		var g StripeGrant
		var startsAt time.Time
		var endsAt *time.Time
		if err := rows.Scan(&g.ID, &g.SubjectType, &g.SubjectID, &g.Plan, &startsAt, &endsAt, &g.Note); err != nil {
			rows.Close()
			return PaymentsOverview{}, err
		}
		g.StartsAt = startsAt.UTC().Format(time.RFC3339)
		if endsAt != nil {
			s := endsAt.UTC().Format(time.RFC3339)
			g.EndsAt = &s
		}
		g.Effective = !startsAt.After(now.Add(time.Second)) && (endsAt == nil || endsAt.After(now))
		out.Grants = append(out.Grants, g)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return PaymentsOverview{}, err
	}
	if s.ledger != nil {
		payments, err := s.ledger.ListPayments(ctx, 100)
		if err != nil {
			return PaymentsOverview{}, err
		}
		out.Payments = payments
		refunds, err := s.ledger.ListRefunds(ctx, 100)
		if err != nil {
			return PaymentsOverview{}, err
		}
		out.Refunds = refunds
	}
	return out, nil
}

// RefundPayment rembourse un paiement Stripe (total ou partiel) avec un motif
// obligatoire : appel Stripe, puis même comptabilité que le webhook
// `charge.refunded` (LTV, portefeuille créateur, abonnement) et audit.
func (s *Service) RefundPayment(ctx context.Context, staffID, paymentID string, amountCents int, reason string) (billing.RefundResult, error) {
	if err := s.checkSuperadmin(ctx, staffID); err != nil {
		return billing.RefundResult{}, err
	}
	reason = strings.TrimSpace(reason)
	if reason == "" {
		return billing.RefundResult{}, fmt.Errorf("%w: motif de remboursement requis", errInvalidAction)
	}
	if amountCents <= 0 {
		return billing.RefundResult{}, fmt.Errorf("%w: montant de remboursement invalide", errInvalidAction)
	}
	if s.ledger == nil {
		return billing.RefundResult{}, errors.New("base indisponible")
	}
	payment, err := s.ledger.GetPayment(ctx, strings.TrimSpace(paymentID))
	if err != nil {
		return billing.RefundResult{}, err
	}
	if amountCents > payment.RefundableCents {
		return billing.RefundResult{}, billing.ErrRefundExceeds
	}
	if strings.TrimSpace(payment.ChargeID) == "" && strings.TrimSpace(payment.PaymentIntentID) == "" {
		return billing.RefundResult{}, fmt.Errorf("%w: paiement sans identifiant Stripe remboursable", errInvalidAction)
	}
	if s.stripe == nil || !s.stripe.Configured() {
		return billing.RefundResult{}, billing.ErrNotConfigured
	}
	var key bytes16
	_, _ = rand.Read(key[:])
	stripeRefund, err := s.stripe.Refund(ctx, billing.RefundParams{
		ChargeID:        payment.ChargeID,
		PaymentIntentID: payment.PaymentIntentID,
		AmountCents:     amountCents,
		Reason:          reason,
		Metadata: map[string]string{
			"paymentId": payment.ID,
			"adminId":   staffID,
			"reason":    reason,
		},
		IdempotencyKey: "refund-" + payment.ID + "-" + hex.EncodeToString(key[:]),
	})
	if err != nil {
		return billing.RefundResult{}, fmt.Errorf("%w: %v", errRefundProvider, err)
	}
	before := map[string]any{
		"status": payment.Status, "refundedCents": payment.RefundedCents,
		"disputedCents": payment.DisputedCents, "reversedCents": payment.ReversedCents,
	}
	res, err := s.ledger.ApplyRefund(ctx, billing.RefundInput{
		PaymentID: payment.ID, RefundID: stripeRefund.ID, AmountCents: amountCents,
		Reason: reason, Source: "admin", ActorID: staffID,
	})
	if err != nil {
		return billing.RefundResult{}, err
	}
	s.logSubscriptionAudit(ctx, staffID, "payment.refund", "stripe_payment", payment.ID,
		string(adminauthz.SubscriptionsWrite), reason, before,
		map[string]any{
			"refundId": res.Refund.ID, "amountCents": res.Refund.AmountCents,
			"feeCents": res.Refund.FeeCents, "netCents": res.Refund.NetCents,
			"status": res.Payment.Status, "refundedCents": res.Payment.RefundedCents,
			"disputedCents": res.Payment.DisputedCents, "reversedCents": res.Payment.ReversedCents,
		})
	return res, nil
}

type bytes16 [16]byte

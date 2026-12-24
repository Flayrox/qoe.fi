package admin

import (
	"context"
	"time"
)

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
	StripeConfigured    bool               `json:"stripeConfigured"`
	PlusPriceConfigured bool               `json:"plusPriceConfigured"`
	Tiers               []PaymentTier      `json:"tiers"`
	Subscriptions       []PaidSubscription `json:"subscriptions"`
	Grants              []StripeGrant      `json:"grants"`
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
	return out, nil
}

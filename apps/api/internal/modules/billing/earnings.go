package billing

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

// CreatorRefund est un remboursement passé sur un paiement du créateur.
type CreatorRefund struct {
	ID          string `json:"id"`
	PaymentID   string `json:"paymentId"`
	AmountCents int    `json:"amountCents"`
	NetCents    int    `json:"netCents"`
	Reason      string `json:"reason"`
	Source      string `json:"source"`
	CreatedAt   string `json:"createdAt"`
}

// CreatorDispute est un litige Stripe passé sur un paiement du créateur.
type CreatorDispute struct {
	ID            string  `json:"id"`
	ChargeID      string  `json:"chargeId"`
	AmountCents   int     `json:"amountCents"`
	Currency      string  `json:"currency"`
	Reason        string  `json:"reason"`
	Status        string  `json:"status"`
	OpenedAt      string  `json:"openedAt"`
	EvidenceDueBy *string `json:"evidenceDueBy"`
}

// CreatorPayoutFreezeInfo : dernier gel des versements du créateur.
type CreatorPayoutFreezeInfo struct {
	ID         string  `json:"id"`
	DisputeID  string  `json:"disputeId"`
	Status     string  `json:"status"`
	Reason     string  `json:"reason"`
	Error      string  `json:"error"`
	FrozenAt   string  `json:"frozenAt"`
	ReleasedAt *string `json:"releasedAt"`
}

// CreatorPayoutInfo : prochain versement Stripe du compte Connect.
type CreatorPayoutInfo struct {
	ID          string `json:"id"`
	AmountCents int    `json:"amountCents"`
	Currency    string `json:"currency"`
	Status      string `json:"status"`
	ArrivalDate string `json:"arrivalDate"`
}

// CreatorEarnings est l'écran revenus du studio : gains nets, soldes Stripe,
// prochains versements, remboursements, litiges et gel éventuel.
type CreatorEarnings struct {
	PublisherID         string                   `json:"publisherId"`
	Currency            string                   `json:"currency"`
	TotalEarnedCents    int                      `json:"totalEarnedCents"`
	WalletBalanceCents  int                      `json:"walletBalanceCents"`
	PendingBalanceCents int                      `json:"pendingBalanceCents"`
	AvailableCents      int                      `json:"availableCents"`
	PayoutSchedule      string                   `json:"payoutSchedule"`
	NextPayouts         []CreatorPayoutInfo      `json:"nextPayouts"`
	Refunds             []CreatorRefund          `json:"refunds"`
	Disputes            []CreatorDispute         `json:"disputes"`
	PayoutFreeze        *CreatorPayoutFreezeInfo `json:"payoutFreeze"`
	Connected           bool                     `json:"connected"`
	StripeConfigured    bool                     `json:"stripeConfigured"`
	StripeDashboardUrl  string                   `json:"stripeDashboardUrl"`
	StripeBalanceError  string                   `json:"stripeBalanceError"`
}

// CreatorEarnings assemble les revenus d'une publication : source de vérité
// locale (paiements/remboursements/litiges/gel) et, si disponible, solde,
// versements et lien du tableau de bord Stripe via le compte Connect.
func (s *Service) CreatorEarnings(ctx context.Context, publisherID string, stripe *StripeClient) (CreatorEarnings, error) {
	out := CreatorEarnings{
		PublisherID:      publisherID,
		Currency:         "eur",
		NextPayouts:      []CreatorPayoutInfo{},
		Refunds:          []CreatorRefund{},
		Disputes:         []CreatorDispute{},
		StripeConfigured: stripe != nil && stripe.Configured(),
	}
	if s == nil || s.pool == nil || strings.TrimSpace(publisherID) == "" {
		return out, nil
	}

	var accountID string
	var wallet int
	err := s.pool.QueryRow(ctx, `
		SELECT COALESCE(p."stripeAccountId", ''),
		       COALESCE(
		         (SELECT u."walletBalanceCents" FROM "User" u
		           WHERE u."publisherId" = p.id ORDER BY u."createdAt" ASC LIMIT 1),
		         (SELECT u."walletBalanceCents" FROM "MediaMember" mm
		           JOIN "Media" md ON md.id = mm."mediaId"
		           JOIN "User" u ON u.id = mm."userId"
		           WHERE md."publisherId" = p.id AND mm.role = 'owner' AND mm.status = 'active'
		           LIMIT 1),
		         0)
		  FROM "Publisher" p WHERE p.id = $1`, publisherID).Scan(&accountID, &wallet)
	if errors.Is(err, pgx.ErrNoRows) {
		return out, nil
	}
	if err != nil {
		return out, err
	}
	out.Connected = strings.TrimSpace(accountID) != ""
	out.WalletBalanceCents = wallet

	// Total gagné net : part créateur moins les commissions des montants déjà
	// remboursés ou retenus en litige.
	var earned int64
	if err := s.pool.QueryRow(ctx, `
		SELECT COALESCE(SUM(GREATEST(0,
		         "netCents" - ("reversedCents" - ("reversedCents" * "feePercent" / 100))
		       )), 0)::bigint
		  FROM "StripePayment" WHERE "publisherId" = $1`, publisherID).Scan(&earned); err != nil {
		return out, err
	}
	out.TotalEarnedCents = int(earned)

	rows, err := s.pool.Query(ctx, `
		SELECT r."id", r."paymentId", r."amountCents", r."netCents",
		       r.reason, r.source, r."createdAt"
		  FROM "StripeRefund" r
		  JOIN "StripePayment" p ON p.id = r."paymentId"
		 WHERE p."publisherId" = $1
		 ORDER BY r."createdAt" DESC LIMIT 20`, publisherID)
	if err != nil {
		return out, err
	}
	for rows.Next() {
		var r CreatorRefund
		var createdAt time.Time
		if err := rows.Scan(&r.ID, &r.PaymentID, &r.AmountCents, &r.NetCents,
			&r.Reason, &r.Source, &createdAt); err != nil {
			rows.Close()
			return out, err
		}
		r.CreatedAt = createdAt.UTC().Format(time.RFC3339)
		out.Refunds = append(out.Refunds, r)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return out, err
	}

	rows, err = s.pool.Query(ctx, `
		SELECT d."id", d."chargeId", d."amountCents", d.currency, d.reason,
		       d.status, d."openedAt", d."evidenceDueBy"
		  FROM "StripeDispute" d
		 WHERE EXISTS (
		         SELECT 1 FROM "StripePayment" p
		          WHERE p."publisherId" = $1 AND p."chargeId" <> ''
		            AND p."chargeId" = d."chargeId"
		       )
		 ORDER BY (d.status NOT IN ('won', 'warning_closed', 'charge_refunded')) DESC,
		          d."openedAt" DESC LIMIT 20`, publisherID)
	if err != nil {
		return out, err
	}
	for rows.Next() {
		var d CreatorDispute
		var openedAt time.Time
		var due *time.Time
		if err := rows.Scan(&d.ID, &d.ChargeID, &d.AmountCents, &d.Currency,
			&d.Reason, &d.Status, &openedAt, &due); err != nil {
			rows.Close()
			return out, err
		}
		d.OpenedAt = openedAt.UTC().Format(time.RFC3339)
		if due != nil {
			v := due.UTC().Format(time.RFC3339)
			d.EvidenceDueBy = &v
		}
		out.Disputes = append(out.Disputes, d)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return out, err
	}

	var freeze CreatorPayoutFreezeInfo
	var frozenAt time.Time
	var releasedAt *time.Time
	err = s.pool.QueryRow(ctx, `
		SELECT "id", "disputeId", status, reason, error, "frozenAt", "releasedAt"
		  FROM "CreatorPayoutFreeze"
		 WHERE "publisherId" = $1
		 ORDER BY ("releasedAt" IS NULL) DESC, "frozenAt" DESC LIMIT 1`, publisherID).
		Scan(&freeze.ID, &freeze.DisputeID, &freeze.Status, &freeze.Reason,
			&freeze.Error, &frozenAt, &releasedAt)
	if err == nil {
		freeze.FrozenAt = frozenAt.UTC().Format(time.RFC3339)
		if releasedAt != nil {
			v := releasedAt.UTC().Format(time.RFC3339)
			freeze.ReleasedAt = &v
		}
		out.PayoutFreeze = &freeze
	} else if !errors.Is(err, pgx.ErrNoRows) {
		return out, err
	}

	if out.Connected && stripe != nil && stripe.Configured() {
		if acct, getErr := stripe.GetAccount(ctx, accountID); getErr == nil {
			out.PayoutSchedule = acct.PayoutSchedule()
		} else {
			out.StripeBalanceError = "Solde Stripe momentanément indisponible."
		}
		if budget, balErr := stripe.GetBalance(ctx, accountID); balErr == nil {
			out.PendingBalanceCents = balanceAmount(budget.Pending)
			out.AvailableCents = balanceAmount(budget.Available)
		} else if out.StripeBalanceError == "" {
			out.StripeBalanceError = "Solde Stripe momentanément indisponible."
		}
		if payouts, listErr := stripe.ListPayouts(ctx, accountID, 5); listErr == nil {
			for _, p := range payouts {
				arrival := ""
				if p.ArrivalDate > 0 {
					arrival = time.Unix(p.ArrivalDate, 0).UTC().Format(time.RFC3339)
				}
				out.NextPayouts = append(out.NextPayouts, CreatorPayoutInfo{
					ID: p.ID, AmountCents: p.Amount, Currency: p.Currency,
					Status: p.Status, ArrivalDate: arrival,
				})
			}
		}
		if link, linkErr := stripe.CreateLoginLink(ctx, accountID); linkErr == nil && strings.TrimSpace(link) != "" {
			out.StripeDashboardUrl = link
		}
	}
	return out, nil
}

func balanceAmount(amounts []BalanceAmount) int {
	for _, a := range amounts {
		if strings.EqualFold(a.Currency, "eur") {
			return a.Amount
		}
	}
	if len(amounts) > 0 {
		return amounts[0].Amount
	}
	return 0
}

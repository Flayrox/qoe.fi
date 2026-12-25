package billing

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Erreurs sentinelles du grand livre des paiements.
var (
	ErrPaymentNotFound = errors.New("paiement introuvable")
	ErrInvalidRefund   = errors.New("remboursement invalide")
	ErrRefundExceeds   = errors.New("montant supérieur au restant remboursable")
)

// CommissionPercent est le barème unique (10 % gratuit, 5 % Pro).
func CommissionPercent(isPro bool) int {
	if isPro {
		return 5
	}
	return 10
}

// PaymentRecord est un paiement Stripe comptabilisé.
type PaymentRecord struct {
	ID              string `json:"id"`
	InvoiceID       string `json:"invoiceId"`
	ChargeID        string `json:"chargeId"`
	PaymentIntentID string `json:"paymentIntentId"`
	SubscriptionID  string `json:"subscriptionId"`
	CustomerID      string `json:"customerId"`
	Email           string `json:"email"`
	PublisherID     string `json:"publisherId"`
	OwnerID         string `json:"ownerId"`
	ReaderUserID    string `json:"readerUserId"`
	TierID          string `json:"tierId"`
	AmountCents     int    `json:"amountCents"`
	Currency        string `json:"currency"`
	FeePercent      int    `json:"feePercent"`
	FeeCents        int    `json:"feeCents"`
	NetCents        int    `json:"netCents"`
	RefundedCents   int    `json:"refundedCents"`
	DisputedCents   int    `json:"disputedCents"`
	ReversedCents   int    `json:"reversedCents"`
	RefundableCents int    `json:"refundableCents"`
	Status          string `json:"status"`
	PaidAt          string `json:"paidAt"`
}

// RefundRecord est un remboursement journalisé (admin ou webhook Stripe).
type RefundRecord struct {
	ID          string `json:"id"`
	PaymentID   string `json:"paymentId"`
	AmountCents int    `json:"amountCents"`
	FeeCents    int    `json:"feeCents"`
	NetCents    int    `json:"netCents"`
	Reason      string `json:"reason"`
	Source      string `json:"source"`
	CreatedBy   string `json:"createdBy"`
	CreatedAt   string `json:"createdAt"`
}

// PaymentInput décrit une facture Stripe payée.
type PaymentInput struct {
	ID              string
	InvoiceID       string
	ChargeID        string
	PaymentIntentID string
	SubscriptionID  string
	CustomerID      string
	Email           string
	PublisherID     string
	OwnerID         string
	ReaderUserID    string
	TierID          string
	AmountCents     int
	Currency        string
	FeePercent      int
	PaidAt          time.Time
}

// RefundInput décrit un remboursement à appliquer.
type RefundInput struct {
	PaymentID       string
	ChargeID        string
	PaymentIntentID string
	RefundID        string
	AmountCents     int
	Reason          string
	Source          string
	ActorID         string
}

// ChargeRefundInput décrit un `charge.refunded` sans détail des remboursements.
type ChargeRefundInput struct {
	ChargeID           string
	PaymentIntentID    string
	TotalRefundedCents int
	Reason             string
}

// DisputeInput décrit l'effet financier d'un litige Stripe.
type DisputeInput struct {
	DisputeID       string
	ChargeID        string
	PaymentIntentID string
	AmountCents     int
	Status          string
}

// RefundResult rend le paiement et le remboursement après application.
type RefundResult struct {
	Payment PaymentRecord `json:"payment"`
	Refund  RefundRecord  `json:"refund"`
	Applied bool          `json:"applied"`
}

// Ledger applique les mouvements financiers Stripe (paiement, remboursement,
// litige) sur une seule source de compteurs : `StripePayment`, LTV du
// `Subscriber` et portefeuille du créateur.
type Ledger struct {
	pool *pgxpool.Pool
}

func NewLedger(pool *pgxpool.Pool) *Ledger { return &Ledger{pool: pool} }

const paymentColumns = `"id", COALESCE("invoiceId", ''), COALESCE("chargeId", ''),
	COALESCE("paymentIntentId", ''), COALESCE("subscriptionId", ''),
	COALESCE("customerId", ''), email, COALESCE("publisherId", ''),
	COALESCE("ownerId"::text, ''), COALESCE("readerUserId"::text, ''),
	COALESCE("tierId", ''), "amountCents", currency, "feePercent", "feeCents",
	"netCents", "refundedCents", "disputedCents", "reversedCents", status, "paidAt"`

func scanPayment(row interface{ Scan(dest ...any) error }) (PaymentRecord, error) {
	var p PaymentRecord
	var paidAt time.Time
	if err := row.Scan(&p.ID, &p.InvoiceID, &p.ChargeID, &p.PaymentIntentID,
		&p.SubscriptionID, &p.CustomerID, &p.Email, &p.PublisherID,
		&p.OwnerID, &p.ReaderUserID, &p.TierID, &p.AmountCents, &p.Currency,
		&p.FeePercent, &p.FeeCents, &p.NetCents, &p.RefundedCents,
		&p.DisputedCents, &p.ReversedCents, &p.Status, &paidAt); err != nil {
		return PaymentRecord{}, err
	}
	p.PaidAt = paidAt.UTC().Format(time.RFC3339)
	p.RefundableCents = p.AmountCents - p.RefundedCents
	if p.RefundableCents < 0 {
		p.RefundableCents = 0
	}
	return p, nil
}

func newLedgerID() string {
	var b [16]byte
	if _, err := rand.Read(b[:]); err != nil {
		return fmt.Sprintf("pay_%d", time.Now().UnixNano())
	}
	return hex.EncodeToString(b[:])
}

func pgUUIDOrNil(id string) any {
	var u pgtype.UUID
	if strings.TrimSpace(id) == "" || u.Scan(id) != nil {
		return nil
	}
	return u
}

// ApplyPayment enregistre une facture payée et applique ses effets UNE fois
// (idempotent par identifiant de facture). Les contre-écritures ultérieures
// (remboursement, litige) partent des compteurs stockés dans `StripePayment`.
func (l *Ledger) ApplyPayment(ctx context.Context, in PaymentInput) (PaymentRecord, error) {
	if l == nil || l.pool == nil {
		return PaymentRecord{}, errors.New("base indisponible")
	}
	if in.AmountCents <= 0 {
		return PaymentRecord{}, fmt.Errorf("paiement sans montant")
	}
	if strings.TrimSpace(in.ID) == "" {
		in.ID = newLedgerID()
	}
	if in.InvoiceID == "" {
		in.InvoiceID = in.ID
	}
	if in.Currency == "" {
		in.Currency = "eur"
	}
	if in.FeePercent < 0 || in.FeePercent > 100 {
		in.FeePercent = 10
	}
	if in.PaidAt.IsZero() {
		in.PaidAt = time.Now().UTC()
	}
	fee := in.AmountCents * in.FeePercent / 100
	net := in.AmountCents - fee

	err := pgx.BeginFunc(ctx, l.pool, func(tx pgx.Tx) error {
		readerID := pgUUIDOrNil(in.ReaderUserID)
		if readerID == nil && (in.CustomerID != "" || in.Email != "") {
			var id string
			err := tx.QueryRow(ctx, `
				SELECT id::text FROM "User"
				WHERE ($1 <> '' AND "stripeCustomerId" = $1)
				   OR lower(email) = lower($2)
				LIMIT 1`, in.CustomerID, in.Email).Scan(&id)
			if err == nil {
				readerID = pgUUIDOrNil(id)
			}
		}
		tag, err := tx.Exec(ctx, `
			INSERT INTO "StripePayment"
			    ("id", "invoiceId", "chargeId", "paymentIntentId", "subscriptionId",
			     "customerId", email, "publisherId", "ownerId", "readerUserId",
			     "tierId", "amountCents", currency, "feePercent", "feeCents",
			     "netCents", "refundedCents", "disputedCents", "reversedCents",
			     status, "paidAt", "createdAt", "updatedAt")
			VALUES ($1, $2, $3, $4, $5, $6, $7, NULLIF($8, ''),
			        $9, $10, $11, $12, $13, $14, $15, $16, 0, 0, 0,
			        'paid', $17::timestamp, now(), now())
			ON CONFLICT ("id") DO NOTHING`,
			in.ID, in.InvoiceID, in.ChargeID, in.PaymentIntentID, in.SubscriptionID,
			in.CustomerID, in.Email, in.PublisherID, pgUUIDOrNil(in.OwnerID),
			readerID, in.TierID, in.AmountCents, in.Currency, in.FeePercent,
			fee, net, in.PaidAt.UTC())
		if err != nil {
			return fmt.Errorf("enregistrement paiement: %w", err)
		}
		if tag.RowsAffected() == 0 {
			return nil
		}

		if in.Email != "" && in.PublisherID != "" {
			if _, err := tx.Exec(ctx, `
				INSERT INTO "Subscriber" (id, email, "publisherId", status,
				                          "isActive", "isPremium", "ltvCents",
				                          "confirmedAt", "updatedAt")
				VALUES (gen_random_uuid()::text, $1, $2, 'ACTIVE', true, true, $3, now(), now())
				ON CONFLICT ("email", "publisherId") DO UPDATE SET
				  "isActive" = true,
				  "isPremium" = true,
				  "ltvCents" = "Subscriber"."ltvCents" + EXCLUDED."ltvCents",
				  status = 'ACTIVE',
				  "receiveArticles" = true,
				  "confirmedAt" = COALESCE("Subscriber"."confirmedAt", now()),
				  "updatedAt" = now()`, in.Email, in.PublisherID, in.AmountCents); err != nil {
				return fmt.Errorf("mise à jour abonné: %w", err)
			}
		}

		if owner := pgUUIDOrNil(in.OwnerID); owner != nil {
			if _, err := tx.Exec(ctx, `
				UPDATE "User" SET "walletBalanceCents" = "walletBalanceCents" + $2,
				                  "updatedAt" = now()
				WHERE id = $1`, owner, net); err != nil {
				return fmt.Errorf("crédit portefeuille: %w", err)
			}
			if _, err := tx.Exec(ctx, `
				INSERT INTO "WalletTransaction" (id, "userId", "amountCents", type)
				VALUES (gen_random_uuid()::text, $1, $2, 'DEPOSIT')`, owner, net); err != nil {
				return fmt.Errorf("mouvement portefeuille: %w", err)
			}
		}
		return nil
	})
	if err != nil {
		return PaymentRecord{}, err
	}
	return l.GetPayment(ctx, in.ID)
}

func (l *Ledger) GetPayment(ctx context.Context, id string) (PaymentRecord, error) {
	if l == nil || l.pool == nil || strings.TrimSpace(id) == "" {
		return PaymentRecord{}, ErrPaymentNotFound
	}
	row := l.pool.QueryRow(ctx, `SELECT `+paymentColumns+` FROM "StripePayment" WHERE "id" = $1`, id)
	p, err := scanPayment(row)
	if errors.Is(err, pgx.ErrNoRows) {
		return PaymentRecord{}, ErrPaymentNotFound
	}
	return p, err
}

func (l *Ledger) findPaymentByCharge(ctx context.Context, chargeID, paymentIntentID string) (PaymentRecord, error) {
	if l == nil || l.pool == nil {
		return PaymentRecord{}, ErrPaymentNotFound
	}
	var row pgx.Row
	switch {
	case strings.TrimSpace(chargeID) != "":
		row = l.pool.QueryRow(ctx, `SELECT `+paymentColumns+` FROM "StripePayment" WHERE "chargeId" = $1 ORDER BY "createdAt" DESC LIMIT 1`, chargeID)
	case strings.TrimSpace(paymentIntentID) != "":
		row = l.pool.QueryRow(ctx, `SELECT `+paymentColumns+` FROM "StripePayment" WHERE "paymentIntentId" = $1 ORDER BY "createdAt" DESC LIMIT 1`, paymentIntentID)
	default:
		return PaymentRecord{}, ErrPaymentNotFound
	}
	p, err := scanPayment(row)
	if errors.Is(err, pgx.ErrNoRows) && chargeID != "" && paymentIntentID != "" {
		row = l.pool.QueryRow(ctx, `SELECT `+paymentColumns+` FROM "StripePayment" WHERE "paymentIntentId" = $1 ORDER BY "createdAt" DESC LIMIT 1`, paymentIntentID)
		p, err = scanPayment(row)
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return PaymentRecord{}, ErrPaymentNotFound
	}
	return p, err
}

// GetPaymentByCharge retrouve un paiement par sa charge ou son PaymentIntent.
func (l *Ledger) GetPaymentByCharge(ctx context.Context, chargeID, paymentIntentID string) (PaymentRecord, error) {
	return l.findPaymentByCharge(ctx, chargeID, paymentIntentID)
}

func (l *Ledger) ListPayments(ctx context.Context, limit int) ([]PaymentRecord, error) {
	if l == nil || l.pool == nil {
		return []PaymentRecord{}, nil
	}
	if limit <= 0 || limit > 200 {
		limit = 100
	}
	rows, err := l.pool.Query(ctx, `SELECT `+paymentColumns+` FROM "StripePayment"
		ORDER BY "paidAt" DESC, "id" DESC LIMIT $1`, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []PaymentRecord{}
	for rows.Next() {
		p, err := scanPayment(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

func (l *Ledger) ListRefunds(ctx context.Context, limit int) ([]RefundRecord, error) {
	if l == nil || l.pool == nil {
		return []RefundRecord{}, nil
	}
	if limit <= 0 || limit > 200 {
		limit = 100
	}
	rows, err := l.pool.Query(ctx, `
		SELECT "id", "paymentId", "amountCents", "feeCents", "netCents",
		       "reason", "source", COALESCE("createdBy"::text, ''), "createdAt"
		  FROM "StripeRefund"
		 ORDER BY "createdAt" DESC, "id" DESC LIMIT $1`, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []RefundRecord{}
	for rows.Next() {
		var r RefundRecord
		var createdAt time.Time
		if err := rows.Scan(&r.ID, &r.PaymentID, &r.AmountCents, &r.FeeCents,
			&r.NetCents, &r.Reason, &r.Source, &r.CreatedBy, &createdAt); err != nil {
			return nil, err
		}
		r.CreatedAt = createdAt.UTC().Format(time.RFC3339)
		out = append(out, r)
	}
	return out, rows.Err()
}

func reversalDeltas(feePercent, oldReversed, newReversed int) (deltaReversed, feeDelta, netDelta int) {
	deltaReversed = newReversed - oldReversed
	oldFee := oldReversed * feePercent / 100
	newFee := newReversed * feePercent / 100
	feeDelta = newFee - oldFee
	netDelta = deltaReversed - feeDelta
	return
}

// applyReversalTx écrit la contre-écriture (ou la restauration) sur la LTV de
// l'abonné et le portefeuille du créateur, dans la transaction du paiement.
func applyReversalTx(ctx context.Context, tx pgx.Tx, p PaymentRecord, oldReversed, newReversed int, debitType, creditType string) (feeDelta, netDelta int, err error) {
	deltaReversed, feeDelta, netDelta := reversalDeltas(p.FeePercent, oldReversed, newReversed)
	if deltaReversed == 0 {
		return feeDelta, netDelta, nil
	}
	if p.Email != "" && p.PublisherID != "" {
		if deltaReversed > 0 {
			_, err = tx.Exec(ctx, `
				UPDATE "Subscriber"
				SET "ltvCents" = GREATEST(0, "ltvCents" - $3), "updatedAt" = now()
				WHERE "publisherId" = $1 AND email = $2`,
				p.PublisherID, p.Email, deltaReversed)
		} else {
			_, err = tx.Exec(ctx, `
				UPDATE "Subscriber"
				SET "ltvCents" = "ltvCents" + $3, "updatedAt" = now()
				WHERE "publisherId" = $1 AND email = $2`,
				p.PublisherID, p.Email, -deltaReversed)
		}
		if err != nil {
			return 0, 0, fmt.Errorf("mise à jour LTV: %w", err)
		}
	}
	if owner := pgUUIDOrNil(p.OwnerID); owner != nil && netDelta != 0 {
		if _, err := tx.Exec(ctx, `
			UPDATE "User"
			SET "walletBalanceCents" = "walletBalanceCents" - $2, "updatedAt" = now()
			WHERE id = $1`, owner, netDelta); err != nil {
			return 0, 0, fmt.Errorf("mise à jour portefeuille: %w", err)
		}
		txType := debitType
		amount := -netDelta
		if netDelta < 0 {
			txType = creditType
			amount = -netDelta
		}
		if _, err := tx.Exec(ctx, `
			INSERT INTO "WalletTransaction" (id, "userId", "amountCents", type)
			VALUES (gen_random_uuid()::text, $1, $2, $3)`, owner, amount, txType); err != nil {
			return 0, 0, fmt.Errorf("mouvement portefeuille: %w", err)
		}
	}
	if deltaReversed > 0 && newReversed >= p.AmountCents {
		if err := cutAccessTx(ctx, tx, p); err != nil {
			return 0, 0, err
		}
	}
	return feeDelta, netDelta, nil
}

// cutAccessTx coupe l'accès payé après un remboursement total ou un litige :
// abonnement publication annulé, octrois Stripe uniquement (jamais manuels).
func cutAccessTx(ctx context.Context, tx pgx.Tx, p PaymentRecord) error {
	if p.Email != "" && p.PublisherID != "" {
		if _, err := tx.Exec(ctx, `
			UPDATE "Subscriber"
			SET "isActive" = false, "isPremium" = false,
			    status = 'CANCELED'::"SubscriptionStatus", "updatedAt" = now()
			WHERE "publisherId" = $1 AND email = $2`, p.PublisherID, p.Email); err != nil {
			return fmt.Errorf("coupure abonnement: %w", err)
		}
	}
	now := time.Now().UTC()
	if p.SubscriptionID != "" {
		if _, err := tx.Exec(ctx, `
			UPDATE "SubscriptionGrant"
			SET "endsAt" = GREATEST($2::timestamp, "startsAt" + interval '1 millisecond')
			WHERE "grantedBy" = 'stripe' AND note = $1
			  AND ("endsAt" IS NULL OR "endsAt" > $2::timestamp)`, "stripe:"+p.SubscriptionID, now); err != nil {
			return fmt.Errorf("coupure octroi Stripe: %w", err)
		}
	}
	if p.ReaderUserID != "" {
		if _, err := tx.Exec(ctx, `
			UPDATE "SubscriptionGrant"
			SET "endsAt" = GREATEST($2::timestamp, "startsAt" + interval '1 millisecond')
			WHERE "grantedBy" = 'stripe' AND "subjectType" = 'user' AND "subjectId" = $1
			  AND plan = 'plus' AND ("endsAt" IS NULL OR "endsAt" > $2::timestamp)`,
			p.ReaderUserID, now); err != nil {
			return fmt.Errorf("coupure Plus Stripe: %w", err)
		}
	}
	return nil
}

func paymentStatus(p PaymentRecord) string {
	if p.DisputedCents > 0 {
		return "disputed"
	}
	if p.RefundedCents >= p.AmountCents && p.AmountCents > 0 {
		return "refunded"
	}
	if p.RefundedCents > 0 {
		return "partially_refunded"
	}
	return "paid"
}

func selectRefund(ctx context.Context, q interface {
	QueryRow(context.Context, string, ...any) pgx.Row
}, id string) (RefundRecord, error) {
	var r RefundRecord
	var createdAt time.Time
	err := q.QueryRow(ctx, `
		SELECT "id", "paymentId", "amountCents", "feeCents", "netCents",
		       "reason", "source", COALESCE("createdBy"::text, ''), "createdAt"
		  FROM "StripeRefund" WHERE "id" = $1`, id).
		Scan(&r.ID, &r.PaymentID, &r.AmountCents, &r.FeeCents, &r.NetCents,
			&r.Reason, &r.Source, &r.CreatedBy, &createdAt)
	if err != nil {
		return RefundRecord{}, err
	}
	r.CreatedAt = createdAt.UTC().Format(time.RFC3339)
	return r, nil
}

// ApplyRefund applique un remboursement (admin ou webhook Stripe). Idempotent
// par identifiant de remboursement Stripe : un rejeu ne débite qu'une fois.
func (l *Ledger) ApplyRefund(ctx context.Context, in RefundInput) (RefundResult, error) {
	if l == nil || l.pool == nil {
		return RefundResult{}, errors.New("base indisponible")
	}
	if strings.TrimSpace(in.RefundID) == "" {
		in.RefundID = "refund_" + newLedgerID()
	}
	if strings.TrimSpace(in.Source) == "" {
		in.Source = "stripe_webhook"
	}
	if in.AmountCents <= 0 {
		return RefundResult{}, ErrInvalidRefund
	}
	var out RefundResult
	err := pgx.BeginFunc(ctx, l.pool, func(tx pgx.Tx) error {
		// Rejeu : le remboursement existe déjà → aucun nouvel effet.
		if existing, err := selectRefund(ctx, tx, in.RefundID); err == nil {
			p, perr := scanPayment(tx.QueryRow(ctx, `SELECT `+paymentColumns+` FROM "StripePayment" WHERE "id" = $1`, existing.PaymentID))
			if perr != nil {
				return perr
			}
			out = RefundResult{Payment: p, Refund: existing, Applied: false}
			return nil
		} else if !errors.Is(err, pgx.ErrNoRows) {
			return err
		}

		var row pgx.Row
		switch {
		case strings.TrimSpace(in.PaymentID) != "":
			row = tx.QueryRow(ctx, `SELECT `+paymentColumns+` FROM "StripePayment" WHERE "id" = $1 FOR UPDATE`, in.PaymentID)
		case strings.TrimSpace(in.ChargeID) != "":
			row = tx.QueryRow(ctx, `SELECT `+paymentColumns+` FROM "StripePayment" WHERE "chargeId" = $1 ORDER BY "createdAt" DESC LIMIT 1 FOR UPDATE`, in.ChargeID)
		case strings.TrimSpace(in.PaymentIntentID) != "":
			row = tx.QueryRow(ctx, `SELECT `+paymentColumns+` FROM "StripePayment" WHERE "paymentIntentId" = $1 ORDER BY "createdAt" DESC LIMIT 1 FOR UPDATE`, in.PaymentIntentID)
		default:
			return ErrPaymentNotFound
		}
		p, err := scanPayment(row)
		if errors.Is(err, pgx.ErrNoRows) && in.ChargeID != "" && in.PaymentIntentID != "" {
			row = tx.QueryRow(ctx, `SELECT `+paymentColumns+` FROM "StripePayment" WHERE "paymentIntentId" = $1 ORDER BY "createdAt" DESC LIMIT 1 FOR UPDATE`, in.PaymentIntentID)
			p, err = scanPayment(row)
		}
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrPaymentNotFound
		}
		if err != nil {
			return err
		}

		remaining := p.AmountCents - p.RefundedCents
		if remaining < 0 {
			remaining = 0
		}
		if in.AmountCents > remaining {
			if in.Source == "admin" {
				return ErrRefundExceeds
			}
			in.AmountCents = remaining
		}
		if in.AmountCents <= 0 {
			// Rien de plus à rembourser : on n'écrit pas un faux remboursement.
			out = RefundResult{Payment: p, Applied: false}
			return nil
		}

		oldReversed := p.ReversedCents
		newRefunded := p.RefundedCents + in.AmountCents
		newReversed := newRefunded + p.DisputedCents
		if newReversed > p.AmountCents {
			newReversed = p.AmountCents
		}
		feeDelta, netDelta := 0, 0
		oldFee := oldReversed * p.FeePercent / 100
		newFee := newReversed * p.FeePercent / 100
		feeDelta = newFee - oldFee
		netDelta = (newReversed - oldReversed) - feeDelta

		var createdBy any
		if strings.TrimSpace(in.ActorID) != "" {
			createdBy = pgUUIDOrNil(in.ActorID)
		}
		if _, err := tx.Exec(ctx, `
			INSERT INTO "StripeRefund"
			    ("id", "paymentId", "amountCents", "feeCents", "netCents",
			     reason, source, "createdBy", "createdAt")
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, now())`,
			in.RefundID, p.ID, in.AmountCents, feeDelta, netDelta,
			strings.TrimSpace(in.Reason), in.Source, createdBy); err != nil {
			return fmt.Errorf("journal remboursement: %w", err)
		}
		if _, _, err := applyReversalTx(ctx, tx, p, oldReversed, newReversed, "REFUND", "REFUND_REVERSAL"); err != nil {
			return err
		}
		updated := p
		updated.RefundedCents = newRefunded
		updated.ReversedCents = newReversed
		updated.Status = paymentStatus(updated)
		if _, err := tx.Exec(ctx, `
			UPDATE "StripePayment"
			SET "refundedCents" = $2, "reversedCents" = $3, status = $4, "updatedAt" = now()
			WHERE "id" = $1`, p.ID, newRefunded, newReversed, updated.Status); err != nil {
			return err
		}
		refund, err := selectRefund(ctx, tx, in.RefundID)
		if err != nil {
			return err
		}
		out = RefundResult{Payment: updated, Refund: refund, Applied: true}
		return nil
	})
	if err != nil {
		return RefundResult{}, err
	}
	out.Payment.RefundableCents = out.Payment.AmountCents - out.Payment.RefundedCents
	if out.Payment.RefundableCents < 0 {
		out.Payment.RefundableCents = 0
	}
	return out, nil
}

// ApplyChargeRefunded applique un total remboursé cumulé (webhook
// `charge.refunded` sans liste détaillée) en ne comptant que le delta.
func (l *Ledger) ApplyChargeRefunded(ctx context.Context, in ChargeRefundInput) (RefundResult, error) {
	p, err := l.findPaymentByCharge(ctx, in.ChargeID, in.PaymentIntentID)
	if err != nil {
		return RefundResult{}, err
	}
	delta := in.TotalRefundedCents - p.RefundedCents
	if delta <= 0 {
		return RefundResult{Payment: p, Applied: false}, nil
	}
	return l.ApplyRefund(ctx, RefundInput{
		PaymentID:   p.ID,
		RefundID:    fmt.Sprintf("charge:%s:%d", firstNonEmpty(in.ChargeID, in.PaymentIntentID), in.TotalRefundedCents),
		AmountCents: delta,
		Reason:      in.Reason,
		Source:      "stripe_webhook",
	})
}

func firstNonEmpty(values ...string) string {
	for _, v := range values {
		if strings.TrimSpace(v) != "" {
			return v
		}
	}
	return ""
}

// disputeWithheld dit si le litige retire encore l'argent (ou l'a perdu) :
// gagné / avertissement clos / remboursé → plus rien n'est retenu.
func disputeWithheld(status string) bool {
	switch strings.ToLower(strings.TrimSpace(status)) {
	case "won", "warning_closed", "charge_refunded":
		return false
	default:
		return true
	}
}

// ApplyDispute applique l'effet financier d'un litige : montant retenu (ou
// restitué quand le litige est gagné), sans jamais dépasser le paiement ni
// compter deux fois un montant déjà remboursé. Idempotent par état cible.
func (l *Ledger) ApplyDispute(ctx context.Context, in DisputeInput) (PaymentRecord, error) {
	if l == nil || l.pool == nil {
		return PaymentRecord{}, errors.New("base indisponible")
	}
	p, err := l.findPaymentByCharge(ctx, in.ChargeID, in.PaymentIntentID)
	if err != nil {
		return PaymentRecord{}, err
	}
	err = pgx.BeginFunc(ctx, l.pool, func(tx pgx.Tx) error {
		locked, err := scanPayment(tx.QueryRow(ctx, `SELECT `+paymentColumns+` FROM "StripePayment" WHERE "id" = $1 FOR UPDATE`, p.ID))
		if err != nil {
			return err
		}
		remainingAfterRefunds := locked.AmountCents - locked.RefundedCents
		if remainingAfterRefunds < 0 {
			remainingAfterRefunds = 0
		}
		targetDisputed := 0
		if disputeWithheld(in.Status) {
			targetDisputed = in.AmountCents
			if targetDisputed > remainingAfterRefunds {
				targetDisputed = remainingAfterRefunds
			}
		}
		if targetDisputed < 0 {
			targetDisputed = 0
		}
		oldReversed := locked.ReversedCents
		newReversed := locked.RefundedCents + targetDisputed
		if newReversed > locked.AmountCents {
			newReversed = locked.AmountCents
		}
		if targetDisputed == locked.DisputedCents && newReversed == locked.ReversedCents {
			return nil
		}
		if _, _, err := applyReversalTx(ctx, tx, locked, oldReversed, newReversed, "CHARGEBACK", "CHARGEBACK_REVERSAL"); err != nil {
			return err
		}
		updated := locked
		updated.DisputedCents = targetDisputed
		updated.ReversedCents = newReversed
		updated.Status = paymentStatus(updated)
		if _, err := tx.Exec(ctx, `
			UPDATE "StripePayment"
			SET "disputedCents" = $2, "reversedCents" = $3, status = $4, "updatedAt" = now()
			WHERE "id" = $1`, locked.ID, targetDisputed, newReversed, updated.Status); err != nil {
			return err
		}
		if targetDisputed > 0 {
			if err := cutAccessTx(ctx, tx, locked); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return PaymentRecord{}, err
	}
	return l.GetPayment(ctx, p.ID)
}

package workers

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"log"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/qoefi/api/internal/modules/billing"
)

// disputeResolvedInFavor dit si le litige ne retient plus l'argent : gagné,
// avertissement clos ou charge remboursée. Un litige perdu reste gelé.
func disputeResolvedInFavor(status string) bool {
	switch strings.ToLower(strings.TrimSpace(status)) {
	case "won", "warning_closed", "charge_refunded":
		return true
	default:
		return false
	}
}

// handleDisputePayoutFreeze met en pause les versements du créateur quand un
// litige s'ouvre sur un paiement lié à son compte Connect, et les reprend
// quand le litige est réglé en sa faveur. Une permission Stripe insuffisante
// est enregistrée en échec (visible admin), jamais forcée et jamais rejouée en
// boucle.
func (s *StripeWorker) handleDisputePayoutFreeze(ctx context.Context, disputeID, chargeID, paymentIntentID, status, reason string) error {
	if disputeID == "" || (chargeID == "" && paymentIntentID == "") {
		return nil
	}
	payment, err := s.ledgerPaymentByCharge(ctx, chargeID, paymentIntentID)
	if err != nil {
		return nil // paiement inconnu (ancien) : rien à geler
	}
	if payment.PublisherID == "" {
		return nil
	}
	if disputeResolvedInFavor(status) {
		return s.releasePayoutFreeze(ctx, payment.PublisherID, disputeID, status)
	}
	return s.freezePayouts(ctx, payment.PublisherID, disputeID, reason)
}

func (s *StripeWorker) ledgerPaymentByCharge(ctx context.Context, chargeID, paymentIntentID string) (billing.PaymentRecord, error) {
	return billing.NewLedger(s.pool).GetPaymentByCharge(ctx, chargeID, paymentIntentID)
}

func freezeID() string {
	var b [12]byte
	if _, err := rand.Read(b[:]); err != nil {
		return "pf_" + time.Now().UTC().Format("20060102150405")
	}
	return "pf_" + hex.EncodeToString(b[:])
}

func (s *StripeWorker) freezePayouts(ctx context.Context, publisherID, disputeID, reason string) error {
	var accountID string
	if err := s.pool.QueryRow(ctx,
		`SELECT COALESCE("stripeAccountId", '') FROM "Publisher" WHERE id = $1`, publisherID).
		Scan(&accountID); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		return err
	}
	accountID = strings.TrimSpace(accountID)
	if accountID == "" {
		return nil
	}
	// Déjà traité (gelé ou refus permission) : ne pas répéter l'appel Stripe.
	var existingStatus string
	err := s.pool.QueryRow(ctx,
		`SELECT status FROM "CreatorPayoutFreeze" WHERE "disputeId" = $1`, disputeID).
		Scan(&existingStatus)
	if err == nil && existingStatus != "" {
		return nil
	}
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return err
	}

	previous := "daily"
	status := "failed"
	errMsg := "Stripe non configuré côté worker"
	if s.stripe != nil && s.stripe.Configured() {
		if acct, getErr := s.stripe.GetAccount(ctx, accountID); getErr != nil {
			log.Printf("[stripe] gel versements %s : lecture compte %s impossible: %v", publisherID, accountID, getErr)
		} else {
			previous = acct.PayoutSchedule()
		}
		if callErr := s.stripe.SetPayoutSchedule(ctx, accountID, "manual"); callErr != nil {
			errMsg = callErr.Error()
			log.Printf("[stripe] gel versements %s (%s) refusé: %v", publisherID, accountID, callErr)
		} else {
			status = "frozen"
			errMsg = ""
		}
	} else {
		log.Printf("[stripe] gel versements %s impossible: client Stripe absent", publisherID)
	}
	if strings.TrimSpace(reason) == "" {
		reason = "litige Stripe"
	}
	now := time.Now().UTC()
	if _, err := s.pool.Exec(ctx, `
		INSERT INTO "CreatorPayoutFreeze"
		    ("id", "publisherId", "stripeAccountId", "disputeId", status, reason,
		     "previousSchedule", error, "frozenAt", "createdAt", "updatedAt")
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::timestamp, now(), now())
		ON CONFLICT ("disputeId") DO NOTHING`,
		freezeID(), publisherID, accountID, disputeID, status, reason,
		previous, errMsg, now); err != nil {
		return err
	}
	log.Printf("[stripe] litige %s : versements créateur %s (%s) → %s (raison=%s)", disputeID, publisherID, accountID, status, reason)
	return nil
}

func (s *StripeWorker) releasePayoutFreeze(ctx context.Context, publisherID, disputeID, status string) error {
	// Un autre litige retenu du même créateur garde le gel actif.
	var otherOpen bool
	if err := s.pool.QueryRow(ctx, `
		SELECT EXISTS(
			SELECT 1 FROM "CreatorPayoutFreeze" f
			JOIN "StripeDispute" d ON d.id = f."disputeId"
			WHERE f."publisherId" = $1 AND f."releasedAt" IS NULL
			  AND f."disputeId" <> $2
			  AND lower(d.status) NOT IN ('won', 'warning_closed', 'charge_refunded')
		)`, publisherID, disputeID).Scan(&otherOpen); err != nil {
		return err
	}
	if otherOpen {
		return nil
	}
	rows, err := s.pool.Query(ctx, `
		SELECT "id", "stripeAccountId", status, "previousSchedule"
		FROM "CreatorPayoutFreeze"
		WHERE "publisherId" = $1 AND "releasedAt" IS NULL`, publisherID)
	if err != nil {
		return err
	}
	type freezeRow struct {
		id, accountID, status, previous string
	}
	var active []freezeRow
	for rows.Next() {
		var f freezeRow
		if err := rows.Scan(&f.id, &f.accountID, &f.status, &f.previous); err != nil {
			rows.Close()
			return err
		}
		active = append(active, f)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}
	now := time.Now().UTC()
	for _, f := range active {
		errMsg := ""
		if f.status == "frozen" && s.stripe != nil && s.stripe.Configured() && f.accountID != "" {
			previous := strings.TrimSpace(f.previous)
			if previous == "" {
				previous = "daily"
			}
			if previous != "manual" {
				if callErr := s.stripe.SetPayoutSchedule(ctx, f.accountID, previous); callErr != nil {
					// Permission refusée : on garde le gel et l'erreur pour
					// l'admin, sans faire échouer le webhook en boucle.
					errMsg = callErr.Error()
					log.Printf("[stripe] reprise versements %s (%s) refusée: %v", publisherID, f.accountID, callErr)
				}
			}
		}
		if errMsg != "" {
			if _, err := s.pool.Exec(ctx, `
				UPDATE "CreatorPayoutFreeze" SET error = $2, "updatedAt" = now()
				WHERE id = $1`, f.id, errMsg); err != nil {
				return err
			}
			continue
		}
		if _, err := s.pool.Exec(ctx, `
			UPDATE "CreatorPayoutFreeze"
			SET status = 'released', "releasedAt" = $2::timestamp, error = '', "updatedAt" = now()
			WHERE id = $1`, f.id, now); err != nil {
			return err
		}
	}
	log.Printf("[stripe] litige %s réglé (%s) : gel des versements %s levé", disputeID, status, publisherID)
	return nil
}

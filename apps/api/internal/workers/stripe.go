// Package workers — handlers de tâches asynq (billing Stripe).
package workers

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"strings"
	"time"

	"github.com/hibiken/asynq"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
	db "github.com/qoefi/api/internal/database"
	"github.com/qoefi/api/internal/modules/billing"
	"github.com/qoefi/api/internal/queue"
	"github.com/qoefi/api/internal/subscriptions"
	"github.com/redis/go-redis/v9"
)

// StripeWorker traite les événements Stripe (entitlements + wallet).
type StripeWorker struct {
	pool   *pgxpool.Pool
	q      *db.Queries
	rc     *redis.Client
	stripe *billing.StripeClient
}

func NewStripeWorker(pool *pgxpool.Pool, rc *redis.Client) *StripeWorker {
	return &StripeWorker{pool: pool, q: db.New(pool), rc: rc}
}

// SetStripeClient branche le client API Stripe (lecture d'une charge pour
// retrouver le compte lors d'un litige sans metadata). Optionnel : sans lui,
// le rapprochement se fait par metadata ou par User.stripeCustomerId.
func (s *StripeWorker) SetStripeClient(c *billing.StripeClient) { s.stripe = c }

// errPublisherNotFound distingue « référence inconnue » (rien à activer : la
// tâche est consommée) d'une panne de base (à rejouer par asynq).
var errPublisherNotFound = errors.New("publication introuvable")

// HandleStripeEvent traite TaskStripeEvent avec idempotence Redis.
//
// Le verrou Redis est un marqueur de SUCCÈS : il est posé avant le traitement
// (deux rejeux concurrents ne traitent pas deux fois), puis libéré si le
// traitement échoue, sans quoi l'événement serait marqué « traité » alors
// qu'il n'a rien produit et le rejeu asynq serait avalé.
func (s *StripeWorker) HandleStripeEvent(ctx context.Context, t *asynq.Task) error {
	var p queue.StripeEventPayload
	if err := json.Unmarshal(t.Payload(), &p); err != nil {
		return err
	}
	if p.EventID == "" {
		return errors.New("eventId manquant")
	}

	key := "stripe:event:" + p.EventID
	if s.rc != nil {
		ok, err := s.rc.SetNX(ctx, key, "processing", 7*24*time.Hour).Result()
		switch {
		case err != nil:
			log.Printf("[stripe] verrou d'idempotence indisponible (%s): %v — traitement sans dédup", p.EventID, err)
		case !ok:
			log.Printf("[stripe] événement déjà traité, skip %s", p.EventID)
			return nil
		}
	}

	err := s.processEvent(ctx, p)
	if err != nil && s.rc != nil {
		if delErr := s.rc.Del(ctx, key).Err(); delErr != nil {
			log.Printf("[stripe] libération du verrou %s: %v", p.EventID, delErr)
		}
	}
	return err
}

// processEvent applique l'effet métier d'un événement Stripe.
func (s *StripeWorker) processEvent(ctx context.Context, p queue.StripeEventPayload) error {
	switch p.EventType {
	case "checkout.session.completed":
		if err := s.handleCheckoutCompleted(ctx, p.Data); err != nil {
			log.Printf("[stripe] checkout.session.completed ERREUR: %v", err)
			return err
		}
		return nil
	case "customer.subscription.updated":
		return s.handleSubscriptionUpdated(ctx, p.Data)
	case "invoice.payment_succeeded":
		if err := s.handlePaymentSucceeded(ctx, p.EventID, p.Data); err != nil {
			log.Printf("[stripe] payment_succeeded ERREUR: %v", err)
			return err
		}
		return nil
	case "customer.subscription.deleted":
		return s.handleSubscriptionDeleted(ctx, p.Data)
	case "invoice.payment_failed":
		return s.handlePaymentFailed(ctx, p.Data)
	case "charge.dispute.created", "charge.dispute.updated", "charge.dispute.closed":
		return s.handleDispute(ctx, p.EventType, p.Data)
	case "charge.refunded":
		return s.handleChargeRefunded(ctx, p.Data)
	case "refund.created", "refund.updated":
		return s.handleRefundEvent(ctx, p.Data)
	default:
		return nil
	}
}

// handleDispute enregistre un litige Stripe, coupe l'accès Plus Stripe du
// compte concerné (les octrois manuels restent intacts) et rend le dossier
// visible dans la console (alerte tableau de bord / abonnements).
func (s *StripeWorker) handleDispute(ctx context.Context, eventType string, data map[string]any) error {
	obj := stripeObject(data)
	disputeID := stringVal(obj["id"])
	if disputeID == "" {
		return nil
	}
	metadata := eventMetadata(obj)
	chargeID := stringVal(obj["charge"])
	customerID := stringVal(obj["customer"])
	status := strings.ToLower(stringVal(obj["status"]))
	if status == "" {
		if eventType == "charge.dispute.closed" {
			status = "closed"
		} else {
			status = "open"
		}
	}
	currency := strings.ToLower(stringVal(obj["currency"]))
	if currency == "" {
		currency = "eur"
	}
	reason := stringVal(obj["reason"])
	amount := intVal(obj["amount"])
	openedAt := time.Now().UTC()
	if ts := intVal(obj["created"]); ts > 0 {
		openedAt = time.Unix(int64(ts), 0).UTC()
	}
	var evidenceDue *time.Time
	if details, ok := obj["evidence_details"].(map[string]any); ok {
		if ts := intVal(details["due_by"]); ts > 0 {
			due := time.Unix(int64(ts), 0).UTC()
			evidenceDue = &due
		}
	}

	paymentIntentID := stringVal(obj["payment_intent"])
	userID, email, resolvedCustomer := s.resolveDisputeAccount(ctx, metadata, customerID, chargeID)
	if resolvedCustomer != "" {
		customerID = resolvedCustomer
	}
	if userID != "" {
		if err := s.endStripeGrants(ctx, userID, ""); err != nil {
			return fmt.Errorf("litige %s : coupure Plus: %w", disputeID, err)
		}
	}

	var userArg any
	if userID != "" {
		userArg = userID
	}
	if _, err := s.pool.Exec(ctx, `
		INSERT INTO "StripeDispute"
		    ("id", "chargeId", "customerId", "userId", email, "amountCents", currency,
		     reason, status, "openedAt", "evidenceDueBy", "updatedAt")
		VALUES ($1, $2, $3, $4::uuid, $5, $6, $7, $8, $9, $10::timestamp, $11::timestamp, now())
		ON CONFLICT ("id") DO UPDATE SET
		    "chargeId" = COALESCE(NULLIF(EXCLUDED."chargeId", ''), "StripeDispute"."chargeId"),
		    "customerId" = COALESCE(NULLIF(EXCLUDED."customerId", ''), "StripeDispute"."customerId"),
		    "userId" = COALESCE(EXCLUDED."userId", "StripeDispute"."userId"),
		    email = COALESCE(NULLIF(EXCLUDED.email, ''), "StripeDispute".email),
		    "amountCents" = GREATEST(EXCLUDED."amountCents", "StripeDispute"."amountCents"),
		    currency = EXCLUDED.currency,
		    reason = COALESCE(NULLIF(EXCLUDED.reason, ''), "StripeDispute".reason),
		    status = CASE WHEN EXCLUDED.status = '' THEN "StripeDispute".status ELSE EXCLUDED.status END,
		    "openedAt" = LEAST(EXCLUDED."openedAt", "StripeDispute"."openedAt"),
		    "evidenceDueBy" = COALESCE(EXCLUDED."evidenceDueBy", "StripeDispute"."evidenceDueBy"),
		    "updatedAt" = now()`,
		disputeID, chargeID, customerID, userArg, email, amount, currency,
		reason, status, openedAt, evidenceDue); err != nil {
		return fmt.Errorf("litige %s : enregistrement: %w", disputeID, err)
	}
	// Effet financier (LTV + portefeuille créateur) si la facture d'origine est
	// suivie. Un litige sur un paiement inconnu (anciens paiements) reste
	// simplement enregistré et coupe le droit, sans casser le webhook.
	if chargeID != "" || paymentIntentID != "" {
		if _, err := billing.NewLedger(s.pool).ApplyDispute(ctx, billing.DisputeInput{
			DisputeID: disputeID, ChargeID: chargeID, PaymentIntentID: paymentIntentID,
			AmountCents: amount, Status: status,
		}); err != nil && !errors.Is(err, billing.ErrPaymentNotFound) {
			return fmt.Errorf("litige %s : compteurs: %w", disputeID, err)
		}
	}
	// Gel des versements Connect du créateur quand le litige retient l'argent,
	// reprise quand il est gagné. Best-effort : une permission Stripe
	// insuffisante est enregistrée pour l'admin, pas rejouée en boucle.
	if err := s.handleDisputePayoutFreeze(ctx, disputeID, chargeID, paymentIntentID, status, reason); err != nil {
		log.Printf("[stripe] litige %s : gel versements: %v", disputeID, err)
	}
	log.Printf("[stripe] litige %s (%s) : %d ct, %s, statut=%s, compte=%s",
		disputeID, reason, amount, currency, status, userID)
	return nil
}

// resolveDisputeAccount retrouve le lecteur concerné : metadata du litige,
// client Stripe déjà lié, puis lecture de la charge si un client Stripe est
// configuré. Rend (userID, email, customerID).
func (s *StripeWorker) resolveDisputeAccount(ctx context.Context, metadata map[string]any, customerID, chargeID string) (string, string, string) {
	if uid := stringVal(metadata["userId"]); uid != "" {
		if email, cust, ok := s.userForID(ctx, uid); ok {
			if customerID == "" {
				customerID = cust
			}
			return uid, email, customerID
		}
	}
	if customerID != "" {
		var uid, email string
		err := s.pool.QueryRow(ctx, `
			SELECT id::text, email FROM "User"
			WHERE "stripeCustomerId" = $1 LIMIT 1`, customerID).Scan(&uid, &email)
		if err == nil {
			return uid, email, customerID
		}
	}
	if chargeID != "" && s.stripe != nil && s.stripe.Configured() {
		charge, err := s.stripe.GetCharge(ctx, chargeID)
		if err != nil {
			log.Printf("[stripe] litige : lecture charge %s impossible: %v", chargeID, err)
		} else {
			if charge.Customer != "" {
				customerID = charge.Customer
			}
			if uid := stringVal(charge.Metadata["userId"]); uid != "" {
				if email, cust, ok := s.userForID(ctx, uid); ok {
					if customerID == "" {
						customerID = cust
					}
					return uid, email, customerID
				}
			}
			if customerID != "" {
				var uid, email string
				if err := s.pool.QueryRow(ctx, `
					SELECT id::text, email FROM "User"
					WHERE "stripeCustomerId" = $1 LIMIT 1`, customerID).Scan(&uid, &email); err == nil {
					return uid, email, customerID
				}
			}
		}
	}
	return "", stringVal(metadata["subscriberEmail"]), customerID
}

func (s *StripeWorker) userForID(ctx context.Context, uid string) (email, customer string, ok bool) {
	err := s.pool.QueryRow(ctx, `
		SELECT email, COALESCE("stripeCustomerId", '') FROM "User" WHERE id = $1::uuid`, uid).
		Scan(&email, &customer)
	if err != nil {
		return "", "", false
	}
	return email, customer, true
}

// resolvePublisherID mappe creatorRef (publication ou user) → publication.
// Une panne de base remonte (rejeu) ; une référence inconnue rend
// errPublisherNotFound (rien à activer).
func (s *StripeWorker) resolvePublisherID(ctx context.Context, creatorRef string) (string, error) {
	pub, err := s.q.GetPublisherByID(ctx, creatorRef)
	if err == nil && pub != "" {
		return pub, nil
	}
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return "", fmt.Errorf("résolution publication %s: %w", creatorRef, err)
	}
	personal, err := s.q.GetPersonalPublisherByUserID(ctx, creatorRef)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", errPublisherNotFound
	}
	if err != nil {
		return "", fmt.Errorf("résolution publication personnelle %s: %w", creatorRef, err)
	}
	if !personal.Valid {
		return "", errPublisherNotFound
	}
	return personal.String, nil
}

// resolveOwner trouve le propriétaire à créditer : publication personnelle,
// sinon membre owner du média. Une panne remonte ; l'absence de propriétaire
// rend "" (rien à créditer, pas de rejeu inutile).
func (s *StripeWorker) resolveOwner(ctx context.Context, publisherID string) (string, error) {
	owner, err := s.q.GetPersonalOwnerForCredit(ctx, pgtype.Text{String: publisherID, Valid: true})
	if err == nil && owner.OwnerID != "" {
		return owner.OwnerID, nil
	}
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return "", fmt.Errorf("propriétaire personnel %s: %w", publisherID, err)
	}
	mediaOwner, err := s.q.GetMediaOwnerForCredit(ctx, publisherID)
	if err == nil && mediaOwner.OwnerID != "" {
		return mediaOwner.OwnerID, nil
	}
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return "", fmt.Errorf("propriétaire média %s: %w", publisherID, err)
	}
	return "", nil
}

// publisherIDForActiveEvent résout la publication d'un événement Stripe :
// ok=false quand la référence est inconnue (événement consommé, loggé), err
// non nil quand la résolution a échoué (à rejouer par asynq).
func (s *StripeWorker) publisherIDForActiveEvent(ctx context.Context, creatorRef, eventType string) (string, bool, error) {
	publisherID, err := s.resolvePublisherID(ctx, creatorRef)
	if err == nil {
		return publisherID, true, nil
	}
	if errors.Is(err, errPublisherNotFound) {
		log.Printf("[stripe] %s : publication introuvable pour %q, événement ignoré", eventType, creatorRef)
		return "", false, nil
	}
	return "", false, err
}

// stripeObject descend dans `data.object` (forme réelle des événements
// Stripe). Les anciens payloads aplatis restent acceptés : on retombe sur
// `data` lui-même quand `object` est absent.
func stripeObject(data map[string]any) map[string]any {
	if data == nil {
		return map[string]any{}
	}
	if obj, ok := data["object"].(map[string]any); ok {
		return obj
	}
	return data
}

// eventMetadata lit les metadata d'un objet Stripe : à la racine (session,
// abonnement), ou dans `subscription_details.metadata` / `parent.subscription_
// details.metadata` pour les factures (Stripe y recopie les metadata de
// l'abonnement). Sans ce repli, invoice.payment_succeeded était ignoré.
func eventMetadata(obj map[string]any) map[string]any {
	if m, ok := obj["metadata"].(map[string]any); ok && len(m) > 0 {
		return m
	}
	if details, ok := obj["subscription_details"].(map[string]any); ok {
		if m, ok := details["metadata"].(map[string]any); ok && len(m) > 0 {
			return m
		}
	}
	if parent, ok := obj["parent"].(map[string]any); ok {
		if details, ok := parent["subscription_details"].(map[string]any); ok {
			if m, ok := details["metadata"].(map[string]any); ok && len(m) > 0 {
				return m
			}
		}
	}
	return map[string]any{}
}

// endStripeGrants met fin immédiatement aux octrois Stripe désignés (même
// clé fonctionnelle que l'octroi : note `stripe:<subscriptionId>`), sans
// supprimer l'historique. Sans subscriptionId, on cible les octrois Plus
// Stripe effectifs du lecteur.
func (s *StripeWorker) endStripeGrants(ctx context.Context, userID, subscriptionID string) error {
	// Instant UTC calculé côté Go : une session Postgres en heure locale
	// écrirait une fin une heure dans le futur (le droit survivrait à
	// l'annulation).
	now := time.Now().UTC()
	if subscriptionID != "" {
		_, err := s.pool.Exec(ctx, `
			UPDATE "SubscriptionGrant"
			SET "endsAt" = GREATEST($2::timestamp, "startsAt" + interval '1 millisecond')
			WHERE "grantedBy" = 'stripe' AND "note" = $1
			  AND ("endsAt" IS NULL OR "endsAt" > $2::timestamp)`, "stripe:"+subscriptionID, now)
		return err
	}
	if userID == "" {
		return nil
	}
	_, err := s.pool.Exec(ctx, `
		UPDATE "SubscriptionGrant"
		SET "endsAt" = GREATEST($2::timestamp, "startsAt" + interval '1 millisecond')
		WHERE "grantedBy" = 'stripe' AND "subjectType" = 'user' AND "subjectId" = $1
		  AND "plan" = 'plus' AND ("endsAt" IS NULL OR "endsAt" > $2::timestamp)`, userID, now)
	return err
}

// handleCheckoutCompleted active le droit acheté : abonnement à une
// publication (Subscriber premium + ids Stripe) ou bundle lecteur Plus
// (octroi `subscriptions`, source unique des droits).
func (s *StripeWorker) handleCheckoutCompleted(ctx context.Context, data map[string]any) error {
	obj := stripeObject(data)
	metadata := eventMetadata(obj)
	plan := stringVal(metadata["plan"])
	customerID := stringVal(obj["customer"])
	subscriptionID := stringVal(obj["subscription"])

	// Lien stable User → client Stripe (portail abonné), quel que soit le plan.
	s.rememberCustomer(ctx, metadata, customerID)

	switch plan {
	case "plus":
		userID := stringVal(metadata["userId"])
		if userID == "" {
			return nil
		}
		now := time.Now().UTC()
		// Période payée : un mois (le renouvellement rejoue l'événement).
		endsAt := now.AddDate(0, 1, 0)
		note := "stripe"
		if subscriptionID != "" {
			note = "stripe:" + subscriptionID
		}
		// Idempotent : Stripe rejoue les webhooks, la période payée ne doit
		// pas s'allonger à chaque rejeu.
		_, err := subscriptions.EnsurePlanGrant(ctx, s.pool, subscriptions.SubjectUser, userID,
			subscriptions.PlanPlus, now, endsAt, "stripe", note, now)
		return err

	case "publication":
		creatorRef := stringVal(metadata["creatorId"])
		email := stringVal(obj["customer_email"])
		if email == "" {
			email = stringVal(metadata["subscriberEmail"])
		}
		if email == "" {
			if details, ok := obj["customer_details"].(map[string]any); ok {
				email = stringVal(details["email"])
			}
		}
		if creatorRef == "" || email == "" {
			return nil
		}
		publisherID, ok, err := s.publisherIDForActiveEvent(ctx, creatorRef, "checkout.session.completed")
		if err != nil || !ok {
			return err
		}
		// LTV et crédit du créateur sont comptabilisés UNE seule fois, par
		// invoice.payment_succeeded : la session Checkout et la première
		// facture arrivent toutes deux pour le premier paiement. Ici on pose
		// seulement le droit (Subscriber premium) sans montant.
		if _, err := s.q.UpsertSubscriberPayment(ctx, db.UpsertSubscriberPaymentParams{
			Email: email, PublisherId: publisherID, LtvCents: 0,
		}); err != nil {
			return fmt.Errorf("upsert subscriber: %w", err)
		}
		// Les ids Stripe ne sont pas des miroirs de droit (isPremium est
		// déjà posé par l'upsert) : ils servent au portail et au prochain
		// `customer.subscription.*`.
		_, err = s.pool.Exec(ctx, `
			UPDATE "Subscriber"
			SET "stripeCustomerId" = NULLIF($3, ''),
			    "stripeSubscriptionId" = NULLIF($4, ''),
			    "tierId" = NULLIF($5, ''),
			    "updatedAt" = now()
			WHERE "publisherId" = $1 AND email = $2`,
			publisherID, email, customerID, subscriptionID, stringVal(metadata["tierId"]))
		return err
	}
	return nil
}

// handleSubscriptionUpdated aligne l'accès sur le statut Stripe (renouvelé,
// impayé, annulé). Le lien se fait par l'id d'abonnement, pas par metadata :
// les événements de cycle de vie n'ont pas toujours le contexte de la session.
func (s *StripeWorker) handleSubscriptionUpdated(ctx context.Context, data map[string]any) error {
	obj := stripeObject(data)
	metadata := eventMetadata(obj)
	// Les renouvellements rafraîchissent aussi le lien client (metadata portée
	// par l'abonnement depuis Checkout).
	s.rememberCustomer(ctx, metadata, stringVal(obj["customer"]))

	subscriptionID := stringVal(obj["id"])
	if subscriptionID == "" {
		return nil
	}
	status := strings.ToLower(stringVal(obj["status"]))
	active := status == "active" || status == "trialing"

	// Bundle Plus : chaque renouvellement (ou changement de période) étend le
	// droit jusqu'à `current_period_end`. Sans ça, Plus expirait au bout d'un
	// mois malgré le paiement. Un abonnement devenu inactif (impayé, annulé,
	// en pause) coupe immédiatement le droit.
	if stringVal(metadata["plan"]) == "plus" {
		userID := stringVal(metadata["userId"])
		if active && userID != "" {
			now := time.Now().UTC()
			endsAt := periodEnd(obj, now)
			note := "stripe"
			if subscriptionID != "" {
				note = "stripe:" + subscriptionID
			}
			if _, err := subscriptions.ExtendPlanGrant(ctx, s.pool, subscriptions.SubjectUser, userID,
				subscriptions.PlanPlus, endsAt, "stripe", note, now); err != nil {
				return err
			}
		} else if !active {
			if err := s.endStripeGrants(ctx, userID, subscriptionID); err != nil {
				return err
			}
		}
	}
	_, err := s.pool.Exec(ctx, `
		UPDATE "Subscriber"
		SET "isPremium" = $2,
		    "isActive" = $2,
		    status = CASE WHEN $2 THEN 'ACTIVE'::"SubscriptionStatus" ELSE 'CANCELED'::"SubscriptionStatus" END,
		    "updatedAt" = now()
		WHERE "stripeSubscriptionId" = $1`, subscriptionID, active)
	return err
}

// subscriberForSubscription retrouve le lecteur abonné par l'id d'abonnement
// Stripe : les factures n'ont pas toujours l'email ni les metadata à leur
// racine, et l'id d'abonnement est la clé stable posée au Checkout.
func (s *StripeWorker) subscriberForSubscription(ctx context.Context, subscriptionID string) (publisherID, email string, ok bool, err error) {
	if subscriptionID == "" {
		return "", "", false, nil
	}
	err = s.pool.QueryRow(ctx, `
		SELECT "publisherId", email FROM "Subscriber"
		WHERE "stripeSubscriptionId" = $1
		ORDER BY "updatedAt" DESC LIMIT 1`, subscriptionID).Scan(&publisherID, &email)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", "", false, nil
	}
	if err != nil {
		return "", "", false, err
	}
	return publisherID, email, true, nil
}

func (s *StripeWorker) handlePaymentSucceeded(ctx context.Context, eventID string, data map[string]any) error {
	data = stripeObject(data)
	metadata := eventMetadata(data)
	creatorRef, _ := metadata["creatorId"].(string)
	email := stringVal(data["customer_email"])
	if email == "" {
		email, _ = metadata["subscriberEmail"].(string)
	}
	subscriptionID := stringVal(data["subscription"])

	var publisherID string
	if creatorRef != "" && email != "" {
		resolved, found, err := s.publisherIDForActiveEvent(ctx, creatorRef, "invoice.payment_succeeded")
		if err != nil {
			return err
		}
		if !found {
			return nil
		}
		publisherID = resolved
	} else {
		foundPub, foundEmail, ok, err := s.subscriberForSubscription(ctx, subscriptionID)
		if err != nil {
			return err
		}
		if !ok {
			log.Printf("[stripe] payment_succeeded sans metadata: %v", metadata)
			return nil
		}
		publisherID, email = foundPub, foundEmail
	}

	amountPaid := intVal(data["amount_paid"])
	if amountPaid <= 0 {
		return nil
	}

	ownerID, err := s.resolveOwner(ctx, publisherID)
	if err != nil {
		return err
	}
	if ownerID == "" {
		log.Printf("[stripe] aucun propriétaire à créditer pour la publication %s", publisherID)
	}
	paidAt := time.Now().UTC()
	if ts := intVal(data["created"]); ts > 0 {
		paidAt = time.Unix(int64(ts), 0).UTC()
	}
	feePercent := billing.CommissionPercent(subscriptions.HasPro(ctx, s.pool, publisherID, time.Now()))
	invoiceID := stringVal(data["id"])
	paymentID := invoiceID
	if paymentID == "" {
		paymentID = "evt:" + eventID
	}
	_, err = billing.NewLedger(s.pool).ApplyPayment(ctx, billing.PaymentInput{
		ID:              paymentID,
		InvoiceID:       invoiceID,
		ChargeID:        stringVal(data["charge"]),
		PaymentIntentID: stringVal(data["payment_intent"]),
		SubscriptionID:  subscriptionID,
		CustomerID:      stringVal(data["customer"]),
		Email:           email,
		PublisherID:     publisherID,
		OwnerID:         ownerID,
		ReaderUserID:    stringVal(metadata["userId"]),
		TierID:          stringVal(metadata["tierId"]),
		AmountCents:     amountPaid,
		Currency:        stringVal(data["currency"]),
		FeePercent:      feePercent,
		PaidAt:          paidAt,
	})
	if err != nil {
		return fmt.Errorf("comptabilité paiement: %w", err)
	}
	return nil
}

// creditOwner calcule la commission et crédite le wallet du propriétaire.
// Conservé pour les appels historiques et les tests d'audit ; les paiements
// Stripe passent par Ledger.ApplyPayment, qui écrit solde et mouvement dans
// la même transaction.
func (s *StripeWorker) creditOwner(ctx context.Context, publisherID string, amountPaidCents int) error {
	ownerID, err := s.resolveOwner(ctx, publisherID)
	if err != nil {
		return err
	}
	if ownerID == "" {
		log.Printf("[stripe] aucun propriétaire à créditer pour la publication %s", publisherID)
		return nil
	}
	ownerUUID := toUUID(ownerID)
	if !ownerUUID.Valid {
		return fmt.Errorf("propriétaire %q: identifiant invalide", ownerID)
	}
	feePercent := billing.CommissionPercent(subscriptions.HasPro(ctx, s.pool, publisherID, time.Now()))
	fee := int64(amountPaidCents) * int64(feePercent) / 100
	credit := int(amountPaidCents) - int(fee)
	if err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.q.WithTx(tx)
		if err := q.IncrementWalletBalance(ctx, db.IncrementWalletBalanceParams{
			ID: ownerID, WalletBalanceCents: int32(credit),
		}); err != nil {
			return err
		}
		_, err := q.CreateWalletTransaction(ctx, db.CreateWalletTransactionParams{
			UserId: ownerUUID, AmountCents: int32(credit), Type: "DEPOSIT",
		})
		return err
	}); err != nil {
		return err
	}
	log.Printf("[stripe] créateur %s crédité de %d€ (frais %d€)", ownerID, credit/100, int(fee)/100)
	return nil
}

// handleChargeRefunded reconnaît un remboursement déclenché depuis Stripe.
// Chaque remboursement listé est journalisé par son id Stripe (idempotent) ;
// sans liste détaillée, on applique le delta du total remboursé.
func (s *StripeWorker) handleChargeRefunded(ctx context.Context, data map[string]any) error {
	obj := stripeObject(data)
	chargeID := stringVal(obj["id"])
	paymentIntentID := stringVal(obj["payment_intent"])
	ledger := billing.NewLedger(s.pool)
	if refunds, ok := obj["refunds"].(map[string]any); ok {
		if items, ok := refunds["data"].([]any); ok && len(items) > 0 {
			for _, raw := range items {
				r, ok := raw.(map[string]any)
				if !ok {
					continue
				}
				status := strings.ToLower(stringVal(r["status"]))
				if status == "failed" || status == "canceled" {
					continue
				}
				id := stringVal(r["id"])
				amount := intVal(r["amount"])
				if id == "" || amount <= 0 {
					continue
				}
				if _, err := ledger.ApplyRefund(ctx, billing.RefundInput{
					RefundID: id, ChargeID: chargeID, PaymentIntentID: paymentIntentID,
					AmountCents: amount, Reason: stringVal(r["reason"]), Source: "stripe_webhook",
				}); err != nil && !errors.Is(err, billing.ErrPaymentNotFound) {
					return fmt.Errorf("remboursement %s: %w", id, err)
				}
			}
			return nil
		}
	}
	total := intVal(obj["amount_refunded"])
	if total <= 0 {
		if refunded, _ := obj["refunded"].(bool); refunded {
			total = intVal(obj["amount"])
		}
	}
	if total <= 0 {
		return nil
	}
	if _, err := ledger.ApplyChargeRefunded(ctx, billing.ChargeRefundInput{
		ChargeID: chargeID, PaymentIntentID: paymentIntentID,
		TotalRefundedCents: total, Reason: stringVal(obj["reason"]),
	}); err != nil && !errors.Is(err, billing.ErrPaymentNotFound) {
		return fmt.Errorf("remboursement charge %s: %w", chargeID, err)
	}
	return nil
}

// handleRefundEvent traite `refund.created` / `refund.updated` (objet Refund).
func (s *StripeWorker) handleRefundEvent(ctx context.Context, data map[string]any) error {
	obj := stripeObject(data)
	status := strings.ToLower(stringVal(obj["status"]))
	if status == "failed" || status == "canceled" {
		return nil
	}
	refundID := stringVal(obj["id"])
	amount := intVal(obj["amount"])
	if refundID == "" || amount <= 0 {
		return nil
	}
	_, err := billing.NewLedger(s.pool).ApplyRefund(ctx, billing.RefundInput{
		RefundID:        refundID,
		ChargeID:        stringVal(obj["charge"]),
		PaymentIntentID: stringVal(obj["payment_intent"]),
		AmountCents:     amount,
		Reason:          stringVal(obj["reason"]),
		Source:          "stripe_webhook",
	})
	if err != nil && !errors.Is(err, billing.ErrPaymentNotFound) {
		return fmt.Errorf("remboursement %s: %w", refundID, err)
	}
	return nil
}

func (s *StripeWorker) handleSubscriptionDeleted(ctx context.Context, data map[string]any) error {
	data = stripeObject(data)
	metadata := eventMetadata(data)
	subscriptionID := stringVal(data["id"])
	creatorRef, _ := metadata["creatorId"].(string)
	email, _ := metadata["subscriberEmail"].(string)
	plan := stringVal(metadata["plan"])

	// Bundle Plus (et tout octroi Stripe) : la fin d'abonnement coupe le droit.
	if err := s.endStripeGrants(ctx, stringVal(metadata["userId"]), subscriptionID); err != nil {
		return err
	}
	if plan == "plus" && creatorRef == "" {
		return nil
	}

	if creatorRef != "" && email != "" {
		publisherID, ok, err := s.publisherIDForActiveEvent(ctx, creatorRef, "customer.subscription.deleted")
		if err != nil || !ok {
			return err
		}
		return s.q.SetSubscriberPremiumStatus(ctx, db.SetSubscriberPremiumStatusParams{
			PublisherId: publisherID, Email: email, IsActive: false, Status: db.SubscriptionStatusCANCELED,
		})
	}
	// Repli : metadata absente sur l'abonnement (anciens abonnements ou
	// événements sans contexte de session) → l'id d'abonnement suffit.
	if subscriptionID == "" {
		return nil
	}
	_, err := s.pool.Exec(ctx, `
		UPDATE "Subscriber"
		SET "isPremium" = false, "isActive" = false,
		    status = 'CANCELED'::"SubscriptionStatus", "updatedAt" = now()
		WHERE "stripeSubscriptionId" = $1`, subscriptionID)
	return err
}

func (s *StripeWorker) handlePaymentFailed(ctx context.Context, data map[string]any) error {
	data = stripeObject(data)
	metadata := eventMetadata(data)
	creatorRef, _ := metadata["creatorId"].(string)
	email := stringVal(data["customer_email"])
	if email == "" {
		email, _ = metadata["subscriberEmail"].(string)
	}
	subscriptionID := stringVal(data["subscription"])
	if creatorRef == "" || email == "" {
		if subscriptionID == "" {
			return nil
		}
		_, err := s.pool.Exec(ctx, `
			UPDATE "Subscriber"
			SET "isPremium" = false, "isActive" = false,
			    status = 'PAST_DUE'::"SubscriptionStatus", "updatedAt" = now()
			WHERE "stripeSubscriptionId" = $1`, subscriptionID)
		return err
	}
	publisherID, ok, err := s.publisherIDForActiveEvent(ctx, creatorRef, "invoice.payment_failed")
	if err != nil || !ok {
		return err
	}
	return s.q.SetSubscriberPremiumStatus(ctx, db.SetSubscriberPremiumStatusParams{
		PublisherId: publisherID, Email: email, IsActive: false, Status: db.SubscriptionStatusPASTDUE,
	})
}

// periodEnd lit `current_period_end` (secondes Unix). Absent/illisible :
// un mois à partir de maintenant (jamais un droit sans fin par accident).
func periodEnd(obj map[string]any, now time.Time) time.Time {
	if ts := intVal(obj["current_period_end"]); ts > 0 {
		return time.Unix(int64(ts), 0).UTC()
	}
	return now.AddDate(0, 1, 0)
}

// rememberCustomer écrit `User.stripeCustomerId`. Best-effort : si la
// migration 00091 n'est pas encore appliquée, le droit a déjà été accordé et
// on ne doit PAS faire échouer l'événement (asynq le rejouerait en boucle).
func (s *StripeWorker) rememberCustomer(ctx context.Context, metadata map[string]any, customerID string) {
	if customerID == "" {
		return
	}
	userID := stringVal(metadata["userId"])
	if userID == "" {
		return
	}
	if _, err := s.pool.Exec(ctx, `
		UPDATE "User" SET "stripeCustomerId" = $2, "updatedAt" = now()
		WHERE id = $1::uuid`, userID, customerID); err != nil {
		log.Printf("[stripe] lien client utilisateur non enregistré: %v", err)
	}
}

func stringVal(v any) string {
	if s, ok := v.(string); ok {
		return s
	}
	return ""
}

func toUUID(id string) pgtype.UUID {
	u := pgtype.UUID{}
	_ = u.Scan(id)
	return u
}

func intVal(v any) int {
	switch n := v.(type) {
	case float64:
		return int(n)
	case int:
		return n
	case int64:
		return int(n)
	}
	return 0
}

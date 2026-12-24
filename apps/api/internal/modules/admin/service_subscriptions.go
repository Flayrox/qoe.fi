package admin

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/qoefi/api/internal/adminauthz"
	"github.com/qoefi/api/internal/subscriptions"
)

// errDisputeNotFound : litige Stripe inconnu (mappé 404).
var errDisputeNotFound = errors.New("litige Stripe introuvable")

// AccountSearchResult est un compte proposé par la recherche d'octroi.
type AccountSearchResult struct {
	ID        string  `json:"id"`
	Email     string  `json:"email"`
	Name      *string `json:"name"`
	Username  *string `json:"username"`
	Role      string  `json:"role"`
	CreatedAt string  `json:"createdAt"`
}

// SearchAccounts cherche un compte par email, nom, pseudo ou identifiant.
// Vide ou moins de 2 caractères : liste vide (pas de dump de comptes).
func (s *Service) SearchAccounts(ctx context.Context, userID, query string, limit int) ([]AccountSearchResult, error) {
	if err := s.checkSuperadmin(ctx, userID); err != nil {
		return nil, err
	}
	q := strings.TrimSpace(query)
	if len([]rune(q)) < 2 || s.pool == nil {
		return []AccountSearchResult{}, nil
	}
	if limit <= 0 || limit > 20 {
		limit = 10
	}
	rows, err := s.pool.Query(ctx, `
		SELECT id::text, email, name, username, role, "createdAt"
		  FROM "User"
		 WHERE email ILIKE '%' || $1 || '%'
		    OR COALESCE(name, '') ILIKE '%' || $1 || '%'
		    OR COALESCE(username, '') ILIKE '%' || $1 || '%'
		    OR id::text = $1
		 ORDER BY "createdAt" DESC
		 LIMIT $2`, q, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []AccountSearchResult{}
	for rows.Next() {
		var item AccountSearchResult
		var createdAt time.Time
		if err := rows.Scan(&item.ID, &item.Email, &item.Name, &item.Username, &item.Role, &createdAt); err != nil {
			return nil, err
		}
		item.CreatedAt = createdAt.UTC().Format(time.RFC3339)
		out = append(out, item)
	}
	return out, rows.Err()
}

// grantStateSnapshot photographie les octrois du sujet pour un plan, pour le
// diff avant/après du journal d'audit.
func (s *Service) grantStateSnapshot(ctx context.Context, subjectType, subjectID, plan string) ([]subscriptions.Grant, error) {
	if s.pool == nil {
		return []subscriptions.Grant{}, nil
	}
	all, err := subscriptions.ListGrants(ctx, s.pool, subjectType, subjectID, false, 100, time.Now())
	if err != nil {
		return nil, err
	}
	out := make([]subscriptions.Grant, 0, len(all))
	for _, g := range all {
		if g.Plan == plan {
			out = append(out, g)
		}
	}
	return out, nil
}

// logSubscriptionAudit écrit une ligne d'audit avec capacité, motif et diff
// avant/après (colonnes 00057). Best-effort mais jamais silencieux.
func (s *Service) logSubscriptionAudit(ctx context.Context, actorID, action, targetType, targetID, capability, reason string, before, after any) {
	if s == nil || s.pool == nil {
		return
	}
	var actorUUID pgtype.UUID
	if err := actorUUID.Scan(actorID); err != nil {
		return
	}
	metadata, err := json.Marshal(map[string]any{"reason": reason})
	if err != nil {
		return
	}
	beforeRaw := marshalOrNil(before)
	afterRaw := marshalOrNil(after)
	var target pgtype.Text
	if targetID != "" {
		_ = target.Scan(targetID)
	}
	if _, err := s.pool.Exec(ctx, `
		INSERT INTO "AdminAuditLog"
		    ("id", "actorId", "action", "targetType", "targetId", "metadata",
		     "capability", "reason", "before", "after")
		VALUES (gen_random_uuid()::text, $1::uuid, $2, $3, $4, $5,
		        NULLIF($6, ''), NULLIF($7, ''), $8, $9)`,
		actorUUID, action, targetType, target, string(metadata),
		capability, reason, nullableJSON(beforeRaw), nullableJSON(afterRaw)); err != nil {
		log.Printf("[admin-subscription-audit] %s : %v", action, err)
	}
}

// ── Contestations de paiement Stripe (chargebacks) ────────────────────────

// DisputeUsageProof résume l'usage du compte (historique lisible pour la preuve).
type DisputeUsageProof struct {
	ReadingSessions int     `json:"readingSessions"`
	Likes           int     `json:"likes"`
	Bookmarks       int     `json:"bookmarks"`
	Highlights      int     `json:"highlights"`
	LastActivityAt  *string `json:"lastActivityAt"`
}

// DisputeProof regroupe les éléments à fournir à Stripe : rien n'est envoyé
// automatiquement, la console les affiche et permet de copier le dossier.
type DisputeProof struct {
	AccountEmail     string                `json:"accountEmail"`
	AccountCreatedAt *string               `json:"accountCreatedAt"`
	UserID           *string               `json:"userId"`
	StripeCustomerID string                `json:"stripeCustomerId"`
	Grants           []subscriptions.Grant `json:"grants"`
	Subscriptions    []DisputeSubProof     `json:"subscriptions"`
	Usage            DisputeUsageProof     `json:"usage"`
	PreparedAt       string                `json:"preparedAt"`
}

// DisputeSubProof est un abonnement lecteur lié au litige (par email/client).
type DisputeSubProof struct {
	PublisherID string `json:"publisherId"`
	Status      string `json:"status"`
	IsActive    bool   `json:"isActive"`
	LtvCents    int    `json:"ltvCents"`
}

// StripeDispute est un litige Stripe suivi par la console.
type StripeDispute struct {
	ID             string        `json:"id"`
	ChargeID       string        `json:"chargeId"`
	CustomerID     string        `json:"customerId"`
	UserID         *string       `json:"userId"`
	Email          string        `json:"email"`
	AmountCents    int           `json:"amountCents"`
	Currency       string        `json:"currency"`
	Reason         string        `json:"reason"`
	Status         string        `json:"status"`
	OpenedAt       string        `json:"openedAt"`
	EvidenceDueBy  *string       `json:"evidenceDueBy"`
	ResolvedAt     *string       `json:"resolvedAt"`
	ResolvedBy     *string       `json:"resolvedBy"`
	ResolutionNote string        `json:"resolutionNote"`
	CreatedAt      string        `json:"createdAt"`
	UpdatedAt      string        `json:"updatedAt"`
	Proof          *DisputeProof `json:"proof"`
}

// ListStripeDisputes liste les litiges (non réglés d'abord, puis plus récents)
// avec leur dossier de preuve reconstruit à la lecture.
func (s *Service) ListStripeDisputes(ctx context.Context, userID string, limit int) ([]StripeDispute, error) {
	if err := s.checkSuperadmin(ctx, userID); err != nil {
		return nil, err
	}
	if s.pool == nil {
		return []StripeDispute{}, nil
	}
	if limit <= 0 || limit > 200 {
		limit = 100
	}
	rows, err := s.pool.Query(ctx, `
		SELECT "id", "chargeId", "customerId", "userId"::text, "email",
		       "amountCents", "currency", "reason", "status", "openedAt",
		       "evidenceDueBy", "resolvedAt", "resolvedBy"::text,
		       "resolutionNote", "createdAt", "updatedAt"
		  FROM "StripeDispute"
		 ORDER BY ("resolvedAt" IS NULL) DESC, "openedAt" DESC, "id" DESC
		 LIMIT $1`, limit)
	if err != nil {
		return nil, err
	}
	out := []StripeDispute{}
	for rows.Next() {
		item, err := scanDispute(rows)
		if err != nil {
			rows.Close()
			return nil, err
		}
		out = append(out, item)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, err
	}
	for i := range out {
		proof, err := s.buildDisputeProof(ctx, out[i])
		if err != nil {
			return nil, err
		}
		out[i].Proof = proof
	}
	return out, nil
}

// ResolveStripeDispute marque un litige comme réglé (suivi humain, audité).
func (s *Service) ResolveStripeDispute(ctx context.Context, staffID, id, note string) (StripeDispute, error) {
	if err := s.checkSuperadmin(ctx, staffID); err != nil {
		return StripeDispute{}, err
	}
	if s.pool == nil {
		return StripeDispute{}, errDisputeNotFound
	}
	id = strings.TrimSpace(id)
	note = strings.TrimSpace(note)
	before, err := s.getDispute(ctx, id)
	if err != nil {
		return StripeDispute{}, err
	}
	now := time.Now().UTC()
	if _, err := s.pool.Exec(ctx, `
		UPDATE "StripeDispute"
		   SET "resolvedAt" = COALESCE("resolvedAt", $2::timestamp),
		       "resolvedBy" = COALESCE("resolvedBy", NULLIF($3, '')::uuid),
		       "resolutionNote" = CASE WHEN $4 <> '' THEN $4 ELSE "resolutionNote" END,
		       "updatedAt" = $2::timestamp
		 WHERE "id" = $1`, id, now, staffID, note); err != nil {
		return StripeDispute{}, err
	}
	after, err := s.getDispute(ctx, id)
	if err != nil {
		return StripeDispute{}, err
	}
	s.logSubscriptionAudit(ctx, staffID, "payment.dispute.resolve", "stripe_dispute", id,
		string(adminauthz.SubscriptionsWrite), note,
		map[string]any{"status": before.Status, "resolvedAt": before.ResolvedAt},
		map[string]any{"status": after.Status, "resolvedAt": after.ResolvedAt, "resolvedBy": after.ResolvedBy, "resolutionNote": after.ResolutionNote})
	proof, err := s.buildDisputeProof(ctx, after)
	if err != nil {
		return StripeDispute{}, err
	}
	after.Proof = proof
	return after, nil
}

func (s *Service) getDispute(ctx context.Context, id string) (StripeDispute, error) {
	row := s.pool.QueryRow(ctx, `
		SELECT "id", "chargeId", "customerId", "userId"::text, "email",
		       "amountCents", "currency", "reason", "status", "openedAt",
		       "evidenceDueBy", "resolvedAt", "resolvedBy"::text,
		       "resolutionNote", "createdAt", "updatedAt"
		  FROM "StripeDispute" WHERE "id" = $1`, id)
	item, err := scanDispute(row)
	if errors.Is(err, pgx.ErrNoRows) {
		return StripeDispute{}, errDisputeNotFound
	}
	return item, err
}

func scanDispute(row interface{ Scan(dest ...any) error }) (StripeDispute, error) {
	var (
		d             StripeDispute
		userID        *string
		openedAt      time.Time
		evidenceDueBy *time.Time
		resolvedAt    *time.Time
		resolvedBy    *string
		createdAt     time.Time
		updatedAt     time.Time
	)
	if err := row.Scan(&d.ID, &d.ChargeID, &d.CustomerID, &userID, &d.Email,
		&d.AmountCents, &d.Currency, &d.Reason, &d.Status, &openedAt,
		&evidenceDueBy, &resolvedAt, &resolvedBy,
		&d.ResolutionNote, &createdAt, &updatedAt); err != nil {
		return StripeDispute{}, err
	}
	d.UserID = userID
	d.OpenedAt = openedAt.UTC().Format(time.RFC3339)
	if evidenceDueBy != nil {
		v := evidenceDueBy.UTC().Format(time.RFC3339)
		d.EvidenceDueBy = &v
	}
	if resolvedAt != nil {
		v := resolvedAt.UTC().Format(time.RFC3339)
		d.ResolvedAt = &v
	}
	d.ResolvedBy = resolvedBy
	d.CreatedAt = createdAt.UTC().Format(time.RFC3339)
	d.UpdatedAt = updatedAt.UTC().Format(time.RFC3339)
	return d, nil
}

// buildDisputeProof assemble la preuve à partir des données du compte :
// dates, email, octrois, abonnements et compteurs d'usage. Aucun appel Stripe.
func (s *Service) buildDisputeProof(ctx context.Context, d StripeDispute) (*DisputeProof, error) {
	proof := &DisputeProof{
		AccountEmail:  d.Email,
		UserID:        d.UserID,
		Grants:        []subscriptions.Grant{},
		Subscriptions: []DisputeSubProof{},
		PreparedAt:    time.Now().UTC().Format(time.RFC3339),
	}
	if d.UserID == nil || *d.UserID == "" {
		return proof, nil
	}
	uid := *d.UserID
	var (
		email     string
		createdAt time.Time
		customer  *string
	)
	err := s.pool.QueryRow(ctx, `
		SELECT email, "createdAt", "stripeCustomerId" FROM "User" WHERE id = $1::uuid`, uid).
		Scan(&email, &createdAt, &customer)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return nil, fmt.Errorf("preuve compte: %w", err)
	}
	if err == nil {
		proof.AccountEmail = email
		ts := createdAt.UTC().Format(time.RFC3339)
		proof.AccountCreatedAt = &ts
		if customer != nil {
			proof.StripeCustomerID = *customer
		}
	}
	grants, err := subscriptions.ListGrants(ctx, s.pool, subscriptions.SubjectUser, uid, false, 50, time.Now())
	if err != nil {
		return nil, fmt.Errorf("preuve octrois: %w", err)
	}
	proof.Grants = grants

	rows, err := s.pool.Query(ctx, `
		SELECT "publisherId", status::text, "isActive", "ltvCents"
		  FROM "Subscriber"
		 WHERE email = $1 OR ($2 <> '' AND "stripeCustomerId" = $2)
		 ORDER BY "updatedAt" DESC LIMIT 50`, proof.AccountEmail, proof.StripeCustomerID)
	if err != nil {
		return nil, fmt.Errorf("preuve abonnements: %w", err)
	}
	for rows.Next() {
		var sub DisputeSubProof
		if err := rows.Scan(&sub.PublisherID, &sub.Status, &sub.IsActive, &sub.LtvCents); err != nil {
			rows.Close()
			return nil, err
		}
		proof.Subscriptions = append(proof.Subscriptions, sub)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, err
	}

	var last *time.Time
	if err := s.pool.QueryRow(ctx, `
		SELECT
		  (SELECT COUNT(*) FROM "ReadingSession" WHERE "userId" = $1::uuid),
		  (SELECT COUNT(*) FROM "Like" WHERE "userId" = $1::uuid),
		  (SELECT COUNT(*) FROM "Bookmark" WHERE "readerId" = $1::uuid),
		  (SELECT COUNT(*) FROM "Highlight" WHERE "readerId" = $1::uuid),
		  (SELECT MAX("createdAt") FROM "ReadingSession" WHERE "userId" = $1::uuid)
		`, uid).Scan(&proof.Usage.ReadingSessions, &proof.Usage.Likes,
		&proof.Usage.Bookmarks, &proof.Usage.Highlights, &last); err != nil {
		return nil, fmt.Errorf("preuve usage: %w", err)
	}
	if last != nil {
		v := last.UTC().Format(time.RFC3339)
		proof.Usage.LastActivityAt = &v
	}
	return proof, nil
}

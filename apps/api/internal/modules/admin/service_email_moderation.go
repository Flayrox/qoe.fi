package admin

// =====================================================================
// 🛡️ Modération e-mail (admin/support) : coupe-feu par publication, revue
//    de la première newsletter, plafonds, liste d'exclusion, réglages en
//    base et journal des décisions. Aucun seuil n'est codé en dur : tout
//    est lu/écrit dans EmailPolicySetting et PublisherEmailPolicy.
// =====================================================================

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/qoefi/api/internal/emailpolicy"
	"github.com/qoefi/api/internal/queue"
)

var (
	// errEmailModerationBadInput : entrée de modération invalide.
	errEmailModerationBadInput = errors.New("données de modération e-mail invalides")
	// errEmailModerationNotFound : publication ou newsletter introuvable.
	errEmailModerationNotFound = errors.New("ressource e-mail introuvable")
)

// EmailPublisherState résume l'état e-mail d'une publication pour l'admin.
type EmailPublisherState struct {
	PublisherID        string  `json:"publisherId"`
	Name               string  `json:"name"`
	Slug               string  `json:"slug"`
	BulkEnabled        bool    `json:"bulkEnabled"`
	Suspended          bool    `json:"suspended"`
	SuspendedReason    string  `json:"suspendedReason,omitempty"`
	SuspendedAt        string  `json:"suspendedAt,omitempty"`
	RequiresReview     bool    `json:"requiresReview"`
	Trusted            bool    `json:"trusted"`
	DailyCapOverride   *int    `json:"dailyCapOverride,omitempty"`
	CampaignCapOverride *int   `json:"campaignCapOverride,omitempty"`
	DailyCap           int     `json:"dailyCap"`
	CampaignCap        int     `json:"campaignCap"`
	SentToday          int64   `json:"sentToday"`
	Sent30d            int64   `json:"sent30d"`
	Subscribers        int64   `json:"subscribers"`
	HardBounces        int64   `json:"hardBounces"`
	SoftBounces        int64   `json:"softBounces"`
	Complaints         int64   `json:"complaints"`
	PendingReviews     int64   `json:"pendingReviews"`
}

// EmailPublisherPolicyInput est le corps de PATCH /v1/admin/email/publishers/{id}.
type EmailPublisherPolicyInput struct {
	BulkEnabled         *bool  `json:"bulkEnabled"`
	Suspended           *bool  `json:"suspended"`
	SuspendedReason     string `json:"suspendedReason"`
	RequiresReview      *bool  `json:"requiresReview"`
	Trusted             *bool  `json:"trusted"`
	DailyCapOverride    *int   `json:"dailyCapOverride"`
	CampaignCapOverride *int   `json:"campaignCapOverride"`
	Reason              string `json:"reason"`
}

// PendingNewsletterReview est une newsletter en attente de revue humaine.
type PendingNewsletterReview struct {
	ID             string `json:"id"`
	PublisherID    string `json:"publisherId"`
	PublisherName  string `json:"publisherName"`
	PublisherSlug  string `json:"publisherSlug"`
	Subject        string `json:"subject"`
	Status         string `json:"status"`
	ReviewStatus   string `json:"reviewStatus"`
	ReviewNote     string `json:"reviewNote,omitempty"`
	ReviewerID     string `json:"reviewedBy,omitempty"`
	ReviewedAt     string `json:"reviewedAt,omitempty"`
	CreatedAt      string `json:"createdAt"`
}

// EmailReviewInput est le corps de POST /v1/admin/email/issues/{id}/review.
type EmailReviewInput struct {
	Approve bool   `json:"approve"`
	Note    string `json:"note"`
}

// EmailModerationLogEntry est une entrée du journal des décisions e-mail.
type EmailModerationLogEntry struct {
	ID          string         `json:"id"`
	PublisherID string         `json:"publisherId,omitempty"`
	ActorID     string         `json:"actorId,omitempty"`
	Action      string         `json:"action"`
	Detail      map[string]any `json:"detail,omitempty"`
	CreatedAt   string         `json:"createdAt"`
}

// EmailExclusionInput est le corps de POST /v1/admin/email/exclusions.
type EmailExclusionInput struct {
	Email       string `json:"email"`
	Scope       string `json:"scope"` // global | publisher
	PublisherID string `json:"publisherId"`
	Reason      string `json:"reason"`
}

// logEmailModeration écrit le journal dédié (append-only) et l'audit admin.
func (s *Service) logEmailModeration(ctx context.Context, actorID, publisherID, action string, detail map[string]any) {
	if s == nil || s.pool == nil {
		return
	}
	raw, err := json.Marshal(detail)
	if err != nil {
		raw = []byte("{}")
	}
	if _, err := s.pool.Exec(ctx, `
		INSERT INTO "EmailModerationLog" ("id", "publisherId", "actorId", "action", "detail")
		VALUES ($1, NULLIF($2, ''), NULLIF($3, ''), $4, $5::jsonb)`,
		uuid.NewString(), publisherID, actorID, action, string(raw)); err != nil {
		_ = err
	}
	s.logAudit(ctx, actorID, "email.moderation."+action, "publisher", publisherID, detail)
}

// ListEmailPublishers liste les publications avec leur état et statistiques
// e-mail (plafonds effectifs, envois du jour/30 jours, rebonds, plaintes).
func (s *Service) ListEmailPublishers(ctx context.Context, q string) ([]EmailPublisherState, error) {
	if _, err := s.requirePool(); err != nil {
		return nil, err
	}
	q = strings.ToLower(strings.TrimSpace(q))
	rows, err := s.pool.Query(ctx, `
		SELECT p.id, p.name, p.slug, p."createdAt",
		       COALESCE(pol."bulkEnabled", true), pol."suspendedAt",
		       COALESCE(pol."suspendedReason", ''),
		       COALESCE(pol."requiresReview", true),
		       COALESCE(pol."trustedAt" IS NOT NULL, false),
		       pol."dailyCapOverride", pol."campaignCapOverride",
		       ((SELECT COUNT(*) FROM "NewsletterDelivery" d
		          JOIN "NewsletterIssue" i ON i.id = d."issueId"
		         WHERE i."publisherId" = p.id AND d.status = 'SENT'
		           AND COALESCE(d."sentAt", d."createdAt") >= date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC')
		        + (SELECT COUNT(*) FROM "ArticleReleaseDelivery" d
		          JOIN "Article" a ON a.id = d."articleId"
		         WHERE a."publisherId" = p.id AND d.status = 'SENT'
		           AND COALESCE(d."sentAt", d."createdAt") >= date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'))::bigint,
		       ((SELECT COUNT(*) FROM "NewsletterDelivery" d
		          JOIN "NewsletterIssue" i ON i.id = d."issueId"
		         WHERE i."publisherId" = p.id AND d.status = 'SENT'
		           AND COALESCE(d."sentAt", d."createdAt") >= now() - interval '30 days')
		        + (SELECT COUNT(*) FROM "ArticleReleaseDelivery" d
		          JOIN "Article" a ON a.id = d."articleId"
		         WHERE a."publisherId" = p.id AND d.status = 'SENT'
		           AND COALESCE(d."sentAt", d."createdAt") >= now() - interval '30 days'))::bigint,
		       (SELECT COUNT(*) FROM "Subscriber" sb
		         WHERE sb."publisherId" = p.id AND sb."isActive" AND sb."receiveArticles"
		           AND sb."confirmedAt" IS NOT NULL)::bigint,
		       (SELECT COUNT(*) FROM "EmailDeliverabilityEvent" e
		         WHERE e."publisherId" = p.id AND e."eventType" = 'hard_bounce'
		           AND e."occurredAt" >= now() - interval '30 days')::bigint,
		       (SELECT COUNT(*) FROM "EmailDeliverabilityEvent" e
		         WHERE e."publisherId" = p.id AND e."eventType" = 'soft_bounce'
		           AND e."occurredAt" >= now() - interval '30 days')::bigint,
		       (SELECT COUNT(*) FROM "EmailDeliverabilityEvent" e
		         WHERE e."publisherId" = p.id AND e."eventType" = 'complaint'
		           AND e."occurredAt" >= now() - interval '30 days')::bigint,
		       (SELECT COUNT(*) FROM "NewsletterIssue" i
		         WHERE i."publisherId" = p.id AND i."reviewStatus" IN ('pending', 'rejected'))::bigint
		FROM "Publisher" p
		LEFT JOIN "PublisherEmailPolicy" pol ON pol."publisherId" = p.id
		WHERE ($1 = '' OR LOWER(p.name) LIKE '%' || $1 || '%' OR LOWER(p.slug) LIKE '%' || $1 || '%')
		ORDER BY p.name ASC
		LIMIT 200`, q)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	caps := emailpolicy.Caps(ctx, s.pool)
	now := time.Now().UTC()
	out := []EmailPublisherState{}
	for rows.Next() {
		var (
			st          EmailPublisherState
			createdAt   time.Time
			suspendedAt *time.Time
			daily, camp *int
		)
		if err := rows.Scan(&st.PublisherID, &st.Name, &st.Slug, &createdAt,
			&st.BulkEnabled, &suspendedAt, &st.SuspendedReason, &st.RequiresReview, &st.Trusted,
			&daily, &camp, &st.SentToday, &st.Sent30d, &st.Subscribers,
			&st.HardBounces, &st.SoftBounces, &st.Complaints, &st.PendingReviews); err != nil {
			return nil, err
		}
		if suspendedAt != nil {
			st.Suspended = true
			st.SuspendedAt = suspendedAt.UTC().Format(time.RFC3339)
		}
		st.DailyCapOverride = daily
		st.CampaignCapOverride = camp
		rate := 0.0
		if st.Sent30d+st.HardBounces+st.Complaints > 0 {
			rate = float64(st.HardBounces+st.Complaints) / float64(st.Sent30d+st.HardBounces+st.Complaints)
		}
		st.DailyCap, st.CampaignCap = emailpolicy.EffectiveCaps(caps,
			emailpolicy.MaxAgeDaysFrom(createdAt, now), int(st.Sent30d), rate, daily, camp)
		out = append(out, st)
	}
	return out, rows.Err()
}

// UpdateEmailPublisherPolicy modifie les garde-fous d'une publication.
func (s *Service) UpdateEmailPublisherPolicy(ctx context.Context, actorID, publisherID string, in EmailPublisherPolicyInput) (EmailPublisherState, error) {
	if _, err := s.requirePool(); err != nil {
		return EmailPublisherState{}, err
	}
	// Un plafond à 0 efface la surcharge (retour au barème automatique).
	if in.DailyCapOverride != nil && *in.DailyCapOverride < 0 {
		return EmailPublisherState{}, fmt.Errorf("%w: dailyCapOverride doit être positif ou nul", errEmailModerationBadInput)
	}
	if in.CampaignCapOverride != nil && *in.CampaignCapOverride < 0 {
		return EmailPublisherState{}, fmt.Errorf("%w: campaignCapOverride doit être positif ou nul", errEmailModerationBadInput)
	}
	// Publication existante ?
	var exists bool
	if err := s.pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM "Publisher" WHERE id = $1)`, publisherID).Scan(&exists); err != nil {
		return EmailPublisherState{}, err
	}
	if !exists {
		return EmailPublisherState{}, errEmailModerationNotFound
	}
	reason := strings.TrimSpace(in.Reason)
	if in.Suspended != nil && *in.Suspended && reason == "" {
		reason = strings.TrimSpace(in.SuspendedReason)
	}
	suspendedAt := "NULL"
	if in.Suspended != nil && *in.Suspended {
		suspendedAt = "now()"
	}
	if _, err := s.pool.Exec(ctx, `
		INSERT INTO "PublisherEmailPolicy" ("publisherId") VALUES ($1)
		ON CONFLICT ("publisherId") DO NOTHING`, publisherID); err != nil {
		return EmailPublisherState{}, err
	}
	if _, err := s.pool.Exec(ctx, `
		UPDATE "PublisherEmailPolicy" SET
		  "bulkEnabled" = COALESCE($2, "bulkEnabled"),
		  "suspendedAt" = CASE WHEN $3::boolean THEN COALESCE("suspendedAt", now()) ELSE NULL END,
		  "suspendedReason" = CASE WHEN $3::boolean THEN NULLIF($4, '') ELSE NULL END,
		  "requiresReview" = COALESCE($5, "requiresReview"),
		  "trustedAt" = CASE
		      WHEN $6::boolean IS TRUE THEN COALESCE("trustedAt", now())
		      WHEN $6::boolean IS FALSE THEN NULL
		      ELSE "trustedAt" END,
		  "dailyCapOverride" = CASE WHEN $7::boolean THEN NULLIF($8, 0) ELSE "dailyCapOverride" END,
		  "campaignCapOverride" = CASE WHEN $9::boolean THEN NULLIF($10, 0) ELSE "campaignCapOverride" END,
		  "updatedAt" = now()
		WHERE "publisherId" = $1`,
		publisherID,
		in.BulkEnabled,
		in.Suspended != nil && *in.Suspended, reason,
		in.RequiresReview,
		in.Trusted,
		in.DailyCapOverride != nil, in.DailyCapOverride,
		in.CampaignCapOverride != nil, in.CampaignCapOverride,
	); err != nil {
		return EmailPublisherState{}, err
	}
	_ = suspendedAt
	detail := map[string]any{
		"reason": reason, "bulkEnabled": in.BulkEnabled, "suspended": in.Suspended,
		"requiresReview": in.RequiresReview, "trusted": in.Trusted,
		"dailyCapOverride": in.DailyCapOverride, "campaignCapOverride": in.CampaignCapOverride,
	}
	action := "policy_update"
	if in.Suspended != nil {
		if *in.Suspended {
			action = "publisher_suspended"
		} else {
			action = "publisher_unsuspended"
		}
	} else if in.BulkEnabled != nil && !*in.BulkEnabled {
		action = "sends_cut"
	} else if in.BulkEnabled != nil && *in.BulkEnabled {
		action = "sends_enabled"
	}
	s.logEmailModeration(ctx, actorID, publisherID, action, detail)

	all, err := s.ListEmailPublishers(ctx, "")
	if err != nil {
		return EmailPublisherState{}, err
	}
	for _, st := range all {
		if st.PublisherID == publisherID {
			return st, nil
		}
	}
	return EmailPublisherState{}, errEmailModerationNotFound
}

// ListPendingEmailReviews liste les newsletters en attente de revue humaine.
func (s *Service) ListPendingEmailReviews(ctx context.Context) ([]PendingNewsletterReview, error) {
	if _, err := s.requirePool(); err != nil {
		return nil, err
	}
	rows, err := s.pool.Query(ctx, `
		SELECT i.id, i."publisherId", p.name, p.slug, i.subject, i.status,
		       i."reviewStatus", COALESCE(i."reviewNote", ''), COALESCE(i."reviewedBy", ''),
		       i."reviewedAt", i."createdAt"
		FROM "NewsletterIssue" i
		JOIN "Publisher" p ON p.id = i."publisherId"
		WHERE i."reviewStatus" IN ('pending', 'rejected')
		ORDER BY i."createdAt" ASC
		LIMIT 100`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []PendingNewsletterReview{}
	for rows.Next() {
		var (
			r          PendingNewsletterReview
			reviewedAt *time.Time
			createdAt  time.Time
		)
		if err := rows.Scan(&r.ID, &r.PublisherID, &r.PublisherName, &r.PublisherSlug,
			&r.Subject, &r.Status, &r.ReviewStatus, &r.ReviewNote, &r.ReviewerID,
			&reviewedAt, &createdAt); err != nil {
			return nil, err
		}
		if reviewedAt != nil {
			r.ReviewedAt = reviewedAt.UTC().Format(time.RFC3339)
		}
		r.CreatedAt = createdAt.UTC().Format(time.RFC3339)
		out = append(out, r)
	}
	return out, rows.Err()
}

// ReviewEmailIssue valide ou refuse la première newsletter d'une publication.
// La validation n'approuve QUE cette version : toute modification du contenu
// remet l'issue en 'pending' côté créateur.
func (s *Service) ReviewEmailIssue(ctx context.Context, actorID, issueID string, in EmailReviewInput) (PendingNewsletterReview, error) {
	if _, err := s.requirePool(); err != nil {
		return PendingNewsletterReview{}, err
	}
	status := "rejected"
	if in.Approve {
		status = "approved"
	}
	note := strings.TrimSpace(in.Note)
	if len(note) > 1000 {
		note = note[:1000]
	}
	var publisherID string
	err := s.pool.QueryRow(ctx, `
		UPDATE "NewsletterIssue"
		SET "reviewStatus" = $2, "reviewNote" = NULLIF($3, ''),
		    "reviewedBy" = $4, "reviewedAt" = now(), "updatedAt" = now()
		WHERE id = $1 AND "reviewStatus" IN ('pending', 'approved', 'rejected')
		RETURNING "publisherId"`, issueID, status, note, actorID).Scan(&publisherID)
	if errors.Is(err, pgx.ErrNoRows) {
		return PendingNewsletterReview{}, errEmailModerationNotFound
	}
	if err != nil {
		return PendingNewsletterReview{}, err
	}
	// Publication de confiance : après la première validation humaine, les
	// newsletters suivantes ne repassent plus en revue (automatisation).
	if in.Approve {
		_, _ = s.pool.Exec(ctx, `
			INSERT INTO "PublisherEmailPolicy" ("publisherId", "trustedAt", "updatedAt")
			VALUES ($1, now(), now())
			ON CONFLICT ("publisherId") DO UPDATE SET
			  "trustedAt" = COALESCE("PublisherEmailPolicy"."trustedAt", now()),
			  "updatedAt" = now()`, publisherID)
	}
	action := "newsletter_rejected"
	if in.Approve {
		action = "newsletter_approved"
	}
	s.logEmailModeration(ctx, actorID, publisherID, action, map[string]any{
		"issueId": issueID, "approve": in.Approve, "note": note,
	})

	var r PendingNewsletterReview
	var reviewedAt *time.Time
	var createdAt time.Time
	err = s.pool.QueryRow(ctx, `
		SELECT i.id, i."publisherId", p.name, p.slug, i.subject, i.status,
		       i."reviewStatus", COALESCE(i."reviewNote", ''), COALESCE(i."reviewedBy", ''),
		       i."reviewedAt", i."createdAt"
		FROM "NewsletterIssue" i JOIN "Publisher" p ON p.id = i."publisherId"
		WHERE i.id = $1`, issueID).Scan(&r.ID, &r.PublisherID, &r.PublisherName, &r.PublisherSlug,
		&r.Subject, &r.Status, &r.ReviewStatus, &r.ReviewNote, &r.ReviewerID, &reviewedAt, &createdAt)
	if err != nil {
		return PendingNewsletterReview{}, err
	}
	if reviewedAt != nil {
		r.ReviewedAt = reviewedAt.UTC().Format(time.RFC3339)
	}
	r.CreatedAt = createdAt.UTC().Format(time.RFC3339)
	return r, nil
}

// AddEmailExclusion ajoute une adresse à la liste d'exclusion (globale ou
// pour une publication). Une exclusion est une opposition durable.
func (s *Service) AddEmailExclusion(ctx context.Context, actorID string, in EmailExclusionInput) (int, error) {
	if _, err := s.requirePool(); err != nil {
		return 0, err
	}
	email := strings.ToLower(strings.TrimSpace(in.Email))
	if email == "" || !strings.Contains(email, "@") || strings.ContainsAny(email, " \t\r\n") || len(email) > 254 {
		return 0, fmt.Errorf("%w: adresse e-mail invalide", errEmailModerationBadInput)
	}
	scope := strings.ToLower(strings.TrimSpace(in.Scope))
	if scope == "" {
		scope = "publisher"
	}
	if scope != "global" && scope != "publisher" {
		return 0, fmt.Errorf("%w: scope attendu global ou publisher", errEmailModerationBadInput)
	}
	publisherID := strings.TrimSpace(in.PublisherID)
	if scope == "publisher" && publisherID == "" {
		return 0, fmt.Errorf("%w: publisherId requis pour une exclusion de publication", errEmailModerationBadInput)
	}
	reason := strings.TrimSpace(in.Reason)
	if reason == "" {
		reason = "exclusion staff"
	}
	if len(reason) > 500 {
		reason = reason[:500]
	}
	var pubArg any
	if scope == "publisher" {
		pubArg = publisherID
	}
	tag, err := s.pool.Exec(ctx, `
		INSERT INTO "EmailSuppression" ("id", email, scope, "publisherId", reason, source)
		VALUES ($1, $2, $3, $4, 'staff_exclusion', 'admin_exclusion')
		ON CONFLICT DO NOTHING`, uuid.NewString(), email, scope, pubArg)
	if err != nil {
		return 0, err
	}
	inserted := int(tag.RowsAffected())
	s.logEmailModeration(ctx, actorID, publisherID, "exclusion_added", map[string]any{
		"email": email, "scope": scope, "reason": reason, "inserted": inserted,
	})
	return inserted, nil
}

// ListEmailModerationLog lit le journal des décisions e-mail.
func (s *Service) ListEmailModerationLog(ctx context.Context, limit int) ([]EmailModerationLogEntry, error) {
	if _, err := s.requirePool(); err != nil {
		return nil, err
	}
	if limit <= 0 || limit > 200 {
		limit = 100
	}
	rows, err := s.pool.Query(ctx, `
		SELECT id, COALESCE("publisherId", ''), COALESCE("actorId", ''), action, detail, "createdAt"
		FROM "EmailModerationLog"
		ORDER BY "createdAt" DESC, id DESC
		LIMIT $1`, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []EmailModerationLogEntry{}
	for rows.Next() {
		var (
			e       EmailModerationLogEntry
			raw     []byte
			created time.Time
		)
		if err := rows.Scan(&e.ID, &e.PublisherID, &e.ActorID, &e.Action, &raw, &created); err != nil {
			return nil, err
		}
		if len(raw) > 0 {
			_ = json.Unmarshal(raw, &e.Detail)
		}
		e.CreatedAt = created.UTC().Format(time.RFC3339)
		out = append(out, e)
	}
	return out, rows.Err()
}

// GetEmailPolicySettings renvoie les réglages e-mail éditables (valeurs
// effectives, avec repli sur les défauts).
func (s *Service) GetEmailPolicySettings(ctx context.Context) (map[string]any, error) {
	if _, err := s.requirePool(); err != nil {
		return nil, err
	}
	return map[string]any{
		"caps":                        emailpolicy.Caps(ctx, s.pool),
		"requireFirstNewsletterApproval": emailpolicy.RequiresFirstApproval(ctx, s.pool),
		"forbiddenNames":              emailpolicy.ForbiddenNames(ctx, s.pool),
		"retention":                   emailpolicy.Retention(ctx, s.pool),
		"webhookStaleHours":           emailpolicy.WebhookStaleHours(ctx, s.pool),
	}, nil
}

// UpdateEmailPolicySettings remplace uniquement les clés fournies, après
// validation de type. Les valeurs par défaut restent le repli.
func (s *Service) UpdateEmailPolicySettings(ctx context.Context, actorID string, in map[string]json.RawMessage) (map[string]any, error) {
	if _, err := s.requirePool(); err != nil {
		return nil, err
	}
	merged := map[string]any{}
	for key, raw := range in {
		switch key {
		case emailpolicy.KeyCaps:
			var v emailpolicy.CapsPolicy
			if err := json.Unmarshal(raw, &v); err != nil || len(v.Tiers) == 0 {
				return nil, fmt.Errorf("%w: barème caps invalide", errEmailModerationBadInput)
			}
			for _, t := range v.Tiers {
				if t.DailyCap <= 0 || t.CampaignCap <= 0 || t.MaxAgeDays <= 0 {
					return nil, fmt.Errorf("%w: chaque palier exige maxAgeDays, dailyCap et campaignCap positifs", errEmailModerationBadInput)
				}
			}
			merged[key] = v
		case emailpolicy.KeyRequireFirstApproval:
			var v bool
			if err := json.Unmarshal(raw, &v); err != nil {
				return nil, fmt.Errorf("%w: requireFirstNewsletterApproval doit être un booléen", errEmailModerationBadInput)
			}
			merged[key] = v
		case emailpolicy.KeyForbiddenNames:
			var v []string
			if err := json.Unmarshal(raw, &v); err != nil {
				return nil, fmt.Errorf("%w: forbiddenNames doit être une liste de chaînes", errEmailModerationBadInput)
			}
			if len(v) > 500 {
				v = v[:500]
			}
			clean := make([]string, 0, len(v))
			for _, n := range v {
				if n = strings.TrimSpace(n); n != "" && len([]rune(n)) <= 120 {
					clean = append(clean, n)
				}
			}
			merged[key] = clean
		case emailpolicy.KeyRetention:
			var v emailpolicy.RetentionPolicy
			if err := json.Unmarshal(raw, &v); err != nil || v.EmailTracesMonths <= 0 || v.NotificationDays <= 0 {
				return nil, fmt.Errorf("%w: retention exige emailTracesMonths et notificationDays positifs", errEmailModerationBadInput)
			}
			merged[key] = v
		case emailpolicy.KeyWebhookStaleHours:
			var v int
			if err := json.Unmarshal(raw, &v); err != nil || v <= 0 {
				return nil, fmt.Errorf("%w: webhookStaleHours doit être un entier positif", errEmailModerationBadInput)
			}
			merged[key] = v
		default:
			return nil, fmt.Errorf("%w: réglage inconnu %q", errEmailModerationBadInput, key)
		}
	}
	for key, val := range merged {
		raw, err := json.Marshal(val)
		if err != nil {
			return nil, err
		}
		if _, err := s.pool.Exec(ctx, `
			INSERT INTO "EmailPolicySetting" (key, value, "updatedAt") VALUES ($1, $2::jsonb, now())
			ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, "updatedAt" = now()`,
			key, string(raw)); err != nil {
			return nil, err
		}
	}
	if len(merged) > 0 {
		s.logEmailModeration(ctx, actorID, "", "settings_updated", merged)
	}
	return s.GetEmailPolicySettings(ctx)
}

// RetryFailedEmailDeliveries remet en file les livraisons en échec
// (newsletters et parutions) et relance les issues concernées. C'est le
// bouton « relancer les ratés » de l'admin.
func (s *Service) RetryFailedEmailDeliveries(ctx context.Context, actorID, publisherID string) (map[string]any, error) {
	if _, err := s.requirePool(); err != nil {
		return nil, err
	}
	publisherID = strings.TrimSpace(publisherID)

	// Newsletters : FAILED → QUEUED pour les issues de la publication (ou toutes).
	tagN, err := s.pool.Exec(ctx, `
		UPDATE "NewsletterDelivery" d
		SET status = 'QUEUED', error = NULL, attempts = 0, "updatedAt" = now()
		FROM "NewsletterIssue" i
		WHERE d."issueId" = i.id AND d.status = 'FAILED'
		  AND ($1 = '' OR i."publisherId" = $1)`, publisherID)
	if err != nil {
		return nil, err
	}
	issueRows, err := s.pool.Query(ctx, `
		UPDATE "NewsletterIssue" i
		SET status = 'SENDING', "updatedAt" = now()
		WHERE i.status IN ('FAILED', 'SENDING', 'DRAFT')
		  AND ($1 = '' OR i."publisherId" = $1)
		  AND EXISTS (SELECT 1 FROM "NewsletterDelivery" d WHERE d."issueId" = i.id AND d.status = 'QUEUED')
		RETURNING i.id`, publisherID)
	if err != nil {
		return nil, err
	}
	var issueIDs []string
	for issueRows.Next() {
		var id string
		if err := issueRows.Scan(&id); err == nil {
			issueIDs = append(issueIDs, id)
		}
	}
	issueRows.Close()
	if s.asynq != nil {
		for _, id := range issueIDs {
			_ = queue.PublishNewsletterSendAfter(s.asynq, queue.NewsletterSendPayload{IssueID: id}, 0)
		}
	}

	// Parutions d'articles : FAILED → QUEUED puis relance.
	tagA, err := s.pool.Exec(ctx, `
		UPDATE "ArticleReleaseDelivery" d
		SET status = 'QUEUED', error = NULL, attempts = 0, "updatedAt" = now()
		WHERE d.status = 'FAILED'`)
	if err != nil {
		return nil, err
	}
	articleRows, err := s.pool.Query(ctx, `
		SELECT DISTINCT d."articleId" FROM "ArticleReleaseDelivery" d
		WHERE d.status = 'QUEUED'`, )
	if err != nil {
		return nil, err
	}
	var articleIDs []string
	for articleRows.Next() {
		var id string
		if err := articleRows.Scan(&id); err == nil {
			articleIDs = append(articleIDs, id)
		}
	}
	articleRows.Close()
	if s.asynq != nil {
		for _, id := range articleIDs {
			_ = queue.PublishArticleRelease(s.asynq, queue.ArticleReleasePayload{ArticleID: id}, 0)
		}
	}

	s.logEmailModeration(ctx, actorID, publisherID, "failed_deliveries_retried", map[string]any{
		"newsletterDeliveries": tagN.RowsAffected(),
		"articleDeliveries":    tagA.RowsAffected(),
		"issues":               len(issueIDs),
		"articles":             len(articleIDs),
	})
	return map[string]any{
		"newsletterDeliveries": tagN.RowsAffected(),
		"articleDeliveries":    tagA.RowsAffected(),
		"issues":               issueIDs,
		"articles":             articleIDs,
	}, nil
}

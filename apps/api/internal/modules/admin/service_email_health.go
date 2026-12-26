package admin

// =====================================================================
// 📬 service_email_health.go — santé de la délivrabilité des e-mails
// =====================================================================
// Les chiffres viennent uniquement des données déjà stockées :
//   - EmailDeliverabilityEvent : événements fournisseur (livré, rebond dur,
//     rebond mou, plainte) des 30 derniers jours ;
//   - journaux de livraison (NotificationDelivery, NewsletterDelivery,
//     ArticleReleaseDelivery, StaffCampaignDelivery, imports, avis légaux) :
//     nombre d'envois enregistrés sur la même fenêtre ;
//   - Subscriber : abonnés actuellement en pause ;
//   - EmailSuppression : adresses en liste de suppression.
// Clics suivis : EmailTrackedLink et EmailClick (sans pixel, sans IP).
// Aucun appel externe.
// =====================================================================

import (
	"context"
	"errors"
	"math"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5/pgtype"
	"github.com/qoefi/api/internal/adminauthz"
	"github.com/qoefi/api/internal/emailpolicy"
	"github.com/qoefi/api/internal/emailtrack"
)

const (
	// EmailHealthWindowDays : fenêtre d'observation des taux et des envois.
	EmailHealthWindowDays = 30

	// Seuils d'alerte : rebond dur + mou rapporté aux événements de
	// délivrabilité ; plainte rapportée aux mêmes événements. Les seuils
	// d'avertissement reprennent docs/EMAIL-DELIVERABILITY.md (< 2 % de
	// rebonds, < 0,1 % de plaintes) ; les seuils critiques déclenchent une
	// alerte critique dans le tableau de bord.
	EmailBounceWarningThreshold     = 0.02
	EmailBounceCriticalThreshold    = 0.05
	EmailComplaintWarningThreshold  = 0.001
	EmailComplaintCriticalThreshold = 0.003
)

var (
	errSuppressionNotFound       = errors.New("adresse absente de la liste de suppression")
	errInvalidSuppressionRemoval = errors.New("motif de retrait invalide")
)

// EmailHealthSummary agrège les indicateurs affichés sur /admin/email-health.
// Les taux sont des ratios 0..1 (0,032 = 3,2 %).
type EmailHealthSummary struct {
	WindowDays          int     `json:"windowDays"`
	WindowStart         string  `json:"windowStart"`
	Sent                int64   `json:"sent"`
	Delivered           int64   `json:"delivered"`
	HardBounces         int64   `json:"hardBounces"`
	SoftBounces         int64   `json:"softBounces"`
	Complaints          int64   `json:"complaints"`
	BounceRate          float64 `json:"bounceRate"`
	ComplaintRate       float64 `json:"complaintRate"`
	BounceThreshold     float64 `json:"bounceThreshold"`
	ComplaintThreshold  float64 `json:"complaintThreshold"`
	BounceAlert         string  `json:"bounceAlert"`
	ComplaintAlert      string  `json:"complaintAlert"`
	PausedSubscribers   int64   `json:"pausedSubscribers"`
	SuppressedAddresses int64   `json:"suppressedAddresses"`
	SuppressedRows      int64   `json:"suppressedRows"`
	// Clics suivis (newsletters et parutions d'articles, sans pixel) sur la
	// même fenêtre : clics totaux, destinataires distincts ayant cliqué et
	// liens les plus cliqués.
	Clicks        int64                 `json:"clicks"`
	ClickedEmails int64                 `json:"clickedEmails"`
	TopLinks      []emailtrack.LinkStat `json:"topLinks"`
	// Supervision du webhook mail-events : dernier événement reçu et alerte si
	// plus rien n'arrive depuis N heures (réglage webhookStaleHours).
	LastEventAt        string `json:"lastEventAt,omitempty"`
	EventsStale        bool   `json:"eventsStale"`
	WebhookStaleHours  int    `json:"webhookStaleHours"`
}

// EmailSuppressionItem est une ligne de la liste de suppression.
type EmailSuppressionItem struct {
	ID            string `json:"id"`
	Email         string `json:"email"`
	Scope         string `json:"scope"`
	PublisherID   string `json:"publisherId"`
	PublisherName string `json:"publisherName"`
	Reason        string `json:"reason"`
	Source        string `json:"source"`
	CreatedAt     string `json:"createdAt"`
}

func emailAlertLevel(rate, warning, critical float64) string {
	if rate > critical {
		return "critical"
	}
	if rate > warning {
		return "warning"
	}
	return "none"
}

// computeEmailHealthRates calcule les taux sur les événements de
// délivrabilité de la fenêtre : (livrés + rebonds durs + rebonds mous +
// plaintes) sert de dénominateur commun. Un événement sans base connue rend 0.
func computeEmailHealthRates(delivered, hardBounces, softBounces, complaints int64) (bounceRate, complaintRate float64) {
	total := delivered + hardBounces + softBounces + complaints
	if total <= 0 {
		return 0, 0
	}
	bounce := float64(hardBounces+softBounces) / float64(total)
	complaint := float64(complaints) / float64(total)
	return math.Round(bounce*1e6) / 1e6, math.Round(complaint*1e6) / 1e6
}

// GetEmailHealth lit les compteurs et calcule les taux et niveaux d'alerte.
// La lecture suit la capacité de la route (admin.deliveries.read) : pas de
// vérification superadmin supplémentaire, sinon support/analyste ne pourrait
// pas consulter un écran prévu pour eux.
func (s *Service) GetEmailHealth(ctx context.Context) (*EmailHealthSummary, error) {
	if s == nil || s.pool == nil {
		return nil, errors.New("base de données indisponible")
	}
	now := time.Now().UTC()
	since := now.AddDate(0, 0, -EmailHealthWindowDays)

	var sent int64
	if err := s.pool.QueryRow(ctx, `
		SELECT (
			(SELECT COUNT(*) FROM "NotificationDelivery"
			  WHERE status = 'SENT' AND COALESCE("sentAt", "createdAt") >= $1)::bigint
			+ (SELECT COUNT(*) FROM "NewsletterDelivery"
			  WHERE status = 'SENT' AND COALESCE("sentAt", "createdAt") >= $1)::bigint
			+ (SELECT COUNT(*) FROM "ArticleReleaseDelivery"
			  WHERE status = 'SENT' AND COALESCE("sentAt", "createdAt") >= $1)::bigint
			+ (SELECT COUNT(*) FROM "StaffCampaignDelivery"
			  WHERE status = 'sent' AND COALESCE("sentAt", "createdAt") >= $1)::bigint
			+ (SELECT COUNT(*) FROM "SubscriberImportReconfirmRequest"
			  WHERE "sentAt" IS NOT NULL AND "sentAt" >= $1)::bigint
			+ (SELECT COUNT(*) FROM "legal_notice_delivery"
			  WHERE status = 'SENT' AND COALESCE(sent_at, created_at) >= $1)::bigint
			+ (SELECT COUNT(*) FROM "legal_review_reminder"
			  WHERE status = 'SENT' AND COALESCE(sent_at, created_at) >= $1)::bigint
		)::bigint
	`, since).Scan(&sent); err != nil {
		return nil, err
	}

	var delivered, hardBounces, softBounces, complaints int64
	if err := s.pool.QueryRow(ctx, `
		SELECT
			COUNT(*) FILTER (WHERE "eventType" = 'delivered')::bigint,
			COUNT(*) FILTER (WHERE "eventType" = 'hard_bounce')::bigint,
			COUNT(*) FILTER (WHERE "eventType" = 'soft_bounce')::bigint,
			COUNT(*) FILTER (WHERE "eventType" = 'complaint')::bigint
		FROM "EmailDeliverabilityEvent"
		WHERE "occurredAt" >= $1
	`, since).Scan(&delivered, &hardBounces, &softBounces, &complaints); err != nil {
		return nil, err
	}

	var paused, suppressedAddresses, suppressedRows int64
	if err := s.pool.QueryRow(ctx, `
		SELECT
			(SELECT COUNT(*) FROM "Subscriber" WHERE "isPaused" = true)::bigint,
			(SELECT COUNT(DISTINCT lower(email)) FROM "EmailSuppression")::bigint,
			(SELECT COUNT(*) FROM "EmailSuppression")::bigint
	`).Scan(&paused, &suppressedAddresses, &suppressedRows); err != nil {
		return nil, err
	}

	clickStats, err := emailtrack.GlobalClickStats(ctx, s.pool, since, 10)
	if err != nil {
		return nil, err
	}

	bounceRate, complaintRate := computeEmailHealthRates(delivered, hardBounces, softBounces, complaints)
	staleHours := emailpolicy.WebhookStaleHours(ctx, s.pool)
	var lastEvent pgtype.Timestamp
	var lastEventAt string
	eventsStale := false
	if err := s.pool.QueryRow(ctx, `SELECT MAX("createdAt") FROM "EmailDeliverabilityEvent"`).Scan(&lastEvent); err == nil && lastEvent.Valid {
		lastEventAt = lastEvent.Time.UTC().Format(time.RFC3339)
		eventsStale = now.Sub(lastEvent.Time.UTC()) > time.Duration(staleHours)*time.Hour
	}
	return &EmailHealthSummary{
		LastEventAt:       lastEventAt,
		EventsStale:       eventsStale,
		WebhookStaleHours: staleHours,
		WindowDays:          EmailHealthWindowDays,
		WindowStart:         since.Format(time.RFC3339),
		Sent:                sent,
		Delivered:           delivered,
		HardBounces:         hardBounces,
		SoftBounces:         softBounces,
		Complaints:          complaints,
		BounceRate:          bounceRate,
		ComplaintRate:       complaintRate,
		BounceThreshold:     EmailBounceWarningThreshold,
		ComplaintThreshold:  EmailComplaintWarningThreshold,
		BounceAlert:         emailAlertLevel(bounceRate, EmailBounceWarningThreshold, EmailBounceCriticalThreshold),
		ComplaintAlert:      emailAlertLevel(complaintRate, EmailComplaintWarningThreshold, EmailComplaintCriticalThreshold),
		PausedSubscribers:   paused,
		SuppressedAddresses: suppressedAddresses,
		SuppressedRows:      suppressedRows,
		Clicks:              clickStats.Clicks,
		ClickedEmails:       clickStats.UniqueRecipients,
		TopLinks:            clickStats.TopLinks,
	}, nil
}

// ListEmailSuppressions liste la liste de suppression (filtre email
// facultatif), plus récentes d'abord.
func (s *Service) ListEmailSuppressions(ctx context.Context, limit, offset int, query string) ([]EmailSuppressionItem, int, error) {
	if s == nil || s.pool == nil {
		return nil, 0, errors.New("base de données indisponible")
	}
	if limit <= 0 {
		limit = 100
	}
	if limit > 200 {
		limit = 200
	}
	if offset < 0 {
		offset = 0
	}
	q := strings.ToLower(strings.TrimSpace(query))

	var total int
	if err := s.pool.QueryRow(ctx, `
		SELECT COUNT(*)::int
		FROM "EmailSuppression"
		WHERE ($1 = '' OR POSITION($1 IN LOWER(email)) > 0)
	`, q).Scan(&total); err != nil {
		return nil, 0, err
	}

	rows, err := s.pool.Query(ctx, `
		SELECT s.id, s.email, s.scope, COALESCE(s."publisherId", ''),
		       COALESCE(p.name, ''), s.reason, COALESCE(s.source, ''), s."createdAt"
		FROM "EmailSuppression" s
		LEFT JOIN "Publisher" p ON p.id = s."publisherId"
		WHERE ($3 = '' OR POSITION($3 IN LOWER(s.email)) > 0)
		ORDER BY s."createdAt" DESC, LOWER(s.email) ASC
		LIMIT $1 OFFSET $2
	`, limit, offset, q)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()

	items := make([]EmailSuppressionItem, 0)
	for rows.Next() {
		var item EmailSuppressionItem
		var createdAt pgtype.Timestamp
		if err := rows.Scan(&item.ID, &item.Email, &item.Scope, &item.PublisherID,
			&item.PublisherName, &item.Reason, &item.Source, &createdAt); err != nil {
			return nil, 0, err
		}
		if createdAt.Valid {
			item.CreatedAt = createdAt.Time.UTC().Format(time.RFC3339)
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	return items, total, nil
}

// RemoveEmailSuppression retire toutes les entrées de suppression d'une
// adresse (global et publications) avec un motif obligatoire, et journalise
// l'acte (avant/après) dans AdminAuditLog. L'appelant est déjà passé par la
// capacité admin.subscriptions.write et la preuve forte N2 de la route.
func (s *Service) RemoveEmailSuppression(ctx context.Context, actorID, email, reason string) (int, error) {
	if s == nil || s.pool == nil {
		return 0, errors.New("base de données indisponible")
	}
	normalized := strings.ToLower(strings.TrimSpace(email))
	reason = strings.TrimSpace(reason)
	if normalized == "" || !strings.Contains(normalized, "@") || strings.ContainsAny(normalized, " \t\r\n") {
		return 0, errInvalidSuppressionRemoval
	}
	if n := utf8.RuneCountInString(reason); n < 3 || n > 500 {
		return 0, errInvalidSuppressionRemoval
	}

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	rows, err := tx.Query(ctx, `
		SELECT s.id, s.email, s.scope, COALESCE(s."publisherId", ''),
		       COALESCE(p.name, ''), s.reason, COALESCE(s.source, ''), s."createdAt"
		FROM "EmailSuppression" s
		LEFT JOIN "Publisher" p ON p.id = s."publisherId"
		WHERE LOWER(s.email) = $1
		ORDER BY s."createdAt" DESC, s.id ASC
		FOR UPDATE OF s
	`, normalized)
	if err != nil {
		return 0, err
	}
	before := make([]EmailSuppressionItem, 0)
	for rows.Next() {
		var item EmailSuppressionItem
		var createdAt pgtype.Timestamp
		if err := rows.Scan(&item.ID, &item.Email, &item.Scope, &item.PublisherID,
			&item.PublisherName, &item.Reason, &item.Source, &createdAt); err != nil {
			rows.Close()
			return 0, err
		}
		if createdAt.Valid {
			item.CreatedAt = createdAt.Time.UTC().Format(time.RFC3339)
		}
		before = append(before, item)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return 0, err
	}
	rows.Close()
	if len(before) == 0 {
		return 0, errSuppressionNotFound
	}

	tag, err := tx.Exec(ctx, `DELETE FROM "EmailSuppression" WHERE LOWER(email) = $1`, normalized)
	if err != nil {
		return 0, err
	}
	if err := tx.Commit(ctx); err != nil {
		return 0, err
	}

	removed := int(tag.RowsAffected())
	s.logSubscriptionAudit(ctx, actorID, "email.suppression.remove", "email_suppression", normalized,
		string(adminauthz.SubscriptionsWrite), reason, before,
		map[string]any{"email": normalized, "removed": removed, "reason": reason})
	return removed, nil
}

// FormatEmailHealthRate rend un ratio 0..1 en pourcentage français lisible.
func FormatEmailHealthRate(rate float64) string {
	return strings.Replace(strconv.FormatFloat(rate*100, 'f', 2, 64), ".", ",", 1)
}

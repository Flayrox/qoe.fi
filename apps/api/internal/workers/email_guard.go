package workers

// Garde-fous d'envoi de masse appliqués par le worker (défense en profondeur,
// en plus des contrôles du module newsletters à la création/envoi) :
// coupe-feu par publication, revue de la première newsletter, plafonds
// quotidiens et par campagne lus en base, reprise des pannes transitoires.

import (
	"context"
	"errors"
	"io"
	"net"
	"strings"
	"time"

	"github.com/qoefi/api/internal/emailpolicy"
)

// errDeferred indique qu'un lot doit être repris plus tard (plafond atteint).
var errDeferred = errors.New("envoi différé (plafond)")

type emailGuard struct {
	ReviewStatus   string
	RequiresReview bool
	Trusted        bool
	BulkEnabled    bool
	Suspended      bool
	DailyCap       int
	CampaignCap    int
}

// blockReason retourne une raison de blocage (vide = envoi permis).
func (g emailGuard) blockReason() string {
	if !g.BulkEnabled || g.Suspended {
		return "envois de masse coupés pour cette publication"
	}
	if g.RequiresReview && !g.Trusted && g.ReviewStatus != "approved" && g.ReviewStatus != "not_required" {
		return "première newsletter non validée par un humain (revue : " + g.ReviewStatus + ")"
	}
	return ""
}

// loadEmailGuard lit la politique de la publication, son barème effectif et
// le statut de revue de l'issue.
func (n *NewsletterWorker) loadEmailGuard(ctx context.Context, publisherID, issueID string) (emailGuard, error) {
	g := emailGuard{BulkEnabled: true, ReviewStatus: "approved"}
	if n.pool == nil {
		g.DailyCap, g.CampaignCap = 1000000, 1000000
		return g, nil
	}
	var (
		createdAt   time.Time
		suspendedAt *time.Time
		daily, camp *int
		revStatus   string
	)
	if err := n.pool.QueryRow(ctx, `
		SELECT p."createdAt", COALESCE(pol."bulkEnabled", true), pol."suspendedAt",
		       COALESCE(pol."requiresReview", true), COALESCE(pol."trustedAt" IS NOT NULL, false),
		       pol."dailyCapOverride", pol."campaignCapOverride",
		       COALESCE(i."reviewStatus", 'approved')
		FROM "NewsletterIssue" i
		JOIN "Publisher" p ON p.id = i."publisherId"
		LEFT JOIN "PublisherEmailPolicy" pol ON pol."publisherId" = p.id
		WHERE i.id = $1 AND i."publisherId" = $2`, issueID, publisherID).Scan(
		&createdAt, &g.BulkEnabled, &suspendedAt,
		&g.RequiresReview, &g.Trusted,
		&daily, &camp, &revStatus,
	); err != nil {
		return g, err
	}
	g.Suspended = suspendedAt != nil
	g.ReviewStatus = revStatus

	var delivered, bad int64
	_ = n.pool.QueryRow(ctx, `
		SELECT
		  ((SELECT COUNT(*) FROM "NewsletterDelivery" d
		      JOIN "NewsletterIssue" ni ON ni.id = d."issueId"
		     WHERE ni."publisherId" = $1 AND d.status = 'SENT')
		   + (SELECT COUNT(*) FROM "ArticleReleaseDelivery" d
		      JOIN "Article" a ON a.id = d."articleId"
		     WHERE a."publisherId" = $1 AND d.status = 'SENT'))::bigint,
		  (SELECT COUNT(*) FROM "EmailDeliverabilityEvent"
		    WHERE "publisherId" = $1 AND "eventType" IN ('complaint', 'hard_bounce'))::bigint`,
		publisherID).Scan(&delivered, &bad)
	rate := 0.0
	if delivered+bad > 0 {
		rate = float64(bad) / float64(delivered+bad)
	}
	ageDays := emailpolicy.MaxAgeDaysFrom(createdAt, time.Now().UTC())
	g.DailyCap, g.CampaignCap = emailpolicy.EffectiveCaps(
		emailpolicy.Caps(ctx, n.pool), ageDays, int(delivered), rate, daily, camp,
	)
	return g, nil
}

// sentToday compte les newsletters déjà envoyées aujourd'hui (UTC) pour la
// publication.
func (n *NewsletterWorker) sentToday(ctx context.Context, publisherID string) (int, error) {
	if n.pool == nil {
		return 0, nil
	}
	var count int
	err := n.pool.QueryRow(ctx, `
		SELECT COUNT(*)
		FROM "NewsletterDelivery" d
		JOIN "NewsletterIssue" i ON i.id = d."issueId"
		WHERE i."publisherId" = $1
		  AND d.status = 'SENT'
		  AND d."sentAt" >= date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'`,
		publisherID).Scan(&count)
	return count, err
}

// campaignSent compte les envois déjà réussis pour une campagne.
func (n *NewsletterWorker) campaignSent(ctx context.Context, issueID string) (int, error) {
	if n.pool == nil {
		return 0, nil
	}
	var count int
	err := n.pool.QueryRow(ctx,
		`SELECT COUNT(*) FROM "NewsletterDelivery" WHERE "issueId" = $1 AND status = 'SENT'`, issueID).Scan(&count)
	return count, err
}

// isTransientSendError distingue une panne passagère (réseau, timeout, SMTP
// 4xx, serveur indisponible) d'un refus définitif (adresse invalide, 5xx).
// Une erreur inconnue est traitée comme définitive pour ne pas boucler.
func isTransientSendError(err error) bool {
	if err == nil {
		return false
	}
	if errors.Is(err, context.DeadlineExceeded) || errors.Is(err, io.EOF) || errors.Is(err, io.ErrUnexpectedEOF) {
		return true
	}
	var nerr net.Error
	if errors.As(err, &nerr) && nerr.Timeout() {
		return true
	}
	msg := strings.ToLower(err.Error())
	for _, needle := range []string{
		"timeout", "timed out", "connection refused", "connection reset",
		"unexpected eof", "broken pipe", "no such host", "network is unreachable",
		"temporary failure", "try again", "service unavailable", "too many connections",
		"smtp: 421", "smtp: 450", "smtp: 451", "smtp: 452",
		" 421 ", " 450 ", " 451 ", " 452 ",
	} {
		if strings.Contains(msg, needle) {
			return true
		}
	}
	return false
}

// advanceDeliveryAttempts enregistre une tentative en échec transitoire : la
// livraison reste QUEUED (reprise) jusqu'à maxDeliveryAttempts, puis FAILED.
func (n *NewsletterWorker) advanceNewsletterAttempts(ctx context.Context, issueID, email, errText string) {
	if n.pool == nil {
		return
	}
	_, _ = n.pool.Exec(ctx, `
		UPDATE "NewsletterDelivery"
		SET error = $3,
		    attempts = attempts + 1,
		    status = CASE WHEN attempts + 1 >= 5 THEN 'FAILED' ELSE 'QUEUED' END,
		    "updatedAt" = now()
		WHERE "issueId" = $1 AND email = $2`, issueID, email, errText)
}

func (n *NewsletterWorker) advanceArticleAttempts(ctx context.Context, articleID, email, errText string) {
	if n.pool == nil {
		return
	}
	_, _ = n.pool.Exec(ctx, `
		UPDATE "ArticleReleaseDelivery"
		SET error = $3,
		    attempts = attempts + 1,
		    status = CASE WHEN attempts + 1 >= 5 THEN 'FAILED' ELSE 'QUEUED' END,
		    "updatedAt" = now()
		WHERE "articleId" = $1 AND email = $2`, articleID, email, errText)
}

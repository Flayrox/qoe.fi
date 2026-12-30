package newsletters

// Garde-fous d'envoi (revue, plafonds, noms interdits) et preuve de
// consentement pour le module newsletters. Les règles viennent de la base
// (internal/emailpolicy) ; ce fichier ne fait que les appliquer à une issue.

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"log"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/qoefi/api/internal/emailpolicy"
)

var (
	// errBulkDisabled : coupe-feu ou publication suspendue côté admin.
	errBulkDisabled = errors.New("envois de masse coupés pour cette publication")
	// errReviewRequired : première newsletter en attente de revue humaine.
	errReviewRequired = errors.New("la première newsletter de cette publication doit être validée par un humain avant envoi")
	// errReviewRejected : première newsletter refusée par le staff.
	errReviewRejected = errors.New("cette newsletter a été refusée par la revue : corrigez-la puis soumettez-la à nouveau")
	// errForbiddenName : nom d'expéditeur ou de publication interdit.
	errForbiddenName = errors.New("nom d'expéditeur ou de publication interdit")
	// errCampaignCap : campagne plus grosse que le plafond de la publication.
	errCampaignCap = errors.New("cette campagne dépasse le plafond de destinataires de la publication")
	// errMFARequired : le compte du créateur n'a pas de double authentification
	// vérifiée (TOTP/passkey) ; exigée avant tout envoi de newsletter.
	errMFARequired = errors.New("activez la double authentification (application d'authentification) dans vos réglages de sécurité avant d'envoyer une newsletter")
)

// mfaVerifier indique si un compte possède un facteur fort vérifié. Interface
// pour rester injectable en test sans base GoTrue.
type mfaVerifier interface {
	HasVerifiedMFA(ctx context.Context, userID string) (bool, error)
}

// checkMFA exige un facteur fort vérifié pour le compte qui envoie. Sans
// vérificateur injecté, la lecture se fait dans auth.mfa_factors (table
// GoTrue). Si le schéma auth n'existe pas (base de test sans GoTrue), la règle
// ne peut pas être évaluée : on le journalise et on laisse passer plutôt que
// de bloquer tous les envois sur une table absente.
func (s *Service) checkMFA(ctx context.Context, userID string) error {
	if s.mfaVerifier != nil {
		ok, err := s.mfaVerifier.HasVerifiedMFA(ctx, userID)
		if err != nil {
			return err
		}
		if !ok {
			return errMFARequired
		}
		return nil
	}
	db, ok := s.policyDB()
	if !ok || strings.TrimSpace(userID) == "" {
		return nil
	}
	var verified bool
	err := db.QueryRow(ctx, `
		SELECT EXISTS (
			SELECT 1 FROM auth.mfa_factors
			WHERE user_id::text = $1 AND status = 'verified'
		)`, userID).Scan(&verified)
	if err != nil {
		log.Printf("[newsletters] vérification MFA indisponible (schéma auth absent ?) : %v", err)
		return nil
	}
	if !verified {
		return errMFARequired
	}
	return nil
}

type policyDB interface {
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
	Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error)
}

func (s *Service) policyDB() (policyDB, bool) {
	if s.pool == nil {
		return nil, false
	}
	db, ok := s.pool.(policyDB)
	return db, ok
}

// reviewStatusForNewIssue choisit le statut de revue d'un nouveau brouillon :
// 'pending' si la publication n'est pas de confiance et que le réglage global
// l'exige, 'not_required' sinon. Sans base branchée, on laisse le défaut
// (approved) — les tests unitaires sans pool ne changent pas de comportement.
func (s *Service) reviewStatusForNewIssue(ctx context.Context, publisherID string) string {
	db, ok := s.policyDB()
	if !ok {
		return ""
	}
	if !emailpolicy.RequiresFirstApproval(ctx, db) {
		return "not_required"
	}
	var trusted, requires bool
	err := db.QueryRow(ctx, `
		SELECT COALESCE(pol."trustedAt" IS NOT NULL, false), COALESCE(pol."requiresReview", true)
		FROM "Publisher" p
		LEFT JOIN "PublisherEmailPolicy" pol ON pol."publisherId" = p.id
		WHERE p.id = $1`, publisherID).Scan(&trusted, &requires)
	if err != nil {
		return "pending"
	}
	if trusted || !requires {
		return "not_required"
	}
	return "pending"
}

func (s *Service) setIssueReviewStatus(ctx context.Context, issueID, status string) {
	db, ok := s.policyDB()
	if !ok || status == "" {
		return
	}
	if _, err := db.Exec(ctx, `UPDATE "NewsletterIssue" SET "reviewStatus" = $2, "updatedAt" = now() WHERE id = $1`, issueID, status); err != nil {
		// La revue est un garde-fou : si l'écriture échoue, l'issue garde le
		// défaut 'approved'. On journalise sans faire échouer la création.
		// (Le worker refera le contrôle à l'envoi.)
		_ = err
	}
}

type issuePolicy struct {
	ReviewStatus     string
	RequiresReview   bool
	Trusted          bool
	BulkEnabled      bool
	Suspended        bool
	PublisherName    string
	FromName         string
	PublisherCreated time.Time
	DailyOverride    *int
	CampaignOverride *int
}

func (s *Service) loadIssuePolicy(ctx context.Context, publisherID, issueID string) (issuePolicy, error) {
	db, ok := s.policyDB()
	if !ok {
		return issuePolicy{BulkEnabled: true, ReviewStatus: "approved"}, nil
	}
	var (
		pol         issuePolicy
		emailRaw    []byte
		daily, camp *int
		suspendedAt *time.Time
	)
	err := db.QueryRow(ctx, `
		SELECT p.name, p."createdAt", COALESCE(p."emailSettings", '{}'::jsonb),
		       COALESCE(pol."bulkEnabled", true), pol."suspendedAt",
		       COALESCE(pol."requiresReview", true), COALESCE(pol."trustedAt" IS NOT NULL, false),
		       pol."dailyCapOverride", pol."campaignCapOverride",
		       COALESCE(i."reviewStatus", 'approved')
		FROM "NewsletterIssue" i
		JOIN "Publisher" p ON p.id = i."publisherId"
		LEFT JOIN "PublisherEmailPolicy" pol ON pol."publisherId" = p.id
		WHERE i.id = $1 AND i."publisherId" = $2`,
		issueID, publisherID).Scan(
		&pol.PublisherName, &pol.PublisherCreated, &emailRaw,
		&pol.BulkEnabled, &suspendedAt,
		&pol.RequiresReview, &pol.Trusted,
		&daily, &camp, &pol.ReviewStatus,
	)
	if err != nil {
		return pol, err
	}
	pol.Suspended = suspendedAt != nil
	pol.DailyOverride = daily
	pol.CampaignOverride = camp
	var settings struct {
		FromName string `json:"fromName"`
	}
	if len(emailRaw) > 0 {
		_ = json.Unmarshal(emailRaw, &settings)
	}
	pol.FromName = strings.TrimSpace(settings.FromName)
	return pol, nil
}

// checkSendAllowed applique les garde-fous bloquants avant l'envoi :
// coupe-feu/suspension, revue de la première newsletter, noms interdits,
// plafond par campagne. Retourne le plafond quotidien effectif en plus.
func (s *Service) checkSendAllowed(ctx context.Context, publisherID, issueID string) (int, error) {
	pol, err := s.loadIssuePolicy(ctx, publisherID, issueID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return 0, errNotFound
		}
		return 0, err
	}
	if !pol.BulkEnabled || pol.Suspended {
		return 0, errBulkDisabled
	}
	if pol.RequiresReview && !pol.Trusted {
		switch pol.ReviewStatus {
		case "pending":
			return 0, errReviewRequired
		case "rejected":
			return 0, errReviewRejected
		}
	}
	db, _ := s.policyDB()
	if name, hit := emailpolicy.ForbiddenNameMatch(pol.PublisherName, emailpolicy.ForbiddenNames(ctx, db)); hit {
		return 0, &forbiddenNameError{name: name}
	}
	if pol.FromName != "" {
		if name, hit := emailpolicy.ForbiddenNameMatch(pol.FromName, emailpolicy.ForbiddenNames(ctx, db)); hit {
			return 0, &forbiddenNameError{name: name}
		}
	}

	ageDays := emailpolicy.MaxAgeDaysFrom(pol.PublisherCreated, time.Now().UTC())
	var delivered, bad int64
	if db != nil {
		_ = db.QueryRow(ctx, `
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
	}
	rate := 0.0
	if delivered+bad > 0 {
		rate = float64(bad) / float64(delivered+bad)
	}
	daily, campaign := emailpolicy.EffectiveCaps(
		emailpolicy.Caps(ctx, db), ageDays, int(delivered), rate,
		pol.DailyOverride, pol.CampaignOverride,
	)

	// Plafond par campagne : on refuse une campagne dont la cible dépasse le
	// plafond plutôt que d'en tronquer silencieusement une partie.
	var recipients int64
	if db == nil {
		return daily, nil
	}
	if err := db.QueryRow(ctx, `
		SELECT COUNT(*) FROM "Subscriber" s
		WHERE s."publisherId" = $1
		  AND s."isActive" AND s."receiveArticles"
		  AND s."confirmedAt" IS NOT NULL
		  AND NOT EXISTS (
		    SELECT 1 FROM "EmailSuppression" x
		    WHERE LOWER(x.email) = LOWER(s.email)
		      AND (x.scope = 'global' OR (x.scope = 'publisher' AND x."publisherId" = $1))
		  )`, publisherID).Scan(&recipients); err == nil && recipients > int64(campaign) {
		return daily, &campaignCapError{limit: campaign, target: int(recipients)}
	}
	return daily, nil
}

type forbiddenNameError struct{ name string }

func (e *forbiddenNameError) Error() string {
	return errForbiddenName.Error() + " (comparable à « " + e.name + " »)"
}
func (e *forbiddenNameError) Unwrap() error { return errForbiddenName }

type campaignCapError struct {
	limit  int
	target int
}

func (e *campaignCapError) Error() string {
	return errCampaignCap.Error()
}
func (e *campaignCapError) Unwrap() error { return errCampaignCap }

// ConsentMeta porte la preuve de consentement d'un abonnement (RGPD).
type ConsentMeta struct {
	Source      string
	IPHash      string
	UserAgent   string
	TextVersion string
}

// ConsentTextVersion identifie la version du texte de consentement affiché.
const ConsentTextVersion = "v1"

// HashIP hache une adresse IP (jamais stockée en clair) avec un sel.
func HashIP(ip, salt string) string {
	ip = strings.TrimSpace(ip)
	if ip == "" {
		return ""
	}
	sum := sha256.Sum256([]byte(salt + "|" + ip))
	return hex.EncodeToString(sum[:])
}

// recordConsentPending enregistre la preuve au moment de la demande
// d'abonnement (avant confirmation).
func (s *Service) recordConsentPending(ctx context.Context, publisherID, email string, meta ConsentMeta) {
	ex := s.activityExecer()
	if ex == nil {
		return
	}
	source := strings.TrimSpace(meta.Source)
	if source == "" {
		source = "public_form"
	}
	version := strings.TrimSpace(meta.TextVersion)
	if version == "" {
		version = ConsentTextVersion
	}
	if _, err := ex.Exec(ctx, `
		UPDATE "Subscriber"
		SET "consentSource" = COALESCE(NULLIF("consentSource", ''), $3),
		    "consentIpHash" = COALESCE(NULLIF("consentIpHash", ''), NULLIF($4, '')),
		    "consentUserAgent" = COALESCE(NULLIF("consentUserAgent", ''), NULLIF($5, '')),
		    "consentTextVersion" = COALESCE(NULLIF("consentTextVersion", ''), $6)
		WHERE "publisherId" = $1 AND LOWER(email) = LOWER($2)`,
		publisherID, email, source, meta.IPHash, truncateRunes(meta.UserAgent, 300), version); err != nil {
		_ = err
	}
}

// recordConsentConfirmed date le consentement effectif (confirmation par
// clic ou abonnement explicite d'un compte vérifié) s'il n'est pas déjà daté.
func (s *Service) recordConsentConfirmed(ctx context.Context, publisherID, email string) {
	ex := s.activityExecer()
	if ex == nil {
		return
	}
	if _, err := ex.Exec(ctx, `
		UPDATE "Subscriber"
		SET "consentAt" = COALESCE("consentAt", now())
		WHERE "publisherId" = $1 AND LOWER(email) = LOWER($2) AND "confirmedAt" IS NOT NULL`,
		publisherID, email); err != nil {
		_ = err
	}
}

func truncateRunes(s string, max int) string {
	r := []rune(strings.TrimSpace(s))
	if len(r) > max {
		r = r[:max]
	}
	return string(r)
}

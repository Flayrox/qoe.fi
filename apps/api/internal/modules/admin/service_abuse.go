package admin

// File de revue anti-abus (fiche 06 §8) : expose les dossiers ouverts du
// noyau (dernier verdict non trivial par sujet) et leur clôture humaine.
// Mince par construction : l'authentification (superadmin) et la persistance
// vivent ici, les règles et le SQL dans le package abuse — ce fichier ne
// décide rien, il constate qui tranche.

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/qoefi/api/internal/abuse"
	"github.com/qoefi/api/internal/adminauthz"
	db "github.com/qoefi/api/internal/database"
	"github.com/qoefi/api/internal/flags"
	"github.com/qoefi/api/internal/notifications"
	"github.com/qoefi/api/internal/queue"
	"github.com/qoefi/api/internal/subscriptions"
	"github.com/qoefi/api/internal/support"
)

// AbuseDecision est un dossier ouvert sérialisable pour la console staff.
type AbuseDecision struct {
	ID          string   `json:"id"`
	Policy      string   `json:"policy"`
	Version     string   `json:"version"`
	SubjectType string   `json:"subjectType"`
	SubjectID   string   `json:"subjectId"`
	Result      string   `json:"result"`
	ReasonCodes []string `json:"reasonCodes"`
	DecidedBy   string   `json:"decidedBy"`
	DeciderID   *string  `json:"deciderId"`
	CreatedAt   string   `json:"createdAt"`
	RecentFacts int      `json:"recentFacts"`
}

// ListAbuseDecisions renvoie les dossiers ouverts (superadmin uniquement).
func (s *Service) ListAbuseDecisions(ctx context.Context, userID string, limit, offset int) ([]AbuseDecision, int, error) {
	if err := s.checkSuperadmin(ctx, userID); err != nil {
		return nil, 0, err
	}
	items, total, err := abuse.ListOpenDecisions(ctx, s.pool, limit, offset, time.Now())
	if err != nil {
		return nil, 0, err
	}
	out := make([]AbuseDecision, 0, len(items))
	for _, d := range items {
		out = append(out, AbuseDecision{
			ID: d.ID, Policy: d.Policy, Version: d.Version,
			SubjectType: d.SubjectType, SubjectID: d.SubjectID,
			Result: d.Result, ReasonCodes: d.ReasonCodes,
			DecidedBy: d.DecidedBy, DeciderID: d.DeciderID,
			CreatedAt:   d.CreatedAt.UTC().Format(time.RFC3339),
			RecentFacts: d.RecentFacts,
		})
	}
	return out, total, nil
}

// AbuseMetrics expose l'instantané de santé anti-abus (fiche 06 §11,
// superadmin uniquement — données d'investigation nominatives).
func (s *Service) AbuseMetrics(ctx context.Context, userID string, days int) (abuse.Metrics, error) {
	if err := s.checkSuperadmin(ctx, userID); err != nil {
		return abuse.Metrics{}, err
	}
	return abuse.ComputeMetrics(ctx, s.pool, days, time.Now())
}

// Abuse incidents (fiche 06 §9-§10, superadmin uniquement) : le staff ouvre
// et tient les dossiers d'attaque confirmée — qualifier une attaque est un
// jugement humain, jamais un verdict automate.

// ListAbuseIncidents renvoie les dossiers (ouverts d'abord).
func (s *Service) ListAbuseIncidents(ctx context.Context, userID, status string, limit, offset int) ([]abuse.Incident, int, error) {
	if err := s.checkSuperadmin(ctx, userID); err != nil {
		return nil, 0, err
	}
	return abuse.ListIncidents(ctx, s.pool, status, limit, offset, time.Now())
}

// OpenAbuseIncident ouvre un dossier d'attaque.
func (s *Service) OpenAbuseIncident(ctx context.Context, userID, title, kind, scope, impact string) (abuse.Incident, error) {
	if err := s.checkSuperadmin(ctx, userID); err != nil {
		return abuse.Incident{}, err
	}
	return abuse.OpenIncident(ctx, s.pool, title, kind, scope, impact, userID, time.Now())
}

// UpdateAbuseIncident fait avancer un dossier (statut validé, mesure ajoutée
// horodatée avec l'auteur, jamais écrasée).
func (s *Service) UpdateAbuseIncident(ctx context.Context, userID, id, status, scope, impact, measure string) (abuse.Incident, error) {
	if err := s.checkSuperadmin(ctx, userID); err != nil {
		return abuse.Incident{}, err
	}
	return abuse.UpdateIncident(ctx, s.pool, id, userID, status, scope, impact, measure, time.Now())
}

// Abuse appeals (tranche 6, superadmin uniquement) : file des recours et
// décisions. overturned lève la mesure (verdict allow), upheld la confirme
// (verdict humain qui reprend le résultat) — les deux portent appealRef.

// ListAbuseAppeals renvoie les recours (ouverts d'abord).
func (s *Service) ListAbuseAppeals(ctx context.Context, userID, status string, limit, offset int) ([]abuse.Appeal, int, error) {
	if err := s.checkSuperadmin(ctx, userID); err != nil {
		return nil, 0, err
	}
	return abuse.ListAllAppeals(ctx, s.pool, status, limit, offset)
}

// GetAbuseAppeal relit un recours avec ses messages (console staff).
func (s *Service) GetAbuseAppeal(ctx context.Context, userID, id string) (abuse.Appeal, error) {
	if err := s.checkSuperadmin(ctx, userID); err != nil {
		return abuse.Appeal{}, err
	}
	return abuse.GetAppeal(ctx, s.pool, id)
}

// DecideAbuseAppeal tranche un recours : prise en main (under_review) ou
// clôture (decided + outcome). Seule overturned lève la mesure — l'ouverture
// n'a jamais rien levé (verrouillé par test).
func (s *Service) DecideAbuseAppeal(ctx context.Context, userID, id, status, outcome, staffNote, reply string) (abuse.Appeal, error) {
	if err := s.checkSuperadmin(ctx, userID); err != nil {
		return abuse.Appeal{}, err
	}
	a, err := abuse.DecideAppeal(ctx, s.pool, id, userID, status, outcome, staffNote, reply, time.Now())
	if err != nil {
		return abuse.Appeal{}, err
	}
	if a.SubjectType == "user" && a.SubjectID != "" {
		s.invalidateTrust(ctx, a.SubjectID)
	}
	// L'utilisateur est prévenu de la décision et de la réponse éventuelle.
	if a.Status == abuse.AppealDecided && a.OpenedBy != "" {
		title := "Votre recours a été tranché"
		decision := "La mesure contestée est confirmée."
		if a.Outcome != nil && *a.Outcome == abuse.AppealOverturned {
			decision = "La mesure contestée est levée."
		}
		msg := decision
		if r := strings.TrimSpace(reply); r != "" {
			msg += " Réponse de l'équipe : " + r
		}
		msg += " Consultez le dossier sur la page Recours (/appeals)."
		_ = notifications.NotifyModeration(ctx, s.pool, notifications.ModerationNotice{
			Kind:        notifications.ModerationKindAppealDecided,
			RecipientID: a.OpenedBy,
			Title:       title,
			Message:     msg,
			URL:         "/appeals",
		})
	}
	return a, nil
}

// Support général (tranche 6, superadmin uniquement) : file, détail,
// assignation, avancement, clôture, charge. L'ouverture n'a jamais rien
// changé ; la clôture ne lève ni suspension ni permission (les actes
// passent par les chemins existants). Conflit d'intérêts refusé : on ne
// clôt jamais son propre dossier.

// ListSupportTickets renvoie les dossiers (ouverts d'abord).
func (s *Service) ListSupportTickets(ctx context.Context, userID, status string, limit, offset int) ([]support.Ticket, int, error) {
	if err := s.checkSuperadmin(ctx, userID); err != nil {
		return nil, 0, err
	}
	return support.ListAllTickets(ctx, s.pool, status, limit, offset)
}

// GetSupportTicket relit un dossier avec ses messages.
func (s *Service) GetSupportTicket(ctx context.Context, userID, id string) (support.Ticket, error) {
	if err := s.checkSuperadmin(ctx, userID); err != nil {
		return support.Ticket{}, err
	}
	return support.GetTicket(ctx, s.pool, id)
}

// AssignSupportTicket assigne (prise en main, passe en under_review).
func (s *Service) AssignSupportTicket(ctx context.Context, userID, id string) (support.Ticket, error) {
	if err := s.checkSuperadmin(ctx, userID); err != nil {
		return support.Ticket{}, err
	}
	return support.AssignTicket(ctx, s.pool, id, userID, time.Now())
}

// UpdateSupportTicket fait avancer (statut validé, note ajoutée, réponse).
func (s *Service) UpdateSupportTicket(ctx context.Context, userID, id, status, staffNote, reply string) (support.Ticket, error) {
	if err := s.checkSuperadmin(ctx, userID); err != nil {
		return support.Ticket{}, err
	}
	return support.UpdateTicket(ctx, s.pool, id, userID, status, staffNote, reply, time.Now())
}

// SupportMetrics expose la charge (tableau de bord staff).
func (s *Service) SupportMetrics(ctx context.Context, userID string) (support.Metrics, error) {
	if err := s.checkSuperadmin(ctx, userID); err != nil {
		return support.Metrics{}, err
	}
	return support.ComputeMetrics(ctx, s.pool, time.Now())
}

// Articles d'aide (tranche 6, superadmin uniquement) : publier, corriger,
// ordonner SANS déploiement. Même slug qu'une entrée statique = la version
// console la remplace (override — le statique reste le repli).

// ListSupportArticles renvoie tout (brouillons inclus).
func (s *Service) ListSupportArticles(ctx context.Context, userID string, limit, offset int) ([]support.Article, int, error) {
	if err := s.checkSuperadmin(ctx, userID); err != nil {
		return nil, 0, err
	}
	return support.ListAllArticles(ctx, s.pool, limit, offset)
}

// GetSupportArticle relit un article (brouillon inclus — prévisualisation).
func (s *Service) GetSupportArticle(ctx context.Context, userID, id string) (support.Article, error) {
	if err := s.checkSuperadmin(ctx, userID); err != nil {
		return support.Article{}, err
	}
	return support.GetArticle(ctx, s.pool, id)
}

// CreateSupportArticle crée un brouillon (publier est un acte séparé).
func (s *Service) CreateSupportArticle(ctx context.Context, userID, slug, titleFr, titleEn, bodyFr, bodyEn string, position int) (support.Article, error) {
	if err := s.checkSuperadmin(ctx, userID); err != nil {
		return support.Article{}, err
	}
	return support.CreateArticle(ctx, s.pool, slug, titleFr, titleEn, bodyFr, bodyEn, position, time.Now())
}

// UpdateSupportArticle modifie (contenu, position, published).
func (s *Service) UpdateSupportArticle(ctx context.Context, userID, id, titleFr, titleEn, bodyFr, bodyEn string, position *int, published *bool) (support.Article, error) {
	if err := s.checkSuperadmin(ctx, userID); err != nil {
		return support.Article{}, err
	}
	return support.UpdateArticle(ctx, s.pool, id, titleFr, titleEn, bodyFr, bodyEn, position, published, time.Now())
}

// Abonnements manuels (intérim Stripe, superadmin uniquement) : octroyer
// (programmé, daté), révoquer (fin immédiate), historique. La bascule
// rapide Pro d'une publication reste PATCH /v1/admin/publications/{id}.

// ListSubscriptionGrants renvoie les octrois (file, plus récents d'abord).
func (s *Service) ListSubscriptionGrants(ctx context.Context, userID, plan string, effectiveOnly bool, limit, offset int) ([]subscriptions.Grant, int, error) {
	if err := s.checkSuperadmin(ctx, userID); err != nil {
		return nil, 0, err
	}
	return subscriptions.ListRecentGrants(ctx, s.pool, plan, effectiveOnly, limit, offset, time.Now())
}

// GrantSubscription octroie un palier (dates RFC3339 optionnelles : vide =
// maintenant / sans fin). Un octroi Plus manuel exige une date de fin et un
// motif : c'est un droit « offert » identifiable (grantedBy = admin, jamais
// 'stripe'), avec une échéance explicite, que les webhooks ne touchent pas.
func (s *Service) GrantSubscription(ctx context.Context, userID, subjectType, subjectID, plan, startsAt, endsAt, note string) (subscriptions.Grant, error) {
	if err := s.checkSuperadmin(ctx, userID); err != nil {
		return subscriptions.Grant{}, err
	}
	now := time.Now()
	start := now
	if strings.TrimSpace(startsAt) != "" {
		t, err := time.Parse(time.RFC3339, strings.TrimSpace(startsAt))
		if err != nil {
			return subscriptions.Grant{}, fmt.Errorf("startsAt RFC3339 attendu : %w", err)
		}
		start = t
	}
	var ends *time.Time
	if strings.TrimSpace(endsAt) != "" {
		t, err := time.Parse(time.RFC3339, strings.TrimSpace(endsAt))
		if err != nil {
			return subscriptions.Grant{}, fmt.Errorf("endsAt RFC3339 attendu : %w", err)
		}
		ends = &t
	}
	note = strings.TrimSpace(note)
	if subjectType == subscriptions.SubjectUser && plan == subscriptions.PlanPlus {
		if ends == nil {
			return subscriptions.Grant{}, fmt.Errorf("%w : date de fin requise pour un octroi Plus manuel", subscriptions.ErrInvalidGrant)
		}
		if note == "" {
			return subscriptions.Grant{}, fmt.Errorf("%w : motif requis pour un octroi Plus manuel", subscriptions.ErrInvalidGrant)
		}
	}
	before, err := s.grantStateSnapshot(ctx, subjectType, subjectID, plan)
	if err != nil {
		return subscriptions.Grant{}, err
	}
	grant, err := subscriptions.GrantPlan(ctx, s.pool, subjectType, subjectID, plan, start, ends, userID, note, now)
	if err != nil {
		return subscriptions.Grant{}, err
	}
	after, err := s.grantStateSnapshot(ctx, subjectType, subjectID, plan)
	if err != nil {
		return subscriptions.Grant{}, err
	}
	// Octroyer un palier payant est un acte financier : il laisse une trace
	// avec l'ancien et le nouvel état, la capacité et le motif.
	s.logSubscriptionAudit(ctx, userID, "subscription.grant", subjectType, subjectID,
		string(adminauthz.SubscriptionsWrite), note,
		map[string]any{"effectiveGrants": before, "grantId": grant.ID},
		map[string]any{"effectiveGrants": after, "grant": grant})
	return grant, nil
}

// RevokeSubscriptionGrant révoque (fin immédiate, historique conservé).
func (s *Service) RevokeSubscriptionGrant(ctx context.Context, userID, id string) (subscriptions.Grant, error) {
	if err := s.checkSuperadmin(ctx, userID); err != nil {
		return subscriptions.Grant{}, err
	}
	now := time.Now()
	prior, err := subscriptions.GetGrant(ctx, s.pool, id, now)
	if err != nil {
		return subscriptions.Grant{}, err
	}
	before, err := s.grantStateSnapshot(ctx, prior.SubjectType, prior.SubjectID, prior.Plan)
	if err != nil {
		return subscriptions.Grant{}, err
	}
	grant, err := subscriptions.RevokeGrant(ctx, s.pool, id, now.Add(50*time.Millisecond))
	if err != nil {
		return subscriptions.Grant{}, err
	}
	after, err := s.grantStateSnapshot(ctx, grant.SubjectType, grant.SubjectID, grant.Plan)
	if err != nil {
		return subscriptions.Grant{}, err
	}
	s.logSubscriptionAudit(ctx, userID, "subscription.revoke", grant.SubjectType, grant.SubjectID,
		string(adminauthz.SubscriptionsWrite), grant.Note,
		map[string]any{"effectiveGrants": before, "grant": prior},
		map[string]any{"effectiveGrants": after, "grant": grant})
	return grant, nil
}

// ResolveAbuseDecision clôt un dossier par un verdict humain tracé
// (superadmin uniquement). `result` ∈ {allow, limit_distribution,
// pause_sending, suspend} — le reste est refusé (abuse.ErrInvalidHumanResult).
// Rappel : le verdict ne fait qu'écrire la trace ; l'acte de modération
// (suspension, limitation...) passe par les chemins existants avec leurs
// propres gardes.
func (s *Service) ResolveAbuseDecision(ctx context.Context, userID, subjectType, subjectID, result, note string) (string, error) {
	if err := s.checkSuperadmin(ctx, userID); err != nil {
		return "", err
	}
	id, err := abuse.ResolveDecision(ctx, s.pool, subjectType, subjectID, userID, abuse.Decision(result), note, time.Now())
	if err != nil {
		return "", err
	}
	if subjectType == "user" && subjectID != "" {
		s.invalidateTrust(ctx, subjectID)
	}
	return id, nil
}

// ── Cockpit Sécurité & Trust (Lot 5) ─────────────────────────────────────────

var (
	errTrustServiceUnavailable = errors.New("service de confiance indisponible")
	errInvalidTargetUser       = errors.New("identifiant utilisateur requis")
)

// PolicyV3RuleStat agrège les déclenchements récents d'une règle PolicyV3.
type PolicyV3RuleStat struct {
	Rule   string `json:"rule"`
	Reason string `json:"reason"`
	Count  int    `json:"count"`
}

// SecurityOverview regroupe l'état du cockpit Sécurité & Trust sur 30 jours.
type SecurityOverview struct {
	Metrics             abuse.Metrics      `json:"metrics"`
	PolicyV3            []PolicyV3RuleStat `json:"policyV3"`
	AuthzEnforceEnabled bool               `json:"authzEnforceEnabled"`
	ShadowbannedCount   int64              `json:"shadowbannedCount"`
	SuspendedCount      int64              `json:"suspendedCount"`
	// Alertes anti-robot / scraping : blocages sur 24 h et inscriptions
	// jetables refusées sur 30 jours (journal SecurityEvent).
	ScrapingBlocks24h        int64 `json:"scrapingBlocks24h"`
	DisposableSignupBlocks30d int64 `json:"disposableSignupBlocks30d"`
}

// TrustRecomputeResult détaille le score de confiance recalculé à chaud.
type TrustRecomputeResult struct {
	UserID             string   `json:"userId"`
	Score              int      `json:"score"`
	Tier               string   `json:"tier"`
	AccountAgeDays     int      `json:"accountAgeDays"`
	PhoneVerified      bool     `json:"phoneVerified"`
	MfaEnabled         bool     `json:"mfaEnabled"`
	EffectiveFollowers int      `json:"effectiveFollowers"`
	SubnetAccountCount int64    `json:"subnetAccountCount"`
	Reasons            []string `json:"reasons"`
}

// SecurityOverview retourne la vue agrégée Sécurité & Trust sur 30 jours :
// métriques anti-abus, ventilation PolicyV3, état du flag authz-enforce et
// compteurs actifs de shadowban/suspension.
func (s *Service) SecurityOverview(ctx context.Context, _ string) (SecurityOverview, error) {
	var signalDB abuse.SignalDB
	if s.pool != nil {
		signalDB = s.pool
	}
	metrics, err := abuse.ComputeMetrics(ctx, signalDB, 30, time.Now())
	if err != nil {
		return SecurityOverview{}, err
	}

	rules := []struct {
		rule   string
		reason string
	}{
		{"follow-ring", "sybil.follow.ring"},
		{"follow-churn", "sybil.follow.churn"},
		{"comment-swarm", "swarm.comment.target"},
		{"dm-cold-burst", "spam.dm.cold_burst"},
		{"coordinated-spam", "spam.coordinated"},
		{"subnet-multi-account", "network.multi_account"},
	}
	breakdown := make([]PolicyV3RuleStat, 0, len(rules))
	for _, r := range rules {
		breakdown = append(breakdown, PolicyV3RuleStat{
			Rule:   r.rule,
			Reason: r.reason,
			Count:  metrics.AutoByReason[r.reason],
		})
	}

	authzEnforce := false
	if s.flags != nil {
		authzEnforce = s.flags.IsOn(ctx, flags.AuthzEnforce)
	}

	var shadowbannedCount, suspendedCount int64
	var scrapingBlocks24h, disposableSignupBlocks30d int64
	if s.pool != nil {
		_ = s.pool.QueryRow(ctx, `
			SELECT
				COUNT(*) FILTER (WHERE "isShadowbanned" = true),
				COUNT(*) FILTER (WHERE "isSuspended" = true)
			FROM "User"
		`).Scan(&shadowbannedCount, &suspendedCount)
		_ = s.pool.QueryRow(ctx, `
			SELECT
				COUNT(*) FILTER (WHERE "eventType" LIKE 'scraping.%' AND "createdAt" > now() - interval '24 hours'),
				COUNT(*) FILTER (WHERE "eventType" = 'signup.disposable_email' AND "createdAt" > now() - interval '30 days')
			FROM "SecurityEvent"
		`).Scan(&scrapingBlocks24h, &disposableSignupBlocks30d)
	}

	return SecurityOverview{
		Metrics:                   metrics,
		PolicyV3:                  breakdown,
		AuthzEnforceEnabled:       authzEnforce,
		ShadowbannedCount:         shadowbannedCount,
		SuspendedCount:            suspendedCount,
		ScrapingBlocks24h:         scrapingBlocks24h,
		DisposableSignupBlocks30d: disposableSignupBlocks30d,
	}, nil
}

// RecomputeUserTrust invalide le cache Trust Redis d'un utilisateur, réévalue
// son profil de confiance en direct et trace l'acte dans AdminAuditLog.
func (s *Service) RecomputeUserTrust(ctx context.Context, actorID, targetUserID string) (TrustRecomputeResult, error) {
	targetUserID = strings.TrimSpace(targetUserID)
	if targetUserID == "" {
		return TrustRecomputeResult{}, errInvalidTargetUser
	}
	if s.trustSvc == nil {
		return TrustRecomputeResult{}, errTrustServiceUnavailable
	}

	s.trustSvc.InvalidateUser(ctx, targetUserID)

	profile, err := s.trustSvc.Evaluate(ctx, targetUserID, "")
	if err != nil {
		return TrustRecomputeResult{}, err
	}

	var phoneVerified, mfaEnabled bool
	if s.pool != nil {
		_ = s.pool.QueryRow(ctx, `
			SELECT "phoneVerifiedAt" IS NOT NULL
			FROM "User"
			WHERE id = $1::uuid
		`, targetUserID).Scan(&phoneVerified)

		_ = s.pool.QueryRow(ctx, `
			SELECT EXISTS (
				SELECT 1
				FROM auth.mfa_factors
				WHERE user_id = $1::uuid AND status = 'verified'
			)
		`, targetUserID).Scan(&mfaEnabled)
	}

	accountAgeDays := int(profile.AccountAge.Hours() / 24)
	if accountAgeDays < 0 {
		accountAgeDays = 0
	}

	reasons := make([]string, 0, 6)
	if phoneVerified {
		reasons = append(reasons, "phone_verified")
	}
	if mfaEnabled {
		reasons = append(reasons, "mfa_enabled")
	}
	if profile.FollowRingSuspected {
		reasons = append(reasons, "follow_ring_suspected")
	}
	if profile.MultiAccountSuspected {
		reasons = append(reasons, "multi_account_suspected")
	}
	if profile.Strikes > 0 {
		reasons = append(reasons, fmt.Sprintf("active_strikes:%d", profile.Strikes))
	}
	if accountAgeDays < 7 {
		reasons = append(reasons, "new_account")
	}

	if s.pool != nil {
		s.logAudit(ctx, actorID, "security.trust.recompute", "user", targetUserID, map[string]any{
			"score":   profile.Score,
			"tier":    string(profile.Tier),
			"reasons": reasons,
		})
	}

	return TrustRecomputeResult{
		UserID:             targetUserID,
		Score:              profile.Score,
		Tier:               string(profile.Tier),
		AccountAgeDays:     accountAgeDays,
		PhoneVerified:      phoneVerified,
		MfaEnabled:         mfaEnabled,
		EffectiveFollowers: profile.EffectiveFollowers,
		SubnetAccountCount: profile.SubnetUsers,
		Reasons:            reasons,
	}, nil
}

// QuarantineApiKey place une clé API en mode lecture seule (READ_ONLY), bloque
// toute mutation future tout en conservant la lecture GET antérieure à la coupure,
// journalise l'acte et notifie le propriétaire par email.
func (s *Service) QuarantineApiKey(ctx context.Context, actorID, keyID, reason string) error {
	keyID = strings.TrimSpace(keyID)
	reason = strings.TrimSpace(reason)
	if keyID == "" {
		return errors.New("identifiant de clé API requis")
	}
	if s.pool == nil {
		return nil
	}
	queries := db.New(s.pool)
	if err := queries.QuarantineApiKey(ctx, db.QuarantineApiKeyParams{
		ID:            keyID,
		SuspendReason: pgtype.Text{String: reason, Valid: reason != ""},
	}); err != nil {
		return err
	}
	s.logAudit(ctx, actorID, "security.apikey.quarantine", "api_key", keyID, map[string]any{
		"reason": reason,
	})

	var userID, email, pubID string
	_ = s.pool.QueryRow(ctx, `
		SELECT COALESCE(k."userId"::text, ''), COALESCE(u.email, ''), COALESCE(k."publisherId", '')
		FROM "ApiKey" k
		LEFT JOIN "User" u ON u.id = k."userId"
		WHERE k.id = $1
	`, keyID).Scan(&userID, &email, &pubID)
	if userID != "" {
		var uid pgtype.UUID
		_ = uid.Scan(userID)
		metaBytes, _ := json.Marshal(map[string]any{"reason": reason, "actorId": actorID})
		_, _ = queries.InsertSecurityEvent(ctx, db.InsertSecurityEventParams{
			UserId:      uid,
			PublisherId: pgtype.Text{String: pubID, Valid: pubID != ""},
			ApiKeyId:    pgtype.Text{String: keyID, Valid: true},
			EventType:   "api_key_quarantined",
			Metadata:    metaBytes,
		})
		_ = queue.PublishSecurityAlertEmail(s.asynq, queue.SecurityAlertEmailPayload{
			UserID:    userID,
			Email:     email,
			EventType: "api_key_quarantined",
			Reason:    reason,
			Actor:     actorID,
			Occurred:  time.Now().UTC().Format(time.RFC3339),
		})
	}
	return nil
}

// UnquarantineApiKey lève la quarantaine lecture seule d'une clé API.
func (s *Service) UnquarantineApiKey(ctx context.Context, actorID, keyID string) error {
	keyID = strings.TrimSpace(keyID)
	if keyID == "" {
		return errors.New("identifiant de clé API requis")
	}
	if s.pool == nil {
		return nil
	}
	if err := db.New(s.pool).UnquarantineApiKey(ctx, keyID); err != nil {
		return err
	}
	s.logAudit(ctx, actorID, "security.apikey.unquarantine", "api_key", keyID, nil)
	return nil
}

// QuarantinePublisherAPI place l'API d'une publication en mode lecture seule
// (apiReadOnlyAt = NOW()) et notifie le propriétaire.
func (s *Service) QuarantinePublisherAPI(ctx context.Context, actorID, publisherID, reason string) error {
	publisherID = strings.TrimSpace(publisherID)
	reason = strings.TrimSpace(reason)
	if publisherID == "" {
		return errors.New("identifiant de publication requis")
	}
	if s.pool == nil {
		return nil
	}
	queries := db.New(s.pool)
	if err := queries.QuarantinePublisherAPI(ctx, db.QuarantinePublisherAPIParams{
		ID:                publisherID,
		ApiReadOnlyReason: pgtype.Text{String: reason, Valid: reason != ""},
	}); err != nil {
		return err
	}
	s.logAudit(ctx, actorID, "security.publisher.quarantine", "publisher", publisherID, map[string]any{
		"reason": reason,
	})

	var userID, email string
	_ = s.pool.QueryRow(ctx, `
		SELECT COALESCE(p."ownerId"::text, ''), COALESCE(u.email, '')
		FROM "Publisher" p
		LEFT JOIN "User" u ON u.id = p."ownerId"
		WHERE p.id = $1
	`, publisherID).Scan(&userID, &email)
	if userID != "" {
		var uid pgtype.UUID
		_ = uid.Scan(userID)
		metaBytes, _ := json.Marshal(map[string]any{"reason": reason, "actorId": actorID})
		_, _ = queries.InsertSecurityEvent(ctx, db.InsertSecurityEventParams{
			UserId:      uid,
			PublisherId: pgtype.Text{String: publisherID, Valid: true},
			EventType:   "publisher_api_quarantined",
			Metadata:    metaBytes,
		})
		_ = queue.PublishSecurityAlertEmail(s.asynq, queue.SecurityAlertEmailPayload{
			UserID:    userID,
			Email:     email,
			EventType: "publisher_api_quarantined",
			Reason:    reason,
			Actor:     actorID,
			Occurred:  time.Now().UTC().Format(time.RFC3339),
		})
	}
	return nil
}

// UnquarantinePublisherAPI rétablit l'écriture API d'une publication.
func (s *Service) UnquarantinePublisherAPI(ctx context.Context, actorID, publisherID string) error {
	publisherID = strings.TrimSpace(publisherID)
	if publisherID == "" {
		return errors.New("identifiant de publication requis")
	}
	if s.pool == nil {
		return nil
	}
	if err := db.New(s.pool).UnquarantinePublisherAPI(ctx, publisherID); err != nil {
		return err
	}
	s.logAudit(ctx, actorID, "security.publisher.unquarantine", "publisher", publisherID, nil)
	return nil
}

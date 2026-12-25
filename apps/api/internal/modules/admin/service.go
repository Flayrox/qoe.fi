// Package admin — console superadmin (modération & management).
// Réservé au superadmin (même garde que le module devtools).
package admin

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/hibiken/asynq"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/qoefi/api/internal/adminauthz"
	db "github.com/qoefi/api/internal/database"
	"github.com/qoefi/api/internal/flags"
	"github.com/qoefi/api/internal/modules/billing"
	"github.com/qoefi/api/internal/notifications"
	"github.com/qoefi/api/internal/trust"
)

var errForbidden = errors.New("réservé au superadmin")

// errInvalidModeration : entrée de modération refusée par une règle métier
// (shadowban sans motif ni échéance, par exemple). Sentinel pour que le
// handler réponde 400 — une saisie invalide n'est pas une panne serveur.
var errInvalidModeration = errors.New("modération invalide")

// Service porte les opérations de la console admin.
type Service struct {
	pool  *pgxpool.Pool
	q     adminQuerier
	asynq *asynq.Client

	// flags lit la table feature_flags partagée (certains gates métier).
	flags *flags.Service

	// featureUnsubSecret signe les liens de retrait des lancements de feature.
	featureUnsubSecret string

	// access : source UNIQUE des capacités (le service adminauthz de la
	// console). Branché pour que le quorum N3 vérifie lui-même que l'auteur
	// ET l'approbateur détiennent la capacité de l'acte — sinon un mode
	// observation, ou un garde non branché, laisserait valider un acte lourd
	// par quelqu'un qui n'a pas le droit de le commettre.
	access adminauthz.Lookup

	trustSvc *trust.Service

	// stripeConfigured / plusPriceConfigured : présence des variables Stripe au
	// démarrage (booléens seulement, jamais la clé) pour l'écran paiements.
	stripeConfigured    bool
	plusPriceConfigured bool

	// stripe : client Stripe pour les remboursements déclenchés depuis la
	// console (nil = non configuré, refus 503 explicite).
	stripe *billing.StripeClient
	// ledger : comptabilité paiements/remboursements/litiges (LTV, portefeuille).
	ledger *billing.Ledger
}

// SetAsynqClient branche le client asynq (enfilement des tranches de
// campagnes staff). Nil = les campagnes restent en `sending` sans avancer,
// reprises à la main — dégradation sûre, jamais d'envoi fantôme.
func (s *Service) SetAsynqClient(c *asynq.Client) { s.asynq = c }

// SetAccessLookup branche la résolution des capacités (même source que le garde
// de la console). Sans elle, le quorum refuse : on ne valide pas un acte lourd
// sans pouvoir dire qui a le droit de le commettre.
func (s *Service) SetAccessLookup(l adminauthz.Lookup) { s.access = l }

// asynqClient expose le client au code du module (nil possible : les publishes
// du package queue sont nil-safe et journalisent).
func (s *Service) asynqClient() *asynq.Client { return s.asynq }

func NewService(pool *pgxpool.Pool) *Service {
	return &Service{pool: pool, q: db.New(pool), ledger: billing.NewLedger(pool)}
}

// SetStripeClient branche le client Stripe des remboursements admin.
func (s *Service) SetStripeClient(c *billing.StripeClient) { s.stripe = c }

// SetFlags branche le service feature flags (ex. flags.AuthzEnforce).
func (s *Service) SetFlags(f *flags.Service) {
	s.flags = f
}

// SetTrustService branche le cache Trust pour invalidation temps réel.
func (s *Service) SetTrustService(ts *trust.Service) {
	s.trustSvc = ts
}

// invalidateTrust rafraîchit le cache Trust quand il est branché. Le service
// est optionnel : une modération ne doit jamais paniquer (ni échouer) parce
// que le cache n'est pas câblé dans cette instance.
func (s *Service) invalidateTrust(ctx context.Context, userID string) {
	if s == nil || s.trustSvc == nil || userID == "" {
		return
	}
	s.trustSvc.InvalidateUser(ctx, userID)
}

// DashboardCounts sont les compteurs de la page d'accueil admin (parité
// prisma.user.count / prisma.article.count / prisma.subscriber.count).
type DashboardCounts struct {
	Users              int64 `json:"users"`
	Creators           int64 `json:"creators"`
	Articles           int64 `json:"articles"`
	PremiumSubscribers int64 `json:"premiumSubscribers"`
}

// AdminUser est un utilisateur listé dans la table de modération
// (parité AdminUser TS — pages users + data-table).
type AdminUser struct {
	ID             string  `json:"id"`
	Name           *string `json:"name"`
	Email          string  `json:"email"`
	Username       *string `json:"username"`
	Role           string  `json:"role"`
	IsCertified    bool    `json:"isCertified"`
	IsShadowbanned bool    `json:"isShadowbanned"`
	IsSuspended    bool    `json:"isSuspended"`
	SuspendReason  *string `json:"suspendReason"`
	Subdomain      *string `json:"subdomain"`
	CreatedAt      string  `json:"createdAt"`
	UpdatedAt      string  `json:"updatedAt"`
}

// AdminUserDetail est la vue détaillée d'un utilisateur (page users/[id]).
type AdminUserDetail struct {
	ID                 string  `json:"id"`
	Name               *string `json:"name"`
	Email              string  `json:"email"`
	Username           *string `json:"username"`
	Role               string  `json:"role"`
	IsCertified        bool    `json:"isCertified"`
	IsShadowbanned     bool    `json:"isShadowbanned"`
	IsSuspended        bool    `json:"isSuspended"`
	SuspendReason      *string `json:"suspendReason"`
	LogoURL            *string `json:"logoUrl"`
	PublisherID        *string `json:"publisherId"`
	Subdomain          *string `json:"subdomain"`
	PublisherName      *string `json:"publisherName"`
	ArticlesCount      int64   `json:"articlesCount"`
	SubscribersCount   int64   `json:"subscribersCount"`
	WalletTransactions int64   `json:"walletTransactions"`
	RevenueCents       int64   `json:"revenueCents"`
	CreatedAt          string  `json:"createdAt"`
}

// ModerationInput porte les mises à jour de modération d'un utilisateur.
type ModerationInput struct {
	IsCertified        *bool   `json:"isCertified"`
	IsShadowbanned     *bool   `json:"isShadowbanned"`
	IsSuspended        *bool   `json:"isSuspended"`
	SuspendReason      *string `json:"suspendReason"`
	PublisherCertified *bool   `json:"publisherCertified"`
	// Mise en shadowban (fiche 06 §6) : mesure punitive invisible par nature,
	// donc motif ET échéance obligatoires — un shadowban sans fin ni motif
	// est refusé. La levée est automatique à l'échéance (job planifié).
	ShadowbanReason   *string `json:"shadowbanReason"`
	ShadowbanUntil    *string `json:"shadowbanUntil"`
	ShadowbanReviewAt *string `json:"shadowbanReviewAt"`
}

// strOrNil déréférence prudemment un champ optionnel de ModerationInput.
func strOrNil(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}

// parseShadowbanTime lit une échéance RFC3339 (ou date simple AAAA-MM-JJ).
// Chaîne vide → temps zéro sans erreur (champ facultatif) ; format invalide
// → erreur (on ne devine jamais une fin de sanction).
func parseShadowbanTime(raw *string) (time.Time, error) {
	v := strings.TrimSpace(strOrNil(raw))
	if v == "" {
		return time.Time{}, nil
	}
	if t, err := time.Parse(time.RFC3339, v); err == nil {
		return t, nil
	}
	if t, err := time.Parse("2006-01-02", v); err == nil {
		return t, nil
	}
	return time.Time{}, errors.New("échéance illisible (RFC3339 ou AAAA-MM-JJ attendu)")
}

func (s *Service) checkSuperadmin(ctx context.Context, userID string) error {
	role, err := s.q.GetAdminUserRole(ctx, userID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return errForbidden
		}
		return err
	}
	if role != "superadmin" {
		return errForbidden
	}
	return nil
}

// GetDashboard retourne les compteurs globaux (superadmin).
func (s *Service) GetDashboard(ctx context.Context, userID string) (*DashboardCounts, error) {
	if err := s.checkSuperadmin(ctx, userID); err != nil {
		return nil, err
	}
	row, err := s.q.AdminDashboardCounts(ctx)
	if err != nil {
		return nil, err
	}
	return &DashboardCounts{
		Users:              row.Users,
		Creators:           row.Creators,
		Articles:           row.Articles,
		PremiumSubscribers: row.PremiumSubscribers,
	}, nil
}

// ListUsers retourne tous les utilisateurs triés createdAt DESC (superadmin).
func (s *Service) ListUsers(ctx context.Context, userID string) ([]AdminUser, error) {
	if err := s.checkSuperadmin(ctx, userID); err != nil {
		return nil, err
	}
	rows, err := s.q.ListAdminUsers(ctx)
	if err != nil {
		return nil, err
	}
	users := make([]AdminUser, 0, len(rows))
	for _, r := range rows {
		users = append(users, AdminUser{
			ID:             r.ID,
			Name:           textPtr(r.Name),
			Email:          r.Email,
			Username:       textPtr(r.Username),
			Role:           r.Role,
			IsCertified:    r.IsCertified,
			IsShadowbanned: r.IsShadowbanned,
			IsSuspended:    r.IsSuspended,
			SuspendReason:  textPtr(r.SuspendReason),
			Subdomain:      textPtr(r.PublisherSubdomain),
			CreatedAt:      r.CreatedAt.Time.Format(time.RFC3339),
			UpdatedAt:      r.UpdatedAt.Time.Format(time.RFC3339),
		})
	}
	return users, nil
}

// GetUser retourne le détail d'un utilisateur + revenus (superadmin).
// ErrNotFound si l'utilisateur n'existe pas.
func (s *Service) GetUser(ctx context.Context, userID, targetID string) (*AdminUserDetail, error) {
	if err := s.checkSuperadmin(ctx, userID); err != nil {
		return nil, err
	}
	row, err := s.q.GetAdminUser(ctx, targetID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, pgx.ErrNoRows
		}
		return nil, err
	}
	var targetUUID pgtype.UUID
	if err := targetUUID.Scan(targetID); err != nil {
		return nil, err
	}
	rev, err := s.q.GetAdminUserRevenue(ctx, targetUUID)
	if err != nil {
		return nil, err
	}
	return &AdminUserDetail{
		ID:                 row.ID,
		Name:               textPtr(row.Name),
		Email:              row.Email,
		Username:           textPtr(row.Username),
		Role:               row.Role,
		IsCertified:        row.IsCertified,
		IsShadowbanned:     row.IsShadowbanned,
		IsSuspended:        row.IsSuspended,
		SuspendReason:      textPtr(row.SuspendReason),
		LogoURL:            textPtr(row.LogoUrl),
		PublisherID:        textPtr(row.PublisherId),
		Subdomain:          textPtr(row.Subdomain),
		PublisherName:      textPtr(row.PublisherName),
		ArticlesCount:      row.ArticlesCount,
		SubscribersCount:   row.SubscribersCount,
		WalletTransactions: row.WalletTransactionsCount,
		RevenueCents:       rev,
		CreatedAt:          row.CreatedAt.Time.Format(time.RFC3339),
	}, nil
}

// UpdateModeration applique les mises à jour de modération (superadmin).
func (s *Service) UpdateModeration(ctx context.Context, userID, targetID string, in ModerationInput) (*AdminUser, error) {
	if err := s.checkSuperadmin(ctx, userID); err != nil {
		return nil, err
	}

	// Lecture de l'état actuel pour ne modifier que ce qui est fourni.
	cur, err := s.q.GetAdminUser(ctx, targetID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, pgx.ErrNoRows
		}
		return nil, err
	}

	isCertified := cur.IsCertified
	if in.IsCertified != nil {
		isCertified = *in.IsCertified
	}
	isShadowbanned := cur.IsShadowbanned
	if in.IsShadowbanned != nil {
		isShadowbanned = *in.IsShadowbanned
	}
	// Shadowban motivé et borné (fiche 06 §6) : activer l'invisibilité sans
	// motif ni fin est refusé — c'est exactement l'opacité punitive interdite.
	// Couper l'invisibilité efface motif et échéances (pas de résidu punitif).
	shadowbanReason := cur.ShadowbanReason
	shadowbanUntil := cur.ShadowbanUntil
	shadowbanReviewAt := cur.ShadowbanReviewAt
	if in.IsShadowbanned != nil && *in.IsShadowbanned && !cur.IsShadowbanned {
		if strings.TrimSpace(strOrNil(in.ShadowbanReason)) == "" {
			return nil, fmt.Errorf("%w : un shadowban exige un motif (mesure punitive invisible)", errInvalidModeration)
		}
		until, err := parseShadowbanTime(in.ShadowbanUntil)
		if err != nil || until.IsZero() || !until.After(time.Now()) {
			return nil, fmt.Errorf("%w : un shadowban exige une échéance future (levée automatique)", errInvalidModeration)
		}
		shadowbanReason = pgtype.Text{String: strings.TrimSpace(strOrNil(in.ShadowbanReason)), Valid: true}
		shadowbanUntil = pgtype.Timestamp{Time: until, Valid: true}
		if reviewAt, err := parseShadowbanTime(in.ShadowbanReviewAt); err == nil && !reviewAt.IsZero() {
			shadowbanReviewAt = pgtype.Timestamp{Time: reviewAt, Valid: true}
		}
	}
	if in.IsShadowbanned != nil && !*in.IsShadowbanned {
		shadowbanReason = pgtype.Text{}
		shadowbanUntil = pgtype.Timestamp{}
		shadowbanReviewAt = pgtype.Timestamp{}
	}
	isSuspended := cur.IsSuspended
	if in.IsSuspended != nil {
		isSuspended = *in.IsSuspended
	}
	suspendReason := cur.SuspendReason
	if in.SuspendReason != nil {
		suspendReason = pgtype.Text{String: *in.SuspendReason, Valid: true}
	}
	// Réactivation → raison effacée.
	if isSuspended == false && in.IsSuspended != nil {
		suspendReason = pgtype.Text{}
	}

	res, err := s.q.UpdateAdminUserModeration(ctx, db.UpdateAdminUserModerationParams{
		ID:                targetID,
		IsCertified:       isCertified,
		IsShadowbanned:    isShadowbanned,
		IsSuspended:       isSuspended,
		SuspendReason:     suspendReason,
		ShadowbanReason:   shadowbanReason,
		ShadowbanUntil:    shadowbanUntil,
		ShadowbanReviewAt: shadowbanReviewAt,
	})
	if err != nil {
		return nil, err
	}

	// Certification de la publication associée (le cas échéant).
	if in.PublisherCertified != nil && cur.PublisherId.Valid {
		if _, err := s.q.UpdatePublisherCertified(ctx, db.UpdatePublisherCertifiedParams{
			ID:          cur.PublisherId.String,
			IsCertified: *in.PublisherCertified,
		}); err != nil {
			return nil, err
		}
	}

	if isShadowbanned != cur.IsShadowbanned || isSuspended != cur.IsSuspended || isCertified != cur.IsCertified {
		s.invalidateTrust(ctx, targetID)
	}

	s.logAudit(ctx, userID, "moderation.update", "user", targetID, map[string]any{
		"isCertified": isCertified, "isShadowbanned": isShadowbanned,
		"isSuspended": isSuspended, "suspendReason": suspendReason.String,
		"shadowbanReason": shadowbanReason.String, "shadowbanUntil": shadowbanUntil.Time,
	})

	// Notification de sanction : motif, durée et lien de recours. Un compte
	// déjà sanctionné n'est pas re-notifié à chaque modification annexe.
	if s.pool != nil {
		if isSuspended && !cur.IsSuspended {
			reason := strings.TrimSpace(suspendReason.String)
			if reason == "" {
				reason = "non précisé"
			}
			_ = notifications.NotifyModeration(ctx, s.pool, notifications.ModerationNotice{
				Kind:        notifications.ModerationKindSanction,
				RecipientID: targetID,
				Title:       "Votre compte a été suspendu",
				Message:     "Votre compte est suspendu. Motif : " + reason + ". Durée : jusqu'à nouvel examen. Vous pouvez contester cette mesure depuis la page Recours (/appeals).",
				URL:         "/appeals",
			})
		}
		if isShadowbanned && !cur.IsShadowbanned {
			reason := strings.TrimSpace(shadowbanReason.String)
			if reason == "" {
				reason = "non précisé"
			}
			duration := "non précisée"
			if shadowbanUntil.Valid {
				duration = "jusqu'au " + shadowbanUntil.Time.UTC().Format("02/01/2006 15:04 UTC")
			}
			_ = notifications.NotifyModeration(ctx, s.pool, notifications.ModerationNotice{
				Kind:        notifications.ModerationKindSanction,
				RecipientID: targetID,
				Title:       "Votre compte est limité",
				Message:     "La diffusion de votre compte est limitée. Motif : " + reason + ". Durée : " + duration + ". Vous pouvez contester cette mesure depuis la page Recours (/appeals).",
				URL:         "/appeals",
			})
		}
	}

	return &AdminUser{
		ID:             res.ID,
		Name:           textPtr(cur.Name),
		Email:          cur.Email,
		Username:       textPtr(cur.Username),
		Role:           res.Role,
		IsCertified:    res.IsCertified,
		IsShadowbanned: res.IsShadowbanned,
		IsSuspended:    res.IsSuspended,
		SuspendReason:  textPtr(res.SuspendReason),
		Subdomain:      textPtr(cur.Subdomain),
		CreatedAt:      cur.CreatedAt.Time.Format(time.RFC3339),
		UpdatedAt:      time.Now().UTC().Format(time.RFC3339),
	}, nil
}

func textPtr(t pgtype.Text) *string {
	if !t.Valid {
		return nil
	}
	v := t.String
	return &v
}

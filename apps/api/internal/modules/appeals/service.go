// Package appeals — recours des utilisateurs contre les mesures anti-abus
// visant leur compte (tranche 6, amorce). Mince par construction :
// l'identité vient du JWT, les règles vivent dans le package abuse — ce
// module ne décide rien, il constate qui parle.
package appeals

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/qoefi/api/internal/abuse"
	"github.com/qoefi/api/internal/notifications"
	"github.com/qoefi/api/internal/trust"
)

// Service porte les opérations recours côté utilisateur.
type Service struct {
	pool     abuse.SignalDB
	trustSvc *trust.Service
}

// NewService construit le service (pool concret : requêtes multi-lignes).
// Si pool est nil, l'interface reste nil (évite le piège du typed-nil en Go).
func NewService(pool *pgxpool.Pool) *Service {
	var db abuse.SignalDB
	if pool != nil {
		db = pool
	}
	return &Service{pool: db}
}

// NewServiceWithDB construit le service sur une interface abuse.SignalDB.
func NewServiceWithDB(db abuse.SignalDB) *Service {
	return &Service{pool: db}
}

// SetTrustService branche le cache Trust pour invalidation temps réel.
func (s *Service) SetTrustService(ts *trust.Service) { s.trustSvc = ts }

// OpenAppeal ouvre un recours pour soi (le sujet contesté doit être soi-même
// — vérifié dans abuse, pas ici : même en forgeant le corps, on ne conteste
// que pour soi). L'ouverture NE LÈVE RIEN.
func (s *Service) OpenAppeal(ctx context.Context, userID, subjectType, subjectID, message string) (abuse.Appeal, error) {
	a, err := abuse.OpenAppeal(ctx, s.pool, subjectType, subjectID, userID, message, time.Now())
	if err != nil {
		return abuse.Appeal{}, err
	}
	if s.pool != nil {
		dueAt := time.Now().UTC().Add(abuse.AppealDecisionSLA)
		_ = notifications.NotifyModeration(ctx, s.pool, notifications.ModerationNotice{
			Kind:        notifications.ModerationKindAppealOpened,
			RecipientID: userID,
			Title:       "Recours enregistré",
			Message:     "Votre recours a bien été enregistré. Nous vous répondrons sous 72 heures (échéance : " + dueAt.Format("02/01/2006 15:04 UTC") + "). Suivez le dossier sur la page Recours (/appeals).",
			URL:         "/appeals",
			DueAt:       &dueAt,
		})
	}
	return a, nil
}

// ListAppeals renvoie les dossiers de l'utilisateur (les siens uniquement).
func (s *Service) ListAppeals(ctx context.Context, userID string, limit, offset int) ([]abuse.Appeal, int, error) {
	return abuse.ListUserAppeals(ctx, s.pool, userID, limit, offset)
}

// GetAppeal relit un dossier de l'utilisateur (pas ceux d'autrui : 404, pas
// de fuite d'existence — l'identifiant est un UUID non devinable).
func (s *Service) GetAppeal(ctx context.Context, userID, id string) (abuse.Appeal, error) {
	a, err := abuse.GetAppeal(ctx, s.pool, id)
	if err != nil {
		return abuse.Appeal{}, err
	}
	if a.OpenedBy != userID {
		return abuse.Appeal{}, abuse.ErrAppealNotFound
	}
	return a, nil
}

// AddMessage ajoute un message de l'utilisateur à SON dossier (clos = refusé,
// rouvrir = nouveau recours).
func (s *Service) AddMessage(ctx context.Context, userID, id, body string) (abuse.Appeal, error) {
	a, err := s.GetAppeal(ctx, userID, id)
	if err != nil {
		return abuse.Appeal{}, err
	}
	return abuse.AddUserMessage(ctx, s.pool, a.ID, userID, body, time.Now())
}

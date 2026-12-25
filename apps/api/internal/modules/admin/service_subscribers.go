package admin

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/qoefi/api/internal/adminauthz"
)

// PausedSubscriber décrit un abonné newsletter mis en pause automatiquement
// pour inactivité (aucune activité depuis 180 jours, puis 30 jours sans
// réaction au rappel). Réactivable manuellement par le staff.
type PausedSubscriber struct {
	ID                       string  `json:"id"`
	Email                    string  `json:"email"`
	PublisherID              string  `json:"publisherId"`
	PublisherName            string  `json:"publisherName"`
	PausedAt                 *string `json:"pausedAt"`
	InactivityReminderSentAt *string `json:"inactivityReminderSentAt"`
	LastActivityAt           *string `json:"lastActivityAt"`
	ConfirmedAt              *string `json:"confirmedAt"`
	Locale                   string  `json:"locale"`
}

var errSubscriberNotPaused = errors.New("abonné non mis en pause")

func formatNullableTimestamp(ts pgtype.Timestamp) *string {
	if !ts.Valid {
		return nil
	}
	v := ts.Time.UTC().Format(time.RFC3339)
	return &v
}

// ListPausedSubscribers liste les abonnés actuellement en pause, plus récents
// d'abord. Capacité admin.subscriptions.read ; lecture réservée au superadmin
// comme le reste des données d'abonnement.
func (s *Service) ListPausedSubscribers(ctx context.Context, userID string, limit, offset int) ([]PausedSubscriber, int, error) {
	if err := s.checkSuperadmin(ctx, userID); err != nil {
		return nil, 0, err
	}
	if s.pool == nil {
		return nil, 0, errors.New("base de données indisponible")
	}
	if limit <= 0 {
		limit = 50
	}
	if limit > 200 {
		limit = 200
	}
	if offset < 0 {
		offset = 0
	}

	var total int
	if err := s.pool.QueryRow(ctx, `SELECT COUNT(*)::int FROM "Subscriber" WHERE "isPaused" = true`).Scan(&total); err != nil {
		return nil, 0, err
	}

	rows, err := s.pool.Query(ctx, `
		SELECT s.id, s.email, s."publisherId", COALESCE(p.name, ''),
		       s."pausedAt", s."inactivityReminderSentAt", s."lastActivityAt",
		       s."confirmedAt", COALESCE(s.locale, 'fr')
		FROM "Subscriber" s
		LEFT JOIN "Publisher" p ON p.id = s."publisherId"
		WHERE s."isPaused" = true
		ORDER BY s."pausedAt" DESC NULLS LAST, s."createdAt" DESC
		LIMIT $1 OFFSET $2`, limit, offset)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()

	items := []PausedSubscriber{}
	for rows.Next() {
		var item PausedSubscriber
		var pausedAt, reminderAt, lastActivityAt, confirmedAt pgtype.Timestamp
		if err := rows.Scan(&item.ID, &item.Email, &item.PublisherID, &item.PublisherName,
			&pausedAt, &reminderAt, &lastActivityAt, &confirmedAt, &item.Locale); err != nil {
			return nil, 0, err
		}
		item.PausedAt = formatNullableTimestamp(pausedAt)
		item.InactivityReminderSentAt = formatNullableTimestamp(reminderAt)
		item.LastActivityAt = formatNullableTimestamp(lastActivityAt)
		item.ConfirmedAt = formatNullableTimestamp(confirmedAt)
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	return items, total, nil
}

// ReactivateSubscriber sort un abonné de la pause d'inactivité : il redevient
// destinataire de la newsletter, son rappel est remis à zéro et sa dernière
// activité est datée maintenant pour repartir d'un cycle complet. Seul un
// abonné réellement en pause peut être réactivé : on ne réabonne jamais
// quelqu'un qui s'est désabonné. L'acte est journalisé (avant/après).
func (s *Service) ReactivateSubscriber(ctx context.Context, actorID, subscriberID string) (*PausedSubscriber, error) {
	if err := s.checkSuperadmin(ctx, actorID); err != nil {
		return nil, err
	}
	if s.pool == nil {
		return nil, errors.New("base de données indisponible")
	}
	subscriberID = strings.TrimSpace(subscriberID)
	if subscriberID == "" {
		return nil, pgx.ErrNoRows
	}

	var before PausedSubscriber
	var isPaused, receiveArticles bool
	var pausedAt, reminderAt, lastActivityAt, confirmedAt pgtype.Timestamp
	err := s.pool.QueryRow(ctx, `
		SELECT s.id, s.email, s."publisherId", COALESCE(p.name, ''),
		       s."isPaused", s."receiveArticles",
		       s."pausedAt", s."inactivityReminderSentAt", s."lastActivityAt",
		       s."confirmedAt", COALESCE(s.locale, 'fr')
		FROM "Subscriber" s
		LEFT JOIN "Publisher" p ON p.id = s."publisherId"
		WHERE s.id = $1`, subscriberID).Scan(
		&before.ID, &before.Email, &before.PublisherID, &before.PublisherName,
		&isPaused, &receiveArticles,
		&pausedAt, &reminderAt, &lastActivityAt, &confirmedAt, &before.Locale)
	if err != nil {
		return nil, err
	}
	if !isPaused {
		return nil, errSubscriberNotPaused
	}
	before.PausedAt = formatNullableTimestamp(pausedAt)
	before.InactivityReminderSentAt = formatNullableTimestamp(reminderAt)
	before.LastActivityAt = formatNullableTimestamp(lastActivityAt)
	before.ConfirmedAt = formatNullableTimestamp(confirmedAt)

	var updated PausedSubscriber
	var newLastActivityAt, newConfirmedAt pgtype.Timestamp
	err = s.pool.QueryRow(ctx, `
		UPDATE "Subscriber"
		SET "receiveArticles" = true,
		    "isPaused" = false,
		    "pausedAt" = NULL,
		    "pauseReason" = NULL,
		    "inactivityReminderSentAt" = NULL,
		    "lastActivityAt" = now(),
		    "updatedAt" = now()
		WHERE id = $1
		RETURNING id, email, "publisherId", "confirmedAt", "lastActivityAt", locale`,
		subscriberID).Scan(&updated.ID, &updated.Email, &updated.PublisherID,
		&newConfirmedAt, &newLastActivityAt, &updated.Locale)
	if err != nil {
		return nil, err
	}
	updated.PublisherName = before.PublisherName
	updated.ConfirmedAt = formatNullableTimestamp(newConfirmedAt)
	updated.LastActivityAt = formatNullableTimestamp(newLastActivityAt)
	// PausedAt et InactivityReminderSentAt restent nuls : pause et rappel effacés.

	s.logSubscriptionAudit(ctx, actorID, "subscriber.reactivate", "subscriber", subscriberID,
		string(adminauthz.SubscriptionsWrite), "réactivation manuelle d'un abonné en pause",
		map[string]any{
			"isPaused": isPaused, "receiveArticles": receiveArticles,
			"pausedAt": before.PausedAt, "reason": "inactivity",
			"inactivityReminderSentAt": before.InactivityReminderSentAt,
		},
		map[string]any{
			"isPaused": false, "receiveArticles": true,
			"pausedAt": (*string)(nil), "inactivityReminderSentAt": (*string)(nil),
			"lastActivityAt": updated.LastActivityAt,
		})
	return &updated, nil
}

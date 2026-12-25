package posts

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

var (
	// ErrScheduleForbidden : la pensée appartient à un autre auteur.
	ErrScheduleForbidden = errors.New("accès refusé")
	// ErrSchedulePublished : une pensée déjà publiée ne se replanifie pas.
	ErrSchedulePublished = errors.New("pensée déjà publiée")
)

// ScheduleError porte un message de validation (HTTP 400).
type ScheduleError struct {
	Message string
}

func (e *ScheduleError) Error() string { return e.Message }

// ScheduleThought programme une pensée (isDraft=false + scheduledAt futur :
// le fil la publie automatiquement à l'échéance via son filtre
// `scheduledAt <= now()`) ou la repasse en brouillon (scheduledAt null).
//
// Une pensée en brouillon qui reçoit une date quitte la liste des brouillons
// et devient « programmée ». Annuler la programmation la remet en brouillon.
// Une pensée déjà publiée (ou dont l'échéance est passée) est refusée.
func (s *Service) ScheduleThought(ctx context.Context, postID, userID string, scheduledAt *time.Time) error {
	if s.pool == nil {
		return errors.New("service posts sans base")
	}
	if strings.TrimSpace(userID) == "" {
		return ErrScheduleForbidden
	}
	var (
		authorID    string
		isDraft     bool
		scheduledPG pgtype.Timestamp
		parentID    pgtype.Text
		deletedAt   pgtype.Timestamp
	)
	err := s.pool.QueryRow(ctx, `
		SELECT "authorId"::text, "isDraft", "scheduledAt", "parentId", "deletedAt"
		FROM "Post" WHERE id = $1`, postID).
		Scan(&authorID, &isDraft, &scheduledPG, &parentID, &deletedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return errThoughtNotFound
	}
	if err != nil {
		return err
	}
	if deletedAt.Valid {
		return errThoughtNotFound
	}
	if authorID != userID {
		return ErrScheduleForbidden
	}
	if parentID.Valid {
		return &ScheduleError{Message: "Seules les pensées autonomes peuvent être programmées."}
	}

	now := time.Now().UTC()
	activeSchedule := !isDraft && scheduledPG.Valid && scheduledPG.Time.UTC().After(now)

	if scheduledAt == nil {
		switch {
		case isDraft:
			// Déjà en brouillon : on nettoie une éventuelle date résiduelle.
			if scheduledPG.Valid {
				if _, err := s.pool.Exec(ctx, `
					UPDATE "Post" SET "scheduledAt" = NULL, "updatedAt" = now()
					WHERE id = $1 AND "authorId" = $2::uuid`, postID, userID); err != nil {
					return err
				}
			}
			return nil
		case activeSchedule:
			if _, err := s.pool.Exec(ctx, `
				UPDATE "Post" SET "isDraft" = true, "scheduledAt" = NULL, "updatedAt" = now()
				WHERE id = $1 AND "authorId" = $2::uuid`, postID, userID); err != nil {
				return err
			}
			s.invalidateFeedCaches(ctx, userID)
			return nil
		default:
			return ErrSchedulePublished
		}
	}

	if !scheduledAt.UTC().After(now) {
		return &ScheduleError{Message: "La date de programmation doit être dans le futur."}
	}
	if !isDraft && !activeSchedule {
		return ErrSchedulePublished
	}
	if _, err := s.pool.Exec(ctx, `
		UPDATE "Post" SET "isDraft" = false, "scheduledAt" = $2, "updatedAt" = now()
		WHERE id = $1 AND "authorId" = $3::uuid`,
		postID, scheduledAt.UTC(), userID); err != nil {
		return err
	}
	s.invalidateFeedCaches(ctx, userID)
	return nil
}

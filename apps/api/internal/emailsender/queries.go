package emailsender

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	db "github.com/qoefi/api/internal/database"
)

// EnsureForPublisher crée (au premier besoin) puis retourne l'identité
// d'envoi active d'une publication. Une identité retirée (publication
// supprimée) n'est jamais réattribuée : la requête `get` ne lit que les
// identités encore attachées à cette publication.
func EnsureForPublisher(ctx context.Context, q *db.Queries, publisherID string) (string, error) {
	get := func(ctx context.Context, pub string) (string, error) {
		row, err := q.GetEmailSenderIdentityByPublisher(ctx, pgtype.Text{String: pub, Valid: true})
		if errors.Is(err, pgx.ErrNoRows) {
			return "", nil
		}
		if err != nil {
			return "", err
		}
		if row.Status != "active" {
			return "", nil
		}
		return row.LocalPart, nil
	}
	create := func(ctx context.Context, pub, local string) (int64, error) {
		return q.CreateEmailSenderIdentity(ctx, db.CreateEmailSenderIdentityParams{
			PublisherId: pgtype.Text{String: pub, Valid: true},
			LocalPart:   local,
		})
	}
	return EnsureIdentity(ctx, get, create, nil, publisherID)
}

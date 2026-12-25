package creator

import (
	"context"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
	db "github.com/qoefi/api/internal/database"
	"github.com/qoefi/api/internal/modules/mediaassets"
)

// ServiceQuerier est le queryer du handler créateur : le Querier sqlc
// généré. Abstrait pour permettre aux tests d'injecter des erreurs sur des
// méthodes précises (branches « return err » autrement inaccessibles).
type ServiceQuerier interface {
	db.Querier
}

var _ ServiceQuerier = (*db.Queries)(nil)

// pooler est la surface minimale de *pgxpool.Pool utilisée par le handler
// (requêtes brutes hors sqlc). Abstrait pour les mêmes raisons.
type pooler interface {
	Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error)
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

var _ pooler = (*pgxpool.Pool)(nil)

// mediaassetsListOptions construit les options de la médiathèque à partir des
// paramètres HTTP déjà validés (limite/curseur bornés par parseLimitCursor).
func mediaassetsListOptions(query, targetType string, limit, offset int) mediaassets.ListOptions {
	return mediaassets.ListOptions{
		Query:      query,
		TargetType: targetType,
		Limit:      int32(limit),
		Offset:     int32(offset),
	}
}

// itoa évite d'importer strconv dans plusieurs fichiers du même package.
func itoa(v int) string {
	if v == 0 {
		return "0"
	}
	neg := v < 0
	if neg {
		v = -v
	}
	var buf [20]byte
	i := len(buf)
	for v > 0 {
		i--
		buf[i] = byte('0' + v%10)
		v /= 10
	}
	if neg {
		i--
		buf[i] = '-'
	}
	return string(buf[i:])
}

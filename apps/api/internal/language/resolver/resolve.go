// Package resolver lit les préférences de langue d'un lecteur.
//
// Il est séparé du paquet language pour que les règles pures (normalisation,
// comparaison, ranking, prédicats) ne dépendent pas de pgx : eligibility peut
// les importer sans traîner un pool dans son graphe de dépendances. Les
// appelants qui disposent d'une connexion (feed, search, users) passent ici.
package resolver

import (
	"context"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/qoefi/api/internal/language"
)

// Querier est la surface minimale de lecture utilisée par Resolve. *pgxpool.Pool
// et *pgx.Conn l'implémentent ; les tests peuvent injecter un double.
type Querier interface {
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

const inferenceWindowDays = 30
const inferenceMinSignals = 3

// Resolve lit les préférences d'un lecteur en DEUX requêtes : la ligne User
// (langues déclarées + langue de profil) puis les langues inférées des 30
// derniers jours (lectures et likes, seuil de 3 signaux).
//
// C'est l'unique lecture des préférences : le feed, la recherche et les
// réglages passent tous par ici. Un utilisateur vide rend des listes vides
// (fail-open), pas une erreur. Une erreur base est remontée : l'appelant décide
// de la dégrader (les flux la journalisent et continuent sans boost).
func Resolve(ctx context.Context, q Querier, userID string) (language.Preferences, error) {
	p := language.Preferences{Declared: []string{}, Detected: []string{}, Effective: []string{}}
	if q == nil || strings.TrimSpace(userID) == "" {
		return p, nil
	}

	uid := pgtype.UUID{}
	if err := uid.Scan(strings.TrimSpace(userID)); err != nil || !uid.Valid {
		return p, nil
	}

	var declared []string
	var langCode string
	if err := q.QueryRow(ctx, `
		SELECT COALESCE("readingLanguages", ARRAY[]::TEXT[]), COALESCE("languageCode", '')
		FROM "User"
		WHERE id = $1`, uid).Scan(&declared, &langCode); err != nil {
		return p, err
	}
	p.Declared = language.CanonicalAll(declared)

	rows, err := q.Query(ctx, `
		SELECT lang FROM (
			SELECT language_base(a."language") AS lang
			FROM "ReadingSession" rs
			JOIN "Article" a ON a.id = rs."articleId"
			WHERE rs."userId" = $1
			  AND rs."createdAt" >= now() - make_interval(days => $2)
			  AND a."language" <> ''
			UNION ALL
			SELECT language_base(p."language") AS lang
			FROM "Interaction" i
			JOIN "Post" p ON p.id = i."targetId"
			WHERE i."userId" = $1
			  AND i.kind = 'LIKE'
			  AND i."targetType" = 'POST'
			  AND i."createdAt" >= now() - make_interval(days => $2)
			  AND p."language" <> ''
			UNION ALL
			SELECT language_base(a."language") AS lang
			FROM "Interaction" i
			JOIN "Article" a ON a.id = i."targetId"
			WHERE i."userId" = $1
			  AND i.kind = 'LIKE'
			  AND i."targetType" = 'ARTICLE'
			  AND i."createdAt" >= now() - make_interval(days => $2)
			  AND a."language" <> ''
		) signals
		WHERE lang <> ''
		GROUP BY lang
		HAVING COUNT(*) >= $3
		ORDER BY COUNT(*) DESC, lang ASC`, uid, inferenceWindowDays, inferenceMinSignals)
	if err != nil {
		return p, err
	}
	defer rows.Close()

	detected := make([]string, 0, 3)
	for rows.Next() {
		var l string
		if err := rows.Scan(&l); err != nil {
			return p, err
		}
		detected = append(detected, l)
	}
	if err := rows.Err(); err != nil {
		return p, err
	}
	p.Detected = detected
	p.Effective = language.Merge(p.Declared, langCode, detected)
	return p, nil
}

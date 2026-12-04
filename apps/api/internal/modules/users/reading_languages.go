package users

import (
	"context"
	"regexp"
	"strings"

	"github.com/jackc/pgx/v5/pgxpool"
)

const maxReadingLanguages = 10

// bcp47Pattern valide un code de langue BCP-47 simple (ex. "fr", "en-us", "pt-br").
var bcp47Pattern = regexp.MustCompile(`^[a-z]{2,3}(-[a-z0-9]{2,8})*$`)

// normalizeReadingLanguages nettoie, valide et déduplique un tableau de codes
// BCP-47 (minuscule, trim, max 10 entrées). Les chaînes vides sont ignorées.
func normalizeReadingLanguages(raw []string) ([]string, error) {
	seen := make(map[string]struct{}, len(raw))
	out := make([]string, 0, len(raw))
	for _, entry := range raw {
		code := strings.ToLower(strings.TrimSpace(entry))
		code = strings.ReplaceAll(code, "_", "-")
		if code == "" {
			continue
		}
		if len(code) > 10 || !bcp47Pattern.MatchString(code) {
			return nil, invalid("Code de langue invalide (format BCP-47 attendu, ex. fr, en, es).")
		}
		if _, dup := seen[code]; dup {
			continue
		}
		if len(out) >= maxReadingLanguages {
			return nil, invalid("Maximum 10 langues de lecture autorisées.")
		}
		seen[code] = struct{}{}
		out = append(out, code)
	}
	return out, nil
}

// mergeReadingLanguages fusionne les langues explicites du lecteur (ou à défaut
// sa langue de profil `languageCode`) avec les langues inférées de ses lectures
// et likes récents, en dédupliquant sur la sous-étiquette principale.
func mergeReadingLanguages(explicit []string, fallbackLangCode string, inferred []string) []string {
	seen := make(map[string]struct{})
	out := make([]string, 0, len(explicit)+len(inferred)+1)
	add := func(raw string) {
		code := strings.ToLower(strings.TrimSpace(raw))
		code = strings.ReplaceAll(code, "_", "-")
		if code == "" {
			return
		}
		base := code
		if i := strings.IndexByte(base, '-'); i >= 0 {
			base = base[:i]
		}
		if base == "" {
			return
		}
		if _, ok := seen[base]; ok {
			return
		}
		seen[base] = struct{}{}
		out = append(out, code)
	}

	if len(explicit) > 0 {
		for _, l := range explicit {
			add(l)
		}
	} else if fallbackLangCode != "" {
		add(fallbackLangCode)
	}
	for _, l := range inferred {
		add(l)
	}
	return out
}

// EffectiveReadingLanguages retourne les langues de lecture effectives d'un
// utilisateur : ses langues déclarées (`User."readingLanguages"`, ou à défaut
// `[User."languageCode"]`) fusionnées avec les langues inférées de ses 30
// derniers jours de lectures (`ReadingSession`) et likes (`Interaction` LIKE
// sur `Post` ou `Article`, seuil `COUNT(*) >= 3`).
//
// Fonction de paquet : le moteur de feed l'appelle avec son propre pool, sans
// dupliquer la règle de fusion.
func EffectiveReadingLanguages(ctx context.Context, pool *pgxpool.Pool, userID string) ([]string, error) {
	if pool == nil || strings.TrimSpace(userID) == "" {
		return []string{}, nil
	}

	var explicit []string
	var langCode string
	uid := toUUID(userID)
	if err := pool.QueryRow(ctx, `
		SELECT COALESCE("readingLanguages", ARRAY[]::TEXT[]), COALESCE("languageCode", '')
		FROM "User"
		WHERE id = $1`, uid).Scan(&explicit, &langCode); err != nil {
		return nil, err
	}

	rows, err := pool.Query(ctx, `
		SELECT lang FROM (
			SELECT LOWER(SPLIT_PART(REPLACE(a."language", '_', '-'), '-', 1)) AS lang
			FROM "ReadingSession" rs
			JOIN "Article" a ON a.id = rs."articleId"
			WHERE rs."userId" = $1
			  AND rs."createdAt" >= now() - interval '30 days'
			  AND a."language" <> ''
			UNION ALL
			SELECT LOWER(SPLIT_PART(REPLACE(p."language", '_', '-'), '-', 1)) AS lang
			FROM "Interaction" i
			JOIN "Post" p ON p.id = i."targetId"
			WHERE i."userId" = $1
			  AND i.kind = 'LIKE'
			  AND i."targetType" = 'POST'
			  AND i."createdAt" >= now() - interval '30 days'
			  AND p."language" <> ''
			UNION ALL
			SELECT LOWER(SPLIT_PART(REPLACE(a."language", '_', '-'), '-', 1)) AS lang
			FROM "Interaction" i
			JOIN "Article" a ON a.id = i."targetId"
			WHERE i."userId" = $1
			  AND i.kind = 'LIKE'
			  AND i."targetType" = 'ARTICLE'
			  AND i."createdAt" >= now() - interval '30 days'
			  AND a."language" <> ''
		) signals
		WHERE lang <> ''
		GROUP BY lang
		HAVING COUNT(*) >= 3
		ORDER BY COUNT(*) DESC, lang ASC`, uid)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var inferred []string
	for rows.Next() {
		var l string
		if err := rows.Scan(&l); err != nil {
			return nil, err
		}
		inferred = append(inferred, l)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	return mergeReadingLanguages(explicit, langCode, inferred), nil
}

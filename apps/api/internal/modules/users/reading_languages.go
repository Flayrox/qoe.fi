package users

import (
	"context"
	"errors"

	"github.com/qoefi/api/internal/language"
	"github.com/qoefi/api/internal/language/resolver"
)

// normalizeReadingLanguages traduit les erreurs du paquet language dans le
// ValidationError du module users. Toute la validation (BCP-47, doublons,
// maximum) vit dans language.NormalizeAll : ce fichier n'est qu'un adaptateur.
func normalizeReadingLanguages(raw []string) ([]string, error) {
	out, err := language.NormalizeAll(raw)
	switch {
	case err == nil:
		return out, nil
	case errors.Is(err, language.ErrInvalidCode):
		return nil, invalid("Code de langue invalide (format BCP-47 attendu, ex. fr, en, es).")
	case errors.Is(err, language.ErrTooMany):
		return nil, invalid("Maximum 10 langues de lecture autorisées.")
	default:
		return nil, err
	}
}

// ReadingLanguages expose les préférences résolues (déclarées, détectées,
// effectives) au handler GET /v1/me/reading-languages. Les réglages s'en
// servent pour montrer les langues inférées sans dupliquer la requête.
func (s *Service) ReadingLanguages(ctx context.Context, userID string) (language.Preferences, error) {
	return resolver.Resolve(ctx, s.pool, userID)
}

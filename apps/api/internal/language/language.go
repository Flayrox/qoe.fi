// Package language centralise TOUTES les règles de langue de lecture.
//
// Le filtre, le ranking, la recherche et les réglages parlaient chacun leur
// propre dialecte : validation BCP-47 dans users, comparaison dans eligibility,
// coefficients dans feed, aucune langue dans search. Ce paquet est désormais la
// seule source de vérité :
//
//   - NormalizeAll valide et nettoie les codes écrits par un lecteur ;
//   - Merge construit les langues effectives (déclarées + inférées) ;
//   - Match / Excluded portent la comparaison BCP-47 et le fail-open ;
//   - resolver.Resolve lit les préférences en base (sous-paquet resolver) ;
//   - Predicate produit le prédicat SQL canonique (voir sql.go) ;
//   - Affinity porte le boost de classement (voir rank.go) ;
//   - SearchFilter produit le filtre Meilisearch (voir search.go).
//
// Aucun appelant ne doit réimplémenter une de ces règles.
package language

import (
	"errors"
	"regexp"
	"strings"
)

// MaxReading est le nombre maximal de langues de lecture déclarées.
const MaxReading = 10

// ErrInvalidCode et ErrTooMany sont rendus par NormalizeAll. Les modules les
// traduisent dans leur propre type d'erreur (ValidationError côté users).
var (
	ErrInvalidCode = errors.New("code de langue invalide")
	ErrTooMany     = errors.New("trop de langues de lecture")
)

// bcp47Pattern valide un code BCP-47 simple (ex. "fr", "en-us", "pt-br").
var bcp47Pattern = regexp.MustCompile(`^[a-z]{2,3}(-[a-z0-9]{2,8})*$`)

// Base réduit un code BCP-47 à sa sous-étiquette principale : `fr-FR`,
// `FR_fr` et `fr` désignent la même langue pour le filtre et le ranking. Une
// valeur vide reste vide.
func Base(raw string) string {
	code := strings.ToLower(strings.TrimSpace(raw))
	code = strings.ReplaceAll(code, "_", "-")
	if i := strings.IndexByte(code, '-'); i >= 0 {
		code = code[:i]
	}
	return code
}

// Canonical normalise un code sans le valider : trim, minuscule, `_` → `-`.
// Sert à relire des valeurs historiques sans faire échouer un flux.
func Canonical(raw string) string {
	code := strings.ToLower(strings.TrimSpace(raw))
	return strings.ReplaceAll(code, "_", "-")
}

// NormalizeAll nettoie, valide et déduplique une liste de codes BCP-47 :
// minuscule, trim, max MaxReading entrées. Les chaînes vides sont ignorées.
// Une entrée invalide rend ErrInvalidCode ; la onzième rend ErrTooMany.
func NormalizeAll(raw []string) ([]string, error) {
	seen := make(map[string]struct{}, len(raw))
	out := make([]string, 0, len(raw))
	for _, entry := range raw {
		code := Canonical(entry)
		if code == "" {
			continue
		}
		if len(code) > 10 || !bcp47Pattern.MatchString(code) {
			return nil, ErrInvalidCode
		}
		if _, dup := seen[code]; dup {
			continue
		}
		if len(out) >= MaxReading {
			return nil, ErrTooMany
		}
		seen[code] = struct{}{}
		out = append(out, code)
	}
	return out, nil
}

// CanonicalAll normalise sans valider et déduplique sur le code complet. Il
// sert à relire les préférences stockées : une valeur historique invalide ne
// doit jamais casser la résolution d'un flux.
func CanonicalAll(raw []string) []string {
	seen := make(map[string]struct{}, len(raw))
	out := make([]string, 0, len(raw))
	for _, entry := range raw {
		code := Canonical(entry)
		if code == "" {
			continue
		}
		if _, dup := seen[code]; dup {
			continue
		}
		seen[code] = struct{}{}
		out = append(out, code)
	}
	return out
}

// Merge fusionne les langues explicites (ou à défaut la langue de profil) avec
// les langues inférées, en dédupliquant sur la sous-étiquette principale. Une
// langue explicite gagne toujours sur une inférence de la même famille :
// `fr-FR` déclaré + `fr` inféré donne `fr-fr`.
func Merge(declared []string, fallback string, detected []string) []string {
	seen := make(map[string]struct{})
	out := make([]string, 0, len(declared)+len(detected)+1)
	add := func(raw string) {
		code := Canonical(raw)
		if code == "" {
			return
		}
		base := Base(code)
		if base == "" {
			return
		}
		if _, ok := seen[base]; ok {
			return
		}
		seen[base] = struct{}{}
		out = append(out, code)
	}

	if len(declared) > 0 {
		for _, l := range declared {
			add(l)
		}
	} else if fallback != "" {
		add(fallback)
	}
	for _, l := range detected {
		add(l)
	}
	return out
}

// Match indique si la langue d'un contenu appartient à l'ensemble fourni.
// `known` vaut false quand la langue du contenu est vide ; `matched` n'a de
// sens que si `known` est vrai.
func Match(content string, languages []string) (known, matched bool) {
	c := Base(content)
	if c == "" {
		return false, false
	}
	for _, raw := range languages {
		if Base(raw) == c {
			return true, true
		}
	}
	return true, false
}

// Excluded indique si la langue du contenu est absente de l'union des langues
// du lecteur. Fail-open si la langue du contenu ou les préférences sont vides.
func Excluded(content string, languages []string) bool {
	c := Base(content)
	if c == "" {
		return false
	}
	hasPreference := false
	for _, raw := range languages {
		if Base(raw) == "" {
			continue
		}
		hasPreference = true
		if Base(raw) == c {
			return false
		}
	}
	return hasPreference
}

// BaseList réduit chaque code à sa sous-étiquette et déduplique. Utile aux
// consommateurs qui comparent des langues de contenu déjà réduites (SQL,
// Meilisearch) : `fr-CA` déclaré doit filtrer `fr`.
func BaseList(raw []string) []string {
	seen := make(map[string]struct{}, len(raw))
	out := make([]string, 0, len(raw))
	for _, entry := range raw {
		base := Base(entry)
		if base == "" {
			continue
		}
		if _, dup := seen[base]; dup {
			continue
		}
		seen[base] = struct{}{}
		out = append(out, base)
	}
	return out
}

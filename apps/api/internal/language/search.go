package language

import (
	"fmt"
	"strings"
)

// SearchFilter construit l'expression de filtre Meilisearch des documents dont
// la langue appartient aux langues déclarées du lecteur.
//
// Les documents dont la langue est inconnue (`language NOT EXISTS`) restent
// visibles : c'est le fail-open du filtre, et cela couvre aussi un index pas
// encore réindexé avec le champ `language`. Une liste vide rend une expression
// vide : la recherche ne filtre pas.
//
// L'attribut est toujours une constante du code ; les valeurs sont des langues
// normalisées, mais les quotes sont tout de même neutralisées.
func SearchFilter(attribute string, languages []string) string {
	if len(languages) == 0 {
		return ""
	}
	seen := make(map[string]struct{}, len(languages))
	values := make([]string, 0, len(languages))
	for _, raw := range languages {
		code := Base(raw)
		if code == "" {
			continue
		}
		if _, ok := seen[code]; ok {
			continue
		}
		seen[code] = struct{}{}
		values = append(values, "'"+strings.ReplaceAll(code, "'", "''")+"'")
	}
	if len(values) == 0 {
		return ""
	}
	return fmt.Sprintf("(%s IN [%s] OR %s NOT EXISTS)", attribute, strings.Join(values, ", "), attribute)
}

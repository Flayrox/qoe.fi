package language

// Preferences est la vue complète des langues d'un lecteur.
//
// Declared est la seule liste qui filtre (`Filtering`). Effective est la liste
// qui classe (`Ranking`) : déclarées (ou langue de profil) + inférées. Detected
// ne contient que les inférences, pour l'affichage des réglages.
type Preferences struct {
	Declared  []string `json:"declared"`
	Detected  []string `json:"detected"`
	Effective []string `json:"effective"`
}

// Filtering retourne les langues qui doivent retirer du contenu, réduites à
// leur sous-étiquette (`fr-CA` → `fr`) car les requêtes comparent le contenu
// déjà réduit. Un tableau vide signifie fail-open.
func (p Preferences) Filtering() []string {
	if p.Declared == nil {
		return []string{}
	}
	return BaseList(p.Declared)
}

// Ranking retourne les langues qui modulent le classement. Un tableau vide
// laisse les scores intacts.
func (p Preferences) Ranking() []string {
	if p.Effective == nil {
		return []string{}
	}
	return p.Effective
}

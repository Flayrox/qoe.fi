// Package csvsafe neutralise les cellules qui seraient interprétées comme des
// formules par un tableur (Excel, LibreOffice, Sheets) à l'ouverture d'un CSV.
//
// Les exports contiennent des données contrôlées par des tiers (emails
// d'abonnés, motifs d'audit, métadonnées). Une cellule commençant par `=`,
// `+`, `-`, `@`, une tabulation ou un retour chariot peut déclencher une
// formule, voire une requête DDE sous Windows. On préfixe d'une apostrophe :
// le tableur affiche la valeur telle quelle et ne l'évalue pas.
package csvsafe

// Cell renvoie la valeur neutralisée pour une cellule CSV.
func Cell(value string) string {
	if value == "" {
		return value
	}
	switch value[0] {
	case '=', '+', '-', '@', '\t', '\r':
		return "'" + value
	default:
		return value
	}
}

// Row applique Cell à toutes les cellules d'une ligne.
func Row(values []string) []string {
	out := make([]string, len(values))
	for i, value := range values {
		out[i] = Cell(value)
	}
	return out
}

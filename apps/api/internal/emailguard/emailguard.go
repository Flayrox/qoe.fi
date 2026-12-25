// Package emailguard bloque les adresses e-mail jetables à l'inscription.
// La liste de domaines est reprise de packages/moderation (parité testée).
package emailguard

import "strings"

// Domain normalise le domaine d'une adresse e-mail (minuscules, sans point final).
func Domain(email string) string {
	email = strings.TrimSpace(strings.ToLower(email))
	at := strings.LastIndex(email, "@")
	if at < 0 || at == len(email)-1 {
		return ""
	}
	domain := strings.TrimSuffix(strings.TrimSpace(email[at+1:]), ".")
	return domain
}

// IsDisposable dit si le domaine de l'adresse est un fournisseur jetable connu.
func IsDisposable(email string) bool {
	domain := Domain(email)
	if domain == "" {
		return false
	}
	if _, ok := disposableDomains[domain]; ok {
		return true
	}
	// Sous-domaine d'un fournisseur jetable (ex. boite.yopmail.com).
	for i := strings.IndexByte(domain, '.'); i >= 0; {
		parent := domain[i+1:]
		if _, ok := disposableDomains[parent]; ok {
			return true
		}
		next := strings.IndexByte(parent, '.')
		if next < 0 {
			break
		}
		i = len(domain) - len(parent) + next
	}
	return false
}

// Domains retourne le nombre de domaines bloqués (diagnostic/test).
func Domains() int { return len(disposableDomains) }

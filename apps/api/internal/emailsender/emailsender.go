// Package emailsender porte l'identité d'envoi d'une publication sur le
// domaine de masse (send.qoe.fi).
//
// Règle produit : le pseudo (partie locale de l'adresse) est choisi une fois,
// unique, jamais réattribué — comme un nom d'utilisateur. Il ne dépend pas du
// nom de la publication : renommer la publication change le nom affiché, pas
// l'adresse. Si la publication est supprimée, le pseudo reste réservé (statut
// `retired`) et aucune autre publication ne peut le reprendre.
package emailsender

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"os"
	"regexp"
	"strings"

	"github.com/qoefi/api/internal/shared/identifier"
)

const (
	// DefaultDomain est le sous-domaine d'envoi des newsletters.
	DefaultDomain = "send.qoe.fi"
	// maxLocalLen est la limite RFC 5321 du local-part.
	maxLocalLen = 64
	// generateAttempts borne les essais de génération en cas de collision.
	generateAttempts = 8
)

var (
	// localRe reprend la règle du schéma : minuscules, chiffres, point et
	// tiret, sans point/tiret en début ou fin, sans double point.
	localRe = regexp.MustCompile(`^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$`)

	// ErrInvalidLocal signale un pseudo qui ne respecte pas le format.
	ErrInvalidLocal = errors.New("identifiant d'envoi invalide")
	// ErrReservedLocal signale un pseudo réservé par l'infrastructure.
	ErrReservedLocal = errors.New("identifiant d'envoi réservé")
	// ErrInvalidAddress : l'adresse calculée ne doit jamais être vide.
	ErrInvalidAddress = errors.New("adresse d'envoi invalide")

	// reservedLocal est la liste e-mail dédiée, en plus de la denylist
	// générale des identifiants (admin, support, mail, www…).
	reservedLocal = map[string]struct{}{
		"abuse": {}, "bounce": {}, "dmarc": {}, "dkim": {}, "help": {},
		"hostmaster": {}, "mailer-daemon": {}, "news": {}, "no-reply": {},
		"noreply": {}, "postmaster": {}, "relay": {}, "reply": {},
		"security": {}, "spf": {}, "unsubscribe": {}, "webmaster": {},
		"mta-sts": {}, "tls-rpt": {},
	}
)

// Domain retourne le domaine d'envoi (EMAIL_BULK_DOMAIN, défaut send.qoe.fi).
func Domain() string {
	d := strings.ToLower(strings.TrimSpace(os.Getenv("EMAIL_BULK_DOMAIN")))
	if d == "" {
		return DefaultDomain
	}
	return d
}

// NormalizeLocal normalise un pseudo (minuscules, sans espaces).
func NormalizeLocal(raw string) string {
	return strings.ToLower(strings.TrimSpace(raw))
}

// ValidateLocal vérifie le format et la liste de réservation.
func ValidateLocal(raw string) error {
	local := NormalizeLocal(raw)
	if local == "" || len(local) > maxLocalLen || !localRe.MatchString(local) || strings.Contains(local, "..") {
		return ErrInvalidLocal
	}
	if IsReserved(local) {
		return ErrReservedLocal
	}
	return nil
}

// IsReserved indique si le pseudo appartient à l'infrastructure ou à la
// denylist générale des identifiants.
func IsReserved(raw string) bool {
	local := NormalizeLocal(raw)
	if _, ok := reservedLocal[local]; ok {
		return true
	}
	return identifier.IsReserved(local)
}

// Address construit l'adresse complète `<local>@<domaine>`.
func Address(local string) string {
	local = NormalizeLocal(local)
	if local == "" {
		return ""
	}
	return local + "@" + Domain()
}

// FromHeader construit l'en-tête From RFC 5322 avec le nom affiché de la
// publication (modifiable) et l'adresse fixe.
func FromHeader(displayName, local string) string {
	addr := Address(local)
	if addr == "" {
		return ""
	}
	name := strings.TrimSpace(displayName)
	if name == "" {
		return addr
	}
	return fmt.Sprintf("%s <%s>", name, addr)
}

// GenerateLocal tire un pseudo opaque (préfixe « p- » suivi de 8 hex).
// Volontairement indépendant du nom ou du slug de la publication.
func GenerateLocal() (string, error) {
	var raw [4]byte
	if _, err := rand.Read(raw[:]); err != nil {
		return "", err
	}
	return "p-" + hex.EncodeToString(raw[:]), nil
}

// EnsureIdentity retourne le pseudo de la publication, en le créant au
// premier besoin. Deux protections : le pseudo est unique globalement (ON
// CONFLICT DO NOTHING) et la publication ne peut en avoir qu'un (contrainte
// unique sur publisherId). Une collision de tirage réessaie avec un autre
// pseudo ; une course entre deux appels renvoie l'identité déjà posée.
//
// get et create sont injectés pour que le paquet reste sans dépendance sur le
// paquet database (et testable sans base) ; gen peut être nil (génération par
// défaut).
func EnsureIdentity(
	ctx context.Context,
	get func(ctx context.Context, publisherID string) (string, error),
	create func(ctx context.Context, publisherID, local string) (int64, error),
	gen func() (string, error),
	publisherID string,
) (string, error) {
	if strings.TrimSpace(publisherID) == "" {
		return "", ErrInvalidLocal
	}
	if existing, err := get(ctx, publisherID); err == nil && existing != "" {
		return existing, nil
	}
	if gen == nil {
		gen = GenerateLocal
	}
	for i := 0; i < generateAttempts; i++ {
		candidate, err := gen()
		if err != nil {
			return "", err
		}
		if err := ValidateLocal(candidate); err != nil {
			continue
		}
		rows, err := create(ctx, publisherID, candidate)
		if err != nil {
			return "", err
		}
		if rows > 0 {
			return candidate, nil
		}
		// Conflit : soit un appel concurrent vient de créer l'identité de la
		// publication, soit le pseudo est pris par une autre publication
		// (ancienne ou supprimée). On relit d'abord, puis on retente.
		if existing, err := get(ctx, publisherID); err == nil && existing != "" {
			return existing, nil
		}
	}
	return "", errors.New("impossible d'attribuer un identifiant d'envoi unique")
}

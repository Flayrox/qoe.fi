package settings

import (
	"context"
	"net"
	"regexp"
	"strings"

	"github.com/jackc/pgx/v5"
)

// PublisherSettingsPatch est la mise à jour partielle de la page settings.
// Les clés absentes restent inchangées (PATCH, jamais PUT) : omettre
// `navigation` ne supprime pas la navigation.
type PublisherSettingsPatch struct {
	PublisherID  string            `json:"publisherId"`
	Profile      map[string]any    `json:"profile"`
	Subdomain    *string           `json:"subdomain"`
	CustomDomain *string           `json:"customDomain"`
	Navigation   *[]NavigationLink `json:"navigation"`
	SocialLinks  *[]SocialLink     `json:"socialLinks"`
}

var customDomainRegex = regexp.MustCompile(`^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$`)

// normalizeCustomDomain normalise et valide un domaine personnalisé. La chaîne
// vide retire le domaine. Mêmes règles que PATCH /v1/media/{id}/settings :
// minuscules, FQDN borné, jamais un hôte de la plateforme, une IP ou un hôte
// interne (liens publics et certificats TLS on-demand).
func normalizeCustomDomain(raw string) (string, error) {
	clean := strings.ToLower(strings.TrimSuffix(strings.TrimSpace(raw), "."))
	if clean == "" {
		return "", nil
	}
	if len(clean) > 253 || !customDomainRegex.MatchString(clean) {
		return "", invalid("Domaine personnalisé invalide")
	}
	if isReservedCustomDomainHost(clean) {
		return "", invalid("Ce domaine appartient à la plateforme ou est réservé")
	}
	return clean, nil
}

func isReservedCustomDomainHost(host string) bool {
	if net.ParseIP(host) != nil {
		return true
	}
	switch host {
	case "localhost", "qoe.fi", "www.qoe.fi", "qoe.test", "www.qoe.test":
		return true
	}
	for _, suffix := range []string{".qoe.fi", ".qoe.test", ".localhost", ".local", ".internal"} {
		if strings.HasSuffix(host, suffix) {
			return true
		}
	}
	return false
}

// UpdatePublisherSettings applique profil, sous-domaine, navigation et réseaux
// sociaux dans **une** transaction, puis renvoie l'état canonique relu en base.
//
// Avant, la page settings enchaînait quatre appels HTTP indépendants : un échec
// au troisième laissait les deux premiers acquis, et le client reconstruisait
// péniblement un état qu'il croyait enregistré. Ici, tout ou rien, et la
// réponse est la lecture de ce que la base contient réellement — compteur
// d'abonnés compris.
func (s *Service) UpdatePublisherSettings(ctx context.Context, userID string, in PublisherSettingsPatch) (*SettingsPublisher, error) {
	if err := s.authorizeSettings(ctx, userID, in.PublisherID); err != nil {
		return nil, errForbidden
	}

	// Toute la validation passe avant l'ouverture de la transaction : une
	// erreur de saisie ne doit jamais écrire quoi que ce soit.
	fields, onboarding, err := buildProfileFields(in.Profile)
	if err != nil {
		return nil, err
	}
	if onboarding != nil {
		// Le texte d'onboarding appartient au compte, pas à la publication :
		// il garde son endpoint dédié plutôt que de créer deux vérités.
		return nil, invalid("onboardingText n'est pas modifiable depuis la page settings")
	}
	if len(fields) == 0 && in.Subdomain == nil && in.CustomDomain == nil && in.Navigation == nil && in.SocialLinks == nil {
		return nil, invalid("Aucun champ à mettre à jour")
	}

	var cleanSubdomain string
	if in.Subdomain != nil {
		cleanSubdomain, err = normalizeSubdomainInput(*in.Subdomain)
		if err != nil {
			return nil, err
		}
		if cleanSubdomain != "" {
			if err := s.assertSubdomainAllowed(ctx, cleanSubdomain); err != nil {
				return nil, err
			}
		}
	}

	var cleanCustomDomain string
	if in.CustomDomain != nil {
		cleanCustomDomain, err = normalizeCustomDomain(*in.CustomDomain)
		if err != nil {
			return nil, err
		}
		if cleanCustomDomain != "" {
			var taken bool
			if err := s.pool.QueryRow(ctx,
				`SELECT EXISTS(SELECT 1 FROM "Publisher" WHERE lower("customDomain") = $1 AND id <> $2)`,
				cleanCustomDomain, in.PublisherID).Scan(&taken); err != nil {
				return nil, err
			}
			if taken {
				return nil, invalid("Ce domaine personnalisé est déjà attribué à une autre publication.")
			}
		}
	}

	var navigation []NavigationLink
	if in.Navigation != nil {
		// Copie : la validation normalise les libellés en place et l'appelant
		// garde son payload intact.
		navigation = append([]NavigationLink(nil), (*in.Navigation)...)
		if err := validateNavigationLinks(navigation); err != nil {
			return nil, err
		}
	}

	var socialLinks []SocialLink
	if in.SocialLinks != nil {
		socialLinks = append([]SocialLink(nil), (*in.SocialLinks)...)
		if err := validateSocialLinks(socialLinks); err != nil {
			return nil, err
		}
	}

	var out *SettingsPublisher
	err = s.withTx(ctx, func(tx pgx.Tx) error {
		q := s.qtx(tx)
		if len(fields) > 0 {
			if err := s.updatePublisherTx(ctx, tx, in.PublisherID, fields); err != nil {
				return err
			}
		}
		if in.Subdomain != nil {
			if err := writeSubdomainTx(ctx, q, in.PublisherID, cleanSubdomain); err != nil {
				return err
			}
		}
		if in.CustomDomain != nil {
			var value any
			if cleanCustomDomain != "" {
				value = cleanCustomDomain
			}
			if err := s.updatePublisherTx(ctx, tx, in.PublisherID, map[string]any{"customDomain": value}); err != nil {
				if isUniqueViolation(err) {
					return invalid("Ce domaine personnalisé est déjà attribué à une autre publication.")
				}
				return err
			}
		}
		if in.Navigation != nil {
			if err := replaceNavigationTx(ctx, q, in.PublisherID, navigation); err != nil {
				return err
			}
		}
		if in.SocialLinks != nil {
			if err := replaceSocialTx(ctx, q, in.PublisherID, socialLinks); err != nil {
				return err
			}
		}
		// Relecture dans la transaction : la réponse décrit l'état validé, pas
		// la requête reçue. Un `ROLLBACK` ne peut donc jamais renvoyer un état
		// qui n'existe pas.
		canonical, err := s.readPublisherSettings(ctx, q, in.PublisherID)
		if err != nil {
			return err
		}
		out = canonical
		return nil
	})
	if err != nil {
		return nil, err
	}
	return out, nil
}

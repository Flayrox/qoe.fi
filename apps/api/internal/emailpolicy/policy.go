// Package emailpolicy porte les règles e-mail configurables en base
// (table EmailPolicySetting) : barème de plafonds, noms interdits, revue de
// la première newsletter, durées de conservation, alerte webhook. Aucun seuil
// n'est figé dans le code : les valeurs par défaut ci-dessous ne servent que
// de repli si la ligne manque ou si la base est injoignable.
package emailpolicy

import (
	"context"
	"encoding/json"
	"reflect"
	"strings"
	"time"
	"unicode"

	"github.com/jackc/pgx/v5"
)

// Clés de la table EmailPolicySetting.
const (
	KeyCaps                    = "caps"
	KeyRequireFirstApproval    = "requireFirstNewsletterApproval"
	KeyForbiddenNames          = "forbiddenNames"
	KeyRetention               = "retention"
	KeyWebhookStaleHours       = "webhookStaleHours"
)

// DB est la surface minimale de lecture des réglages.
type DB interface {
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

// CapTier est un palier du barème : il s'applique quand la publication a au
// moins MinAgeDays d'ancienneté ET au moins MinDelivered envois réussis, et
// qu'elle est plus jeune que MaxAgeDays (ou exactement le dernier palier).
type CapTier struct {
	MaxAgeDays   int     `json:"maxAgeDays"`
	MinAgeDays   int     `json:"minAgeDays"`
	MinDelivered int     `json:"minDelivered"`
	// MaxBadRate borne le taux de plaintes/rebonds (0..1) accepté pour ce
	// palier ; 0 = seuil par défaut (2 %).
	MaxBadRate  float64 `json:"maxBadRate,omitempty"`
	DailyCap    int     `json:"dailyCap"`
	CampaignCap int     `json:"campaignCap"`
}

// CapsPolicy est le barème complet, modifiable par l'admin.
type CapsPolicy struct {
	Tiers []CapTier `json:"tiers"`
}

// DefaultCaps : nouveau compte = petit plafond ; paliers suivants à mesure de
// l'ancienneté et des envois réussis. Surchargés par EmailPolicySetting.
var DefaultCaps = CapsPolicy{Tiers: []CapTier{
	// Nouveau compte : 100/jour et 300/campagne.
	{MaxAgeDays: 7, MinAgeDays: 0, MinDelivered: 0, MaxBadRate: 0.02, DailyCap: 100, CampaignCap: 300},
	// Établi : ≥ 7 jours et ≥ 100 envois réussis.
	{MaxAgeDays: 100000, MinAgeDays: 7, MinDelivered: 100, MaxBadRate: 0.02, DailyCap: 500, CampaignCap: 2000},
	// Confirmé : ≥ 30 jours, ≥ 1 000 envois réussis, taux < 2 %.
	{MaxAgeDays: 100000, MinAgeDays: 30, MinDelivered: 1000, MaxBadRate: 0.02, DailyCap: 2000, CampaignCap: 10000},
	// Premium : ≥ 90 jours, ≥ 5 000 envois réussis, taux < 0,5 %.
	{MaxAgeDays: 100000, MinAgeDays: 90, MinDelivered: 5000, MaxBadRate: 0.005, DailyCap: 10000, CampaignCap: 50000},
}}

// DefaultForbiddenNames : marques et mots sensibles refusés pour un nom
// d'expéditeur / de publication (comparaison normalisée, sans accents ni
// espaces ni ponctuation). Liste volontairement courte et modifiable.
var DefaultForbiddenNames = []string{
	"qoefi", "qoe", "admin", "support",
	"le monde", "lemonde", "le figaro", "lefigaro", "mediapart",
	"france info", "franceinfo", "bfm tv", "bfmtv", "le parisien", "leparisien",
	"liberation", "20 minutes", "20minutes", "l equipe", "lequipe",
	"le point", "lepoint", "l express", "les echos", "la croix",
	"tf1", "france 2", "france 3", "france 5", "arte", "canal plus",
	"google", "gmail", "facebook", "instagram", "twitter", "tiktok", "youtube",
	"amazon", "apple", "microsoft", "banque", "impots", "ameli", "cpam",
	// Insultes et termes grossiers (comparaison normalisée ; un terme de
	// 4 caractères ou plus est aussi refusé s'il est contenu dans le nom).
	"merde", "putain", "pute", "connard", "connasse", "salope", "salaud",
	"enculé", "encule", "enfoiré", "enfoire", "batard", "couillon", "abruti",
	"débile", "crétin", "ordure", "pourriture", "pédophile", "violeur",
	"nazi", "hitler", "porno", "pornographie", "bordel", "foutre", "couille",
	"trouduc", "fdp", "ntm",
}

// RetentionPolicy : durées de conservation e-mail (mois pour les traces,
// jours pour les notifications).
type RetentionPolicy struct {
	EmailTracesMonths int `json:"emailTracesMonths"`
	NotificationDays  int `json:"notificationDays"`
}

// DefaultRetention : décision Mehmoud (24 mois de traces, 90 jours de
// notifications).
var DefaultRetention = RetentionPolicy{EmailTracesMonths: 24, NotificationDays: 90}

// DefaultWebhookStaleHours : alerte si mail-events ne reçoit plus rien.
const DefaultWebhookStaleHours = 24

// GetRaw lit une clé JSON brute. Absente ou erreur = (nil, false).
func GetRaw(ctx context.Context, db DB, key string) ([]byte, bool) {
	if db == nil || (reflect.ValueOf(db).Kind() == reflect.Ptr && reflect.ValueOf(db).IsNil()) {
		return nil, false
	}
	var raw []byte
	if err := db.QueryRow(ctx, `SELECT value FROM "EmailPolicySetting" WHERE key = $1`, key).Scan(&raw); err != nil {
		return nil, false
	}
	return raw, len(raw) > 0
}

// Caps lit le barème ; repli sur DefaultCaps.
func Caps(ctx context.Context, db DB) CapsPolicy {
	raw, ok := GetRaw(ctx, db, KeyCaps)
	if !ok {
		return DefaultCaps
	}
	var p CapsPolicy
	if err := json.Unmarshal(raw, &p); err != nil || len(p.Tiers) == 0 {
		return DefaultCaps
	}
	return p
}

// RequiresFirstApproval indique si la première newsletter d'une publication
// doit être relue par un humain (réglage global).
func RequiresFirstApproval(ctx context.Context, db DB) bool {
	raw, ok := GetRaw(ctx, db, KeyRequireFirstApproval)
	if !ok {
		return true
	}
	var v bool
	if err := json.Unmarshal(raw, &v); err != nil {
		return true
	}
	return v
}

// ForbiddenNames lit la liste des noms interdits ; repli sur la liste par défaut.
func ForbiddenNames(ctx context.Context, db DB) []string {
	raw, ok := GetRaw(ctx, db, KeyForbiddenNames)
	if !ok {
		return DefaultForbiddenNames
	}
	var list []string
	if err := json.Unmarshal(raw, &list); err != nil {
		return DefaultForbiddenNames
	}
	return list
}

// Retention lit les durées de conservation ; repli sur les valeurs par défaut.
func Retention(ctx context.Context, db DB) RetentionPolicy {
	raw, ok := GetRaw(ctx, db, KeyRetention)
	if !ok {
		return DefaultRetention
	}
	var p RetentionPolicy
	if err := json.Unmarshal(raw, &p); err != nil {
		return DefaultRetention
	}
	if p.EmailTracesMonths <= 0 {
		p.EmailTracesMonths = DefaultRetention.EmailTracesMonths
	}
	if p.NotificationDays <= 0 {
		p.NotificationDays = DefaultRetention.NotificationDays
	}
	return p
}

// WebhookStaleHours lit le seuil d'alerte du webhook.
func WebhookStaleHours(ctx context.Context, db DB) int {
	raw, ok := GetRaw(ctx, db, KeyWebhookStaleHours)
	if !ok {
		return DefaultWebhookStaleHours
	}
	var v int
	if err := json.Unmarshal(raw, &v); err != nil || v <= 0 {
		return DefaultWebhookStaleHours
	}
	return v
}

// EffectiveCaps calcule les plafonds applicables à une publication.
// Overrides admin (non nuls) priment. Sinon : palier du barème dont les
// seuils (âge, envois réussis) sont atteints, le plus haut possible, et dont
// l'âge reste sous MaxAgeDays. Un taux de plainte/rebond mauvais bloque la
// montée : on reste au premier palier.
func EffectiveCaps(p CapsPolicy, ageDays, delivered int, badRate float64, dailyOverride, campaignOverride *int) (daily, campaign int) {
	tier := CapTier{MaxAgeDays: 7, MinAgeDays: 0, MinDelivered: 0, DailyCap: 100, CampaignCap: 300}
	if len(p.Tiers) > 0 {
		tier = p.Tiers[0]
	}
	if ageDays >= 0 {
		for _, t := range p.Tiers {
			if ageDays < t.MinAgeDays || ageDays > t.MaxAgeDays || delivered < t.MinDelivered {
				continue
			}
			maxBad := t.MaxBadRate
			if maxBad <= 0 {
				maxBad = 0.02
			}
			if badRate <= maxBad {
				tier = t
			}
		}
	}
	daily, campaign = tier.DailyCap, tier.CampaignCap
	if dailyOverride != nil && *dailyOverride > 0 {
		daily = *dailyOverride
	}
	if campaignOverride != nil && *campaignOverride > 0 {
		campaign = *campaignOverride
	}
	return daily, campaign
}

// NormalizeName réduit un nom à sa forme compacte : minuscules, sans accents,
// sans espaces ni ponctuation. « Le Monde » et « lemonde.fr » → « lemonde ».
func NormalizeName(raw string) string {
	var b strings.Builder
	for _, r := range strings.ToLower(strings.TrimSpace(raw)) {
		switch r {
		case 'à', 'â', 'ä', 'á', 'ã', 'å':
			r = 'a'
		case 'é', 'è', 'ê', 'ë':
			r = 'e'
		case 'î', 'ï', 'í', 'ì':
			r = 'i'
		case 'ô', 'ö', 'ó', 'ò', 'õ':
			r = 'o'
		case 'û', 'ü', 'ú', 'ù':
			r = 'u'
		case 'ç':
			r = 'c'
		case 'ñ':
			r = 'n'
		case 'œ':
			b.WriteString("oe")
			continue
		}
		if unicode.IsLetter(r) || unicode.IsDigit(r) {
			b.WriteRune(r)
		}
	}
	return b.String()
}

// ForbiddenNameMatch indique si un nom ressemble à un nom interdit. La
// comparaison est normalisée ; un nom interdit de 4 caractères ou plus est
// aussi refusé s'il est contenu dans le nom (ex. « Le Monde Libre »).
// Les mots courts (« qoe », « tf1 ») ne sont refusés qu'à l'identique pour
// éviter les faux positifs sur des noms banaux.
func ForbiddenNameMatch(name string, forbidden []string) (string, bool) {
	n := NormalizeName(name)
	if n == "" {
		return "", false
	}
	for _, raw := range forbidden {
		f := NormalizeName(raw)
		if f == "" {
			continue
		}
		if n == f {
			return raw, true
		}
		if len([]rune(f)) >= 4 && strings.Contains(n, f) {
			return raw, true
		}
	}
	return "", false
}

// MaxAgeDaysFrom calcule l'âge en jours entre une date et maintenant (borne 0).
func MaxAgeDaysFrom(t time.Time, now time.Time) int {
	if t.IsZero() {
		return 0
	}
	d := int(now.Sub(t).Hours() / 24)
	if d < 0 {
		return 0
	}
	return d
}

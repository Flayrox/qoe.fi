// Package flags — feature flags lus côté serveur Go.
//
// Unification UI + sécurité : la table `feature_flags` (même Postgres que
// l'app, pilotée depuis la console admin via Supabase / @qoe/flags) est lue
// directement par l'API Go. Un flag activé/désactivé dans la console est donc
// enforceable côté serveur (workers, admin…) et exposable via GET /v1/flags —
// sans nouvelle écriture, une seule source de vérité.
//
// Dégradation gracieuse : table absente, DB down ou clé inconnue → valeur par
// défaut du registre (miroir exact de packages/flags/src/flags.ts). Zéro crash.
package flags

import (
	"context"
	"log"
	"sort"
	"sync"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

// Clés des feature flags (kebab-case, miroir de @qoe/flags).
const (
	FeedRecommendations   = "feed-recommendations"
	WebNewsletterBanner   = "web-newsletter-banner"
	DashboardAITitle      = "dashboard-ai-title-suggestions"
	LandingPricingSection = "landing-pricing-section"
	// AdminAuditLog ne conditionne plus l'écriture de la trace : les mutations
	// sont toujours auditées. Il ne pilote que le mode verbeux.
	AdminAuditLog     = "admin-audit-log"
	WorkersNewsletter = "workers-newsletter-dispatch"
	// AuthzEnforce bascule le garde d'autorisation (internal/authz) du mode
	// observation au mode refus. Défaut : observation — le refus ne s'active
	// qu'une fois la MFA forte disponible et les comptes existants accompagnés.
	AuthzEnforce = "authz-enforce"
	// WorkersEmailKill est l'arrêt d'urgence global des envois d'e-mails
	// (fiche 04 §6, §13). ATTENTION, sémantique inversée par rapport aux
	// autres flags : true = TOUT STOPPER (newsletters, confirmations,
	// bienvenues, reconfirmations, envois encadrés), false (défaut) = envois
	// autorisés. Les e-mails d'authentification (codes, récupération) ne
	// passent par aucun worker et ne sont jamais concernés.
	WorkersEmailKill = "workers-email-kill"
	// AbuseSignupKill est l'arrêt d'urgence des NOUVELLES inscriptions
	// (fiche 06 §10 : bouton d'arrêt par type de capacité). true = les trois
	// voies (publique, clé API, connectée) refusent en 503 explicite AVANT
	// toute écriture ; les confirmations de clics en cours aboutissent
	// normalement (on ne punit pas les légitimes en attente). false
	// (défaut) = inscriptions autorisées (budgets + rate-limits usuels).
	AbuseSignupKill = "abuse.signup-kill"
	// SupportPublicKill est l'arrêt d'urgence du formulaire public de la
	// vitrine (même doctrine : bouton d'arrêt par capacité). true = 503
	// explicite AVANT toute écriture ; les dossiers existants et la console
	// ne sont pas concernés (on ne coupe jamais le suivi en cours).
	// false (défaut) = dépôts autorisés (rate-limit + budget usuels).
	SupportPublicKill = "support.public-kill"

	// SubscriptionCheckoutEnabled pilote l'activation du checkout CB direct.
	SubscriptionCheckoutEnabled = "subscription-checkout-enabled"
	// ReaderPlusBanner pilote l'affichage dynamique de la bannière Plus.
	ReaderPlusBanner = "reader-plus-banner"
	// ReaderAISummary pilote l'assistant IA de lecture.
	ReaderAISummary = "reader-ai-summary"
	// ReaderTTSPlayback pilote la lecture audio TTS.
	ReaderTTSPlayback = "reader-tts-playback"
	// ReaderOfflinePack pilote le téléchargement des packs hors-ligne.
	ReaderOfflinePack = "reader-offline-pack"
	// ReaderEbooksUpload pilote l'import d'EPUB personnels.
	ReaderEbooksUpload = "reader-ebooks-upload"
	// StudioStageEditor pilote l'atelier visuel de design (Stage). Défaut
	// false : masqué en production, l'activation reste côté console admin.
	// Parité stricte avec @qoe/flags — vérifiée par `pnpm guard:flags-parity`.
	StudioStageEditor = "studio-stage-editor"
)

// defaults est le registre des défauts (miroir exact de @qoe/flags) : utilisé
// quand la table est absente, la clé inconnue, ou la DB injoignable.
var defaults = map[string]bool{
	FeedRecommendations:         true,
	WebNewsletterBanner:         false,
	DashboardAITitle:            false,
	LandingPricingSection:       false,
	AdminAuditLog:               false,
	WorkersNewsletter:           true,
	AuthzEnforce:                false,
	WorkersEmailKill:            false,
	AbuseSignupKill:             false,
	SupportPublicKill:           false,
	SubscriptionCheckoutEnabled: false,
	ReaderPlusBanner:            true,
	ReaderAISummary:             true,
	ReaderTTSPlayback:           true,
	ReaderOfflinePack:           true,
	ReaderEbooksUpload:          true,
	StudioStageEditor:           false,
}

// Known dit si une clé appartient au registre fermé. Les écritures admin
// refusent un flag fantôme : la table ne doit pas devenir un dépotoir.
func Known(key string) bool {
	_, ok := defaults[key]
	return ok
}

// Keys retourne les clés connues, triées par ordre alphabétique.
func Keys() []string {
	out := make([]string, 0, len(defaults))
	for key := range defaults {
		out = append(out, key)
	}
	sort.Strings(out)
	return out
}

// cacheTTL borne la fraîcheur d'un flag : une bascule console est appliquée
// côté serveur en quelques secondes, sans redéploiement. Var (non const) pour
// être raccourci dans les tests.
var cacheTTL = 30 * time.Second

// Service lit les feature flags depuis la table partagée, avec cache TTL.
type Service struct {
	pool *pgxpool.Pool

	mu      sync.Mutex
	at      time.Time
	cached  map[string]bool
	lastErr string // dernière erreur de relecture journalisée (anti-spam)
}

func NewService(pool *pgxpool.Pool) *Service {
	return &Service{pool: pool}
}

// All retourne l'état de tous les flags (registre + surcharges table).
func (s *Service) All(ctx context.Context) map[string]bool {
	s.mu.Lock()
	defer s.mu.Unlock()

	out := map[string]bool{}
	for k, v := range defaults {
		out[k] = v
	}
	if time.Since(s.at) >= cacheTTL {
		s.reload(ctx)
	}
	for k, v := range s.cached {
		out[k] = v
	}
	return out
}

// serverOnlyFlags sont les coupe-feux du serveur : leur ÉTAT ne sort jamais de
// l'API publique (GET /v1/flags est non authentifié). Annoncer « les
// inscriptions sont fermées » ou « l'autorisation n'est pas encore armée »
// donne à un attaquant le calendrier exact des protections — aucun client n'en
// a besoin, la console les lit en base.
var serverOnlyFlags = map[string]bool{
	AdminAuditLog:     true,
	AuthzEnforce:      true,
	WorkersEmailKill:  true,
	AbuseSignupKill:   true,
	SupportPublicKill: true,
}

// Public retourne l'état des flags exposables hors du serveur (tout le registre
// sauf les coupe-feux). C'est ce que sert GET /v1/flags ; IsOn et All restent la
// vue complète pour le code serveur.
func (s *Service) Public(ctx context.Context) map[string]bool {
	all := s.All(ctx)
	out := make(map[string]bool, len(all))
	for key, value := range all {
		if serverOnlyFlags[key] {
			continue
		}
		out[key] = value
	}
	return out
}

// Invalidate force la prochaine lecture à relire la table (bascule immédiate
// après une écriture admin, sans attendre le TTL du cache).
func (s *Service) Invalidate() {
	s.mu.Lock()
	s.at = time.Time{}
	s.mu.Unlock()
}

// IsOn évalue un flag (défaut du registre si clé inconnue / DB down).
func (s *Service) IsOn(ctx context.Context, key string) bool {
	if _, known := defaults[key]; !known {
		return false
	}
	return s.All(ctx)[key]
}

// reload rafraîchit le cache depuis la table feature_flags (best-effort).
// Doit être appelé avec s.mu tenue.
//
// Une relecture qui échoue GARDE le dernier état connu : vider le cache
// d'abord ramenait tous les coupe-feux (inscriptions, e-mails, autorisation) à
// leur défaut `false`, donc désarmés, au moment précis où la base vacille. La
// relecture est retentée à l'appel suivant (`s.at` inchangé) sans inonder les
// journaux : la même erreur n'est écrite qu'une fois.
func (s *Service) reload(ctx context.Context) {
	if s.pool == nil {
		// Sans base (tests purs, service non branché) : le registre fait foi.
		return
	}
	rows, err := s.pool.Query(ctx, `SELECT key, is_enabled FROM feature_flags`)
	if err != nil {
		s.logReloadError(err)
		return
	}
	defer rows.Close()
	next := make(map[string]bool, len(defaults))
	for rows.Next() {
		var key string
		var enabled bool
		if err := rows.Scan(&key, &enabled); err != nil {
			s.logReloadError(err)
			return
		}
		if _, known := defaults[key]; known {
			next[key] = enabled
		}
	}
	if err := rows.Err(); err != nil {
		// Itération interrompue : un cache partiel vaut moins que l'ancien.
		s.logReloadError(err)
		return
	}
	s.cached = next
	s.lastErr = ""
	s.at = time.Now()
}

func (s *Service) logReloadError(err error) {
	msg := err.Error()
	if s.lastErr == msg {
		return
	}
	s.lastErr = msg
	log.Printf("[flags] relecture impossible, dernier état connu conservé : %v", err)
}

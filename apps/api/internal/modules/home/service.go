package home

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"time"

	"github.com/hibiken/asynq"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/qoefi/api/internal/antispam"
	db "github.com/qoefi/api/internal/database"
)

// errPublisherNotFound : la publication cible d'une inscription n'existe pas.
// Distinct d'une panne : le handler répond 404, pas 500.
var errPublisherNotFound = errors.New("publication introuvable")

type Service struct {
	pool pooler
	q    *db.Queries

	// events (optionnel) : client asynq pour émettre l'événement
	// subscriber.created (webhooks créateur). Nil en tests → aucun enqueue.
	events *asynq.Client
}

func NewService(pool *pgxpool.Pool) *Service {
	return &Service{pool: pool, q: db.New(pool)}
}

// SetEventEmitter branche l'émission de l'événement subscriber.created
// (chaîne : /internal/events/subscriber-created → asynq → workers webhook).
func (s *Service) SetEventEmitter(client *asynq.Client) {
	s.events = client
}

// SystemConfig est la vue **publique** des réglages système : elle ne contient
// que les clés de contenu/UI (landing, i18n, méthodes de connexion). Les autres
// clés (`GLOBAL_ANNOUNCEMENT` est servie séparément, les flags internes et
// secrets d'exploitation ne le sont jamais) restent réservées à l'admin.
type SystemConfig map[string]string

// publicSystemConfigKeys : clés exactes exposées à la home publique.
var publicSystemConfigKeys = map[string]bool{
	"AUTH_METHODS":          true,
	"TRANSLATIONS_OVERRIDE": true,
}

// publicSystemConfigPrefixes : familles de contenu éditorial lues par la
// landing (`apps/hi` : hero_*, feature_*, featured_*, comparison_*, format_*,
// cta_*, creator_hub_*, creators_*, preview_*).
var publicSystemConfigPrefixes = []string{
	"hero_", "feature_", "featured_", "comparison_", "format_",
	"cta_", "creator_hub_", "creators_", "preview_",
}

func isPublicSystemConfigKey(key string) bool {
	if publicSystemConfigKeys[key] {
		return true
	}
	for _, prefix := range publicSystemConfigPrefixes {
		if strings.HasPrefix(key, prefix) {
			return true
		}
	}
	return false
}

// ContentLimitsPayload expose les bornes métier de contenu (source Go :
// internal/antispam) pour que les clients n'aient pas à les recopier.
type ContentLimitsPayload struct {
	PenseeCharLimit      int `json:"penseeCharLimit"`
	MaxThoughtRunes      int `json:"maxThoughtRunes"`
	MaxThoughtTags       int `json:"maxThoughtTags"`
	MaxTagRunes          int `json:"maxTagRunes"`
	MaxCommentRunes      int `json:"maxCommentRunes"`
	MaxDMRunes           int `json:"maxDMRunes"`
	MaxArticleTitleRunes int `json:"maxArticleTitleRunes"`
	MaxArticleBodyBytes  int `json:"maxArticleBodyBytes"`
}

// PublicContentLimits construit la charge CONTENT_LIMITS depuis les constantes
// uniques d'antispam.
func PublicContentLimits() ContentLimitsPayload {
	return ContentLimitsPayload{
		PenseeCharLimit:      antispam.MaxPenseeChars,
		MaxThoughtRunes:      antispam.MaxThoughtRunes,
		MaxThoughtTags:       antispam.MaxThoughtTags,
		MaxTagRunes:          antispam.MaxTagRunes,
		MaxCommentRunes:      antispam.MaxCommentRunes,
		MaxDMRunes:           antispam.MaxDMRunes,
		MaxArticleTitleRunes: antispam.MaxArticleTitleRunes,
		MaxArticleBodyBytes:  antispam.MaxArticleBodyBytes,
	}
}

// GetSystemConfig renvoie uniquement les clés publiques. Avant, la requête
// servait **toute** la table à `/v1/home/config` (endpoint public) : flags
// d'exploitation, clés d'admin, anciens consentements… Le Scan est aussi
// remonté (une ligne illisible ne disparaît plus en silence).
func (s *Service) GetSystemConfig(ctx context.Context) (SystemConfig, error) {
	rows, err := s.pool.Query(ctx, `SELECT key, value FROM "SystemConfig"`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	m := make(SystemConfig)
	for rows.Next() {
		var k, v string
		if err := rows.Scan(&k, &v); err != nil {
			return nil, err
		}
		if isPublicSystemConfigKey(k) {
			m[k] = v
		}
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if encoded, err := json.Marshal(PublicContentLimits()); err == nil {
		m["CONTENT_LIMITS"] = string(encoded)
	}
	return m, nil
}

// GlobalAnnouncement est le seul réglage système exposé publiquement par la
// page d'accueil. Le reste de SystemConfig reste réservé à l'administration.
type GlobalAnnouncement struct {
	ID          string  `json:"id"`
	Message     string  `json:"message"`
	Type        string  `json:"type,omitempty"`
	LinkURL     *string `json:"linkUrl,omitempty"`
	LinkText    *string `json:"linkText,omitempty"`
	PublishedAt string  `json:"publishedAt,omitempty"`
}

// GetGlobalAnnouncement lit l'annonce globale sans passer par PostgREST. Une
// annonce absente, inactive, incomplète ou malformée vaut absence d'annonce :
// le bandeau ne doit jamais afficher un brouillon ou un JSON cassé.
func (s *Service) GetGlobalAnnouncement(ctx context.Context) (*GlobalAnnouncement, error) {
	var raw string
	err := s.pool.QueryRow(ctx, `SELECT value FROM "SystemConfig" WHERE key = 'GLOBAL_ANNOUNCEMENT'`).Scan(&raw)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, nil
		}
		return nil, err
	}

	var stored struct {
		ID          string  `json:"id"`
		Active      bool    `json:"active"`
		Message     string  `json:"message"`
		Type        string  `json:"type"`
		LinkURL     *string `json:"linkUrl"`
		LinkText    *string `json:"linkText"`
		PublishedAt string  `json:"publishedAt"`
	}
	if err := json.Unmarshal([]byte(raw), &stored); err != nil {
		return nil, nil
	}
	if !stored.Active || stored.ID == "" || stored.Message == "" {
		return nil, nil
	}
	// Défense en profondeur : une valeur héritée (ou écrite hors console) ne
	// doit jamais devenir un href javascript:/data:. On retire le lien, pas
	// l'annonce — le message reste utile.
	if stored.LinkURL != nil && antispam.ValidateSafeURL(*stored.LinkURL) != nil {
		stored.LinkURL = nil
		stored.LinkText = nil
	}
	return &GlobalAnnouncement{
		ID: stored.ID, Message: stored.Message, Type: stored.Type,
		LinkURL: stored.LinkURL, LinkText: stored.LinkText,
		PublishedAt: stored.PublishedAt,
	}, nil
}

type TrendItem struct {
	ID        string `json:"id"`
	Hashtag   string `json:"hashtag"`
	Count     int32  `json:"count"`
	CreatedAt string `json:"createdAt"`
	UpdatedAt string `json:"updatedAt"`
}

const (
	// maxHomeTrends borne la liste publique de tendances (limit client).
	maxHomeTrends = 50
	// maxHomePromos borne la liste publique de promos partenaires.
	maxHomePromos = 20
	// maxSuggestedCreators borne le widget de recommandation.
	maxSuggestedCreators = 20
	// maxSemanticTrends borne les sujets émergents.
	maxSemanticTrends = 50
)

// clampHomeLimit applique défaut + plafond à une limite cliente.
func clampHomeLimit(limit, def, max int) int {
	if limit <= 0 {
		return def
	}
	if limit > max {
		return max
	}
	return limit
}

func (s *Service) GetTrends(ctx context.Context, limit int) ([]TrendItem, error) {
	limit = clampHomeLimit(limit, 5, maxHomeTrends)
	rows, err := s.pool.Query(ctx, `SELECT id, hashtag, count, "createdAt", "updatedAt" FROM "Trend" ORDER BY count DESC, id ASC LIMIT $1`, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []TrendItem
	for rows.Next() {
		var t TrendItem
		var createdAt, updatedAt pgtype.Timestamp
		if err := rows.Scan(&t.ID, &t.Hashtag, &t.Count, &createdAt, &updatedAt); err != nil {
			return nil, err
		}
		if createdAt.Valid {
			t.CreatedAt = createdAt.Time.Format(time.RFC3339)
		}
		if updatedAt.Valid {
			t.UpdatedAt = updatedAt.Time.Format(time.RFC3339)
		}
		out = append(out, t)
	}
	if out == nil {
		out = []TrendItem{}
	}
	return out, rows.Err()
}

type PartnerPromoItem struct {
	ID          string  `json:"id"`
	Title       string  `json:"title"`
	Description string  `json:"description"`
	CtaText     *string `json:"ctaText"`
	CtaUrl      *string `json:"ctaUrl"`
	ImageUrl    *string `json:"imageUrl"`
	IsActive    bool    `json:"isActive"`
}

func (s *Service) GetPromos(ctx context.Context, limit int) ([]PartnerPromoItem, error) {
	limit = clampHomeLimit(limit, 3, maxHomePromos)
	rows, err := s.pool.Query(ctx, `SELECT id, title, description, "ctaText", "ctaUrl", "imageUrl", "isActive" FROM "PartnerPromo" WHERE "isActive"=true ORDER BY "createdAt" DESC, id ASC LIMIT $1`, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []PartnerPromoItem
	for rows.Next() {
		var p PartnerPromoItem
		var ctaText, ctaUrl, imageUrl pgtype.Text
		if err := rows.Scan(&p.ID, &p.Title, &p.Description, &ctaText, &ctaUrl, &imageUrl, &p.IsActive); err != nil {
			return nil, err
		}
		if ctaText.Valid {
			p.CtaText = &ctaText.String
		}
		// Un CTA `javascript:`/`data:` ou une image d'un hôte étranger ne doit
		// jamais atterrir sur la home publique : on retire la valeur, pas la
		// promo (elle reste informative).
		if ctaUrl.Valid && antispam.ValidateSafeURL(ctaUrl.String) == nil {
			p.CtaUrl = &ctaUrl.String
		}
		if imageUrl.Valid && antispam.ValidateSafeURL(imageUrl.String) == nil {
			p.ImageUrl = &imageUrl.String
		}
		out = append(out, p)
	}
	if out == nil {
		out = []PartnerPromoItem{}
	}
	return out, rows.Err()
}

// Package search — recherche publique des articles via Meilisearch.
// Parité avec l'ancien endpoint Hono GET /search/articles (apps/api).
package search

import (
	"context"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"os"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/meilisearch/meilisearch-go"
	"github.com/qoefi/api/internal/database"
	"github.com/qoefi/api/internal/language"
	"github.com/qoefi/api/internal/language/resolver"
	"github.com/qoefi/api/internal/middleware"
	"github.com/qoefi/api/internal/modules/articles"
	"github.com/qoefi/api/internal/response"
)

const searchIndex = "articles"

// maxSearchQueryLength borne la taille d'une requête de recherche : rejette
// les entrées adverses (payloads géants) avant tout appel au moteur
// Meilisearch ou au SQL (ILIKE), indépendamment de leur disponibilité.
const maxSearchQueryLength = 512

// Bornes de pagination de la recherche d'articles. Le défaut reste 10 pour
// ne pas changer le contrat historique ; le client peut demander jusqu'à 50.
const (
	defaultArticleSearchLimit = 10
	maxArticleSearchLimit     = 50
	defaultThoughtSearchLimit = 20
	maxThoughtSearchLimit     = 50
	// maxSearchCursor évite qu'un curseur absurde ne fasse parcourir un index
	// entier à coups de requêtes unitaires.
	maxSearchCursor = 100_000
	// maxSearchFilterLen borne publisherId/categoryId réinjectés dans le filtre
	// Meilisearch.
	maxSearchFilterLen = 64
)

// parseSearchCursor lit un curseur opaque (offset décimal). Vide = première
// page. Un curseur invalide est refusé explicitement plutôt que ramené à 0,
// sinon une faute de frappe renverrait silencieusement la première page.
func parseSearchCursor(raw string) (int, bool) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return 0, true
	}
	n, err := strconv.Atoi(raw)
	if err != nil || n < 0 || n > maxSearchCursor {
		return 0, false
	}
	return n, true
}

// Searcher est la surface minimale utilisée par la route (mockable en test).
type Searcher interface {
	Search(ctx context.Context, query string, request *meilisearch.SearchRequest) (*meilisearch.SearchResponse, error)
}

// meiliSearcher adapte le client meilisearch à l'interface Searcher.
type meiliSearcher struct {
	client meilisearch.ServiceManager
}

func (m meiliSearcher) Search(ctx context.Context, query string, request *meilisearch.SearchRequest) (*meilisearch.SearchResponse, error) {
	return m.client.Index(searchIndex).Search(ctx, query, request)
}

// Handler expose la recherche publique : lexicale (Meilisearch, /search/articles)
// et sémantique (pgvector + jina, /search/semantic).
type Handler struct {
	searcher Searcher
	semantic *SemanticService
	pool     *pgxpool.Pool
}

func NewHandler(semantic *SemanticService) *Handler {
	host := envOr("MEILISEARCH_HOST", "http://localhost:7700")
	key := envOr("MEILI_MASTER_KEY", "qoe_master_key_123")
	return &Handler{
		searcher: meiliSearcher{client: meilisearch.New(host, meilisearch.WithAPIKey(key))},
		semantic: semantic,
	}
}

// RegisterPublic enregistre les routes publiques de recherche.
// Monter de préférence sous auth.OptionalAuth : le userID éventuel sert à
// prouver la propriété d'une publication (contenu premium complet),
// sinon tout hit premium est retronqué (zéro-fuite).
func (h *Handler) RegisterPublic(r chi.Router) {
	r.Get("/search/articles", h.searchArticles)
	r.Get("/search/articles/categories", h.listArticleCategories)
	r.Get("/search/semantic", h.searchSemantic)
	r.Get("/search/thoughts", h.searchThoughts)
}

// searchCategory est une catégorie proposée au filtre de la recherche d'articles.
type searchCategory struct {
	ID           string `json:"id"`
	Name         string `json:"name"`
	Slug         string `json:"slug"`
	ArticleCount int32  `json:"articleCount"`
}

// listArticleCategories liste les catégories ayant au moins un article publié
// (tri par volume décroissant puis nom). Sans pool (tests unitaires), la liste
// est vide plutôt qu'une erreur.
func (h *Handler) listArticleCategories(w http.ResponseWriter, r *http.Request) {
	categories := make([]searchCategory, 0)
	if h.pool != nil {
		rows, err := db.New(h.pool).ListSearchCategories(r.Context())
		if err != nil {
			log.Printf("[search] categories: %v", err)
			response.Internal(w)
			return
		}
		for _, row := range rows {
			categories = append(categories, searchCategory{
				ID:           row.ID,
				Name:         row.Name,
				Slug:         row.Slug,
				ArticleCount: row.ArticleCount,
			})
		}
	}
	response.OK(w, map[string]any{"categories": categories})
}

// SetPool fournit l'accès Postgres pour la vérification de propriété.
// Sans pool : repli fermé, tout hit premium est retronqué.
func (h *Handler) SetPool(pool *pgxpool.Pool) {
	h.pool = pool
}

// ownsPublication vérifie qu'un utilisateur détient une publication
// (publication personnelle ou membre owner/admin d'un média).
func (h *Handler) ownsPublisher(ctx context.Context, userID, publisherID string) bool {
	if h.pool == nil || userID == "" || publisherID == "" {
		return false
	}
	// Un identifiant non-UUID ne doit pas atteindre le cast SQL (erreur de
	// syntaxe inutile) : il n'est propriétaire de rien.
	if _, err := uuid.Parse(userID); err != nil {
		return false
	}
	var ok bool
	err := h.pool.QueryRow(ctx, `SELECT EXISTS(
		SELECT 1 FROM "User" WHERE id = $1::uuid AND "publisherId" = $2
		UNION
		SELECT 1 FROM "MediaMember" mm JOIN "Media" md ON md.id = mm."mediaId"
		WHERE md."publisherId" = $2 AND mm."userId" = $1::uuid
			AND mm.status = 'active' AND mm.role IN ('owner', 'admin')
	)`, userID, publisherID).Scan(&ok)
	return err == nil && ok
}

// searchThoughts cherche les pensées publiques (contenu + tags, ILIKE).
// Réponse : { thoughts: [...], nextCursor } — la pagination se fait par offset
// opaque, comme les articles.
func (h *Handler) searchThoughts(w http.ResponseWriter, r *http.Request) {
	// Le `#` d'un hashtag est un marqueur d'intention : on cherche le terme nu
	// (le tag comme le contenu), parité searchThoughts TS.
	query := strings.TrimPrefix(strings.TrimSpace(r.URL.Query().Get("q")), "#")
	query = strings.TrimSpace(query)
	if query == "" {
		response.OK(w, map[string]any{"thoughts": []any{}, "nextCursor": nil})
		return
	}
	if len(query) > maxSearchQueryLength {
		response.Error(w, http.StatusBadRequest, "Recherche trop longue")
		return
	}
	limit := middleware.ClampLimit(
		r.URL.Query().Get("limit"), defaultThoughtSearchLimit, maxThoughtSearchLimit,
	)
	offset, ok := parseSearchCursor(r.URL.Query().Get("cursor"))
	if !ok {
		response.Error(w, http.StatusBadRequest, "Curseur de recherche invalide")
		return
	}

	tag := strings.TrimSpace(strings.TrimPrefix(r.URL.Query().Get("tag"), "#"))
	if len(tag) > 64 {
		response.Error(w, http.StatusBadRequest, "Filtre de recherche invalide")
		return
	}
	sinceDays := 0
	if raw := strings.TrimSpace(r.URL.Query().Get("sinceDays")); raw != "" {
		n, err := strconv.Atoi(raw)
		if err != nil || n < 1 || n > 365 {
			response.Error(w, http.StatusBadRequest, "Filtre de recherche invalide")
			return
		}
		sinceDays = n
	}

	userID, _ := middleware.UserID(r.Context())
	items, hasMore, err := h.semantic.SearchThoughts(r.Context(), query, limit, offset, userID, ThoughtSearchFilter{
		Tag:       tag,
		SinceDays: sinceDays,
	})
	if err != nil {
		log.Printf("[search] thoughts: %v", err)
		response.Internal(w)
		return
	}
	var nextCursor any
	if hasMore {
		nextCursor = strconv.Itoa(offset + len(items))
	}
	response.OK(w, map[string]any{"thoughts": items, "nextCursor": nextCursor})
}

// searchArticles cherche dans l'index Meilisearch des articles (limit 10).
// Réponse : { hits: [...], estimatedTotalHits: number } — parité Hono.
func (h *Handler) searchArticles(w http.ResponseWriter, r *http.Request) {
	query := strings.TrimSpace(r.URL.Query().Get("q"))
	if query == "" {
		response.OK(w, map[string]any{"hits": []any{}, "estimatedTotalHits": 0})
		return
	}
	if len(query) > maxSearchQueryLength {
		response.Error(w, http.StatusBadRequest, "Recherche trop longue")
		return
	}

	limit := middleware.ClampLimit(
		r.URL.Query().Get("limit"), defaultArticleSearchLimit, maxArticleSearchLimit,
	)
	offset, ok := parseSearchCursor(r.URL.Query().Get("cursor"))
	if !ok {
		response.Error(w, http.StatusBadRequest, "Curseur de recherche invalide")
		return
	}
	userID, _ := middleware.UserID(r.Context())

	// Filtres optionnels : publication (scope « mine » du Cmd+K studio),
	// catégorie (recherche tenant), langue explicite et tri. Tout se combine
	// en AND ; la valeur de langue est normalisée en sous-étiquette BCP-47.
	pubID := strings.TrimSpace(r.URL.Query().Get("publisherId"))
	catID := strings.TrimSpace(r.URL.Query().Get("categoryId"))
	// Un identifiant de filtre est borné comme un identifiant : au-delà, la
	// valeur construite partait telle quelle dans le filtre Meilisearch.
	if len(pubID) > maxSearchFilterLen || len(catID) > maxSearchFilterLen {
		response.Error(w, http.StatusBadRequest, "Filtre de recherche invalide")
		return
	}
	languageFilter := ""
	if rawLang := strings.TrimSpace(r.URL.Query().Get("language")); rawLang != "" {
		cleaned, langErr := language.NormalizeAll([]string{rawLang})
		if langErr != nil || len(cleaned) == 0 {
			response.Error(w, http.StatusBadRequest, "Filtre de recherche invalide")
			return
		}
		languageFilter = language.Base(cleaned[0])
	}
	var sort []string
	switch strings.TrimSpace(r.URL.Query().Get("sort")) {
	case "", "relevance":
	case "recent":
		sort = []string{"createdAt:desc"}
	case "oldest":
		sort = []string{"createdAt:asc"}
	default:
		response.Error(w, http.StatusBadRequest, "Tri de recherche invalide")
		return
	}
	req := &meilisearch.SearchRequest{Limit: int64(limit), Offset: int64(offset), Sort: sort}
	filters := make([]string, 0, 4)
	if pubID != "" {
		filters = append(filters, "publisherId = '"+escapeSearchFilterValue(pubID)+"'")
	}
	if catID != "" {
		filters = append(filters, "categoryId = '"+escapeSearchFilterValue(catID)+"'")
	}
	if languageFilter != "" {
		// Langue explicitement demandée : filtre strict (les documents sans
		// langue sont exclus) et prioritaire sur les langues de lecture.
		filters = append(filters, "language = '"+escapeSearchFilterValue(languageFilter)+"'")
	} else if pubID == "" && h.pool != nil && userID != "" {
		// La recherche publique est une surface de découverte : mêmes langues
		// explicites que Découvrir, avec fail-open sur les documents sans langue.
		// Le scope « mine » (publisherId) garde tout : on cherche dans SES contenus.
		if prefs, langErr := resolver.Resolve(r.Context(), h.pool, userID); langErr != nil {
			log.Printf("[search] reading languages: %v", langErr)
		} else if filter := language.SearchFilter("language", prefs.Filtering()); filter != "" {
			filters = append(filters, filter)
		}
	}
	if len(filters) > 0 {
		req.Filter = strings.Join(filters, " AND ")
	}

	results, err := h.searcher.Search(r.Context(), query, req)
	if err != nil || results == nil {
		log.Printf("[search] meilisearch: %v", err)
		response.Internal(w)
		return
	}

	hits := results.Hits
	if hits == nil {
		hits = meilisearch.Hits{}
	}

	// 🔒 Zéro-fuite : l'index Meilisearch stocke le contenu BRUT des articles et
	// les hits sont renvoyés tels quels. Le contenu premium complet n'est servi
	// que si l'appelant authentifié détient la publication (scope studio) ;
	// sinon (public, anonyme, ou publication d'un tiers) on retronque.
	if !h.ownsPublisher(r.Context(), userID, pubID) {
		redactPremiumHitContents(hits)
	}

	// 🔒 Éligibilité : l'index Meilisearch peut être en retard (brouillon,
	// dépublication) et ne connaît ni profileVisibility ni les blocages. La
	// base fait foi : on retire les hits non publiés (sauf scope « mine » d'un
	// membre de la publication), ceux d'un profil privé ou bloqué.
	before := len(hits)
	hits, err = h.filterVisibleArticleHits(r.Context(), hits, userID, pubID)
	if err != nil {
		// Base indisponible : on refuse la page plutôt que de servir des hits
		// non vérifiés (compte privé, blocage). L'ancien code renvoyait la
		// liste brute en journalisant à peine.
		log.Printf("[search] visibility filter: %v", err)
		response.Internal(w)
		return
	}
	estimatedTotal := results.EstimatedTotalHits - int64(before-len(hits))
	if estimatedTotal < 0 {
		estimatedTotal = 0
	}

	// Curseur suivant : on se base sur les hits réellement consommés dans
	// l'index (avant filtrage de visibilité), sinon une page filtrée ferait
	// sauter des documents.
	nextCursor := nextArticlesCursor(offset, before, estimatedTotal, limit)

	// Sérialisation explicite : les hits meilisearch sont des maps de
	// json.RawMessage, stables en sortie.
	out, err := json.Marshal(map[string]any{
		"hits":               hits,
		"estimatedTotalHits": estimatedTotal,
		"nextCursor":         nextCursor,
	})
	if err != nil {
		response.Internal(w)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	_, _ = w.Write(out)
}

// escapeSearchFilterValue neutralise les quotes d'une valeur insérée dans un
// filtre Meilisearch (les valeurs sont toujours entre quotes simples).
func escapeSearchFilterValue(v string) string {
	return strings.ReplaceAll(v, "'", "''")
}

// nextArticlesCursor calcule l'offset de la page suivante.
//
// `rawHits` est le nombre de hits consommés dans l'index AVANT filtrage : une
// page dont tous les hits sont filtrés renvoie donc `offset + rawHits`, pas
// `offset` (sinon « Charger plus » rejouerait indéfiniment la même page vide).
// Si Meilisearch omet l'estimation totale, une page pleine laisse la
// possibilité de continuer.
func nextArticlesCursor(offset, rawHits int, estimatedTotal int64, limit int) any {
	consumed := offset + rawHits
	if int64(consumed) < estimatedTotal || (estimatedTotal == 0 && rawHits == limit) {
		return strconv.Itoa(consumed)
	}
	return nil
}

// filterVisibleArticleHits ne garde que les hits dont l'article existe encore
// en base et que le viewer peut voir. L'index Meilisearch peut être en retard
// (brouillon, dépublication) : la base est la source de vérité.
//
//   - Visibilité publique : article `published = true`, non programmé dans le
//     futur, auteur ni suspendu ni shadowban, et profil visible via le prédicat
//     canonique `can_view_profile`. Le profil qui décide est celui du
//     propriétaire de la publication s'il existe (média), sinon celui de
//     l'auteur — sans ce repli, tous les articles d'une publication MEDIA
//     disparaissaient (aucun User n'a `publisherId` = publication média).
//   - Scope d'une publication (`publisherId`, recherche « mine » du studio) :
//     un membre actif (owner/admin/editor/writer) de cette publication voit
//     aussi ses brouillons et articles programmés. Sans scope, un contenu non
//     publié n'est jamais servi, même à son auteur.
//
// Une erreur SQL est remontée : servir la liste non filtrée en cas de panne
// laissait fuiter comptes privés, brouillons et blocages.
func (h *Handler) filterVisibleArticleHits(ctx context.Context, hits meilisearch.Hits, viewerID string, scopePublisherID string) (meilisearch.Hits, error) {
	if h.pool == nil || len(hits) == 0 {
		return hits, nil
	}

	ids := make([]string, 0, len(hits))
	hitID := make([]string, len(hits))
	hitPub := make([]string, len(hits))
	for i, hit := range hits {
		var id, pubID string
		if raw, ok := hit["id"]; ok {
			_ = json.Unmarshal(raw, &id)
		}
		if raw, ok := hit["publisherId"]; ok {
			_ = json.Unmarshal(raw, &pubID)
		}
		hitID[i] = id
		hitPub[i] = pubID
		if id != "" {
			ids = append(ids, id)
		}
	}

	type eligibility struct {
		publiclyVisible bool
		member          bool
	}
	byID := make(map[string]eligibility, len(ids))
	if len(ids) > 0 {
		viewer := toUUID(viewerID)
		rows, err := h.pool.Query(ctx, `
			SELECT a.id::text,
			       (a.published = true
			        AND (a."scheduledAt" IS NULL OR a."scheduledAt" <= now())
			        AND u."isShadowbanned" = false
			        AND u."isSuspended" = false
			        AND can_view_profile($2, COALESCE(po.id, u.id))) AS publicly_visible,
			       (($3::uuid IS NOT NULL) AND (
			          EXISTS (SELECT 1 FROM "User" owner
			                  WHERE owner.id = $3::uuid AND owner."publisherId" = a."publisherId")
			          OR EXISTS (SELECT 1 FROM "MediaMember" mm
			                     JOIN "Media" md ON md.id = mm."mediaId"
			                     WHERE md."publisherId" = a."publisherId"
			                       AND mm."userId" = $3::uuid
			                       AND mm.status = 'active'
			                       AND mm.role IN ('owner', 'admin', 'editor', 'writer'))
			       )) AS is_member
			FROM "Article" a
			JOIN "User" u ON u.id = a."authorId"
			LEFT JOIN LATERAL (
			  SELECT owner.id AS id
			  FROM "Publisher" pv
			  JOIN "User" owner ON owner."publisherId" = pv.id
			  WHERE pv.id = a."publisherId"
			  LIMIT 1
			) po ON true
			WHERE a.id = ANY($1::text[])`, ids, viewer, viewer)
		if err != nil {
			return nil, err
		}
		defer rows.Close()
		for rows.Next() {
			var id string
			var e eligibility
			if err := rows.Scan(&id, &e.publiclyVisible, &e.member); err != nil {
				return nil, err
			}
			byID[id] = e
		}
		if err := rows.Err(); err != nil {
			return nil, err
		}
	}

	filtered := make(meilisearch.Hits, 0, len(hits))
	for i, hit := range hits {
		e, ok := byID[hitID[i]]
		if !ok {
			// Article supprimé entre l'indexation et la recherche, ou hit
			// sans id vérifiable : il disparaît.
			continue
		}
		if e.publiclyVisible {
			filtered = append(filtered, hit)
			continue
		}
		// Scope « mine » : un membre actif de la publication demandée voit
		// aussi ses brouillons et articles programmés.
		if scopePublisherID != "" && hitPub[i] == scopePublisherID && e.member {
			filtered = append(filtered, hit)
		}
	}
	return filtered, nil
}

// redactPremiumHitContents remplace, dans les hits de recherche PUBLIQUE, le
// `content` d'un article premium par sa version tronquée au paywall. Les hits
// portent `isPremium` mais pas la visibilité complète : on tronque donc au
// niveau le plus restrictif (abonnés payants), jamais moins.
func redactPremiumHitContents(hits meilisearch.Hits) {
	for _, hit := range hits {
		var premium bool
		if raw, ok := hit["isPremium"]; ok {
			_ = json.Unmarshal(raw, &premium)
		}
		if !premium {
			continue
		}
		var content string
		if raw, ok := hit["content"]; ok {
			if err := json.Unmarshal(raw, &content); err != nil {
				continue
			}
		}
		cut := articles.SliceContentAtPaywall(
			content, articles.UserEntitlements{}, articles.VisPaidSubscribers, nil,
		)
		encoded, err := json.Marshal(cut.Content)
		if err != nil {
			continue
		}
		hit["content"] = json.RawMessage(encoded)
	}
}

// searchSemantic cherche par similarité sémantique (jina + pgvector).
// Réponse : { items: [...] } — ou 503 si le service d'embedding n'est pas
// configuré (le fallback lexical /search/articles reste disponible).
func (h *Handler) searchSemantic(w http.ResponseWriter, r *http.Request) {
	query := strings.TrimSpace(r.URL.Query().Get("q"))
	if query == "" {
		response.OK(w, map[string]any{"items": []any{}})
		return
	}
	if len(query) > maxSearchQueryLength {
		response.Error(w, http.StatusBadRequest, "Recherche trop longue")
		return
	}
	limit := middleware.ClampLimit(r.URL.Query().Get("limit"), 10, 50)

	userID, _ := middleware.UserID(r.Context())
	items, err := h.semantic.Search(r.Context(), query, limit, userID)
	if err != nil {
		if errors.Is(err, ErrNoEmbeddingService) {
			response.Error(w, http.StatusServiceUnavailable, "Recherche sémantique indisponible (embedding non configuré)")
			return
		}
		log.Printf("[search] semantic: %v", err)
		response.Internal(w)
		return
	}
	response.OK(w, map[string]any{"items": items})
}

func envOr(key, def string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return def
}

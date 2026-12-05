package creator

import (
	"context"
	"errors"
	"log"
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/qoefi/api/internal/middleware"
	"github.com/qoefi/api/internal/response"
)

// =====================================================================
// 🖍️ Surlignages publics exposés à l'API créateur (clé API, scope READ).
// Couvre les articles liés au créateur : publication de la clé, articles
// signés ou co-écrits (_CoAuthors). Filtre optionnel par slug d'article.
// =====================================================================

type apiHighlightItem struct {
	ID       string  `json:"id"`
	Text     string  `json:"text"`
	Note     *string `json:"note,omitempty"`
	IsPublic bool    `json:"isPublic"`
	// IsOfficial = annotation éditoriale de l'auteur de l'article.
	IsOfficial bool `json:"isOfficial"`
	// QuoteOrdinal = occurrence du passage cité (déduplication).
	QuoteOrdinal int             `json:"quoteOrdinal"`
	CreatedAt    string          `json:"createdAt"`
	Upvotes      int64           `json:"upvotesCount"`
	Comments     int64           `json:"commentsCount"`
	Reader       apiActor        `json:"reader"`
	Article      apiArticleBrief `json:"article"`
}

type apiActor struct {
	ID       string  `json:"id"`
	Username *string `json:"username"`
	Name     *string `json:"name"`
	LogoURL  *string `json:"logoUrl"`
}

type apiArticleBrief struct {
	ID      string   `json:"id"`
	Slug    string   `json:"slug"`
	Title   string   `json:"title"`
	Authors []string `json:"authors"`
}

type apiHighlightsPage struct {
	Items      []apiHighlightItem `json:"items"`
	NextCursor string             `json:"nextCursor"`
	HasMore    bool               `json:"hasMore"`
}

const apiHighlightsQuery = `
	SELECT h.id, h.text, h.note, h."isPublic", h."isOfficial", h."quoteOrdinal", h."createdAt",
	       h."upvotesCount",
	       (SELECT COUNT(*) FROM "AnnotationComment" c WHERE c."highlightId" = h.id) AS comments,
	       u.id::text AS reader_id, u.username, u.name, u."logoUrl",
	       a.id AS article_id, a.slug, a.title, a."authorId"::text AS author_id
	FROM "Highlight" h
	JOIN "Article" a ON a.id = h."articleId"
	JOIN "User" u ON u.id = h."readerId"
	WHERE h."isPublic" = true
	  AND (
	    a."publisherId" = $1
	    OR ($2 <> '' AND a."authorId"::text = $2)
	    OR ($3 <> '' AND a.id IN (SELECT "A" FROM "_CoAuthors" WHERE "B"::text = $3))
	  )`

// apiHighlightsPage renvoie une page de surlignages publics des lecteurs.
// articleSlug optionnel : restreint à un seul article.
func (h *Handler) apiHighlightsPage(
	ctx context.Context,
	publisherID, userID, articleSlug string,
	officialOnly bool,
	limit, offset int,
) (apiHighlightsPage, error) {
	page := apiHighlightsPage{Items: []apiHighlightItem{}}
	if limit <= 0 || limit > 100 {
		limit = 20
	}
	if offset < 0 {
		offset = 0
	}

	query := apiHighlightsQuery
	args := []any{publisherID, userID, userID}
	if articleSlug != "" {
		query += ` AND a.slug = $4`
		args = append(args, articleSlug)
	}
	if officialOnly {
		n := len(args) + 1
		query += ` AND h."isOfficial" = $` + strconv.Itoa(n)
		args = append(args, true)
	}
	query += `
		ORDER BY h."createdAt" DESC, h.id DESC
		LIMIT $` + strconv.Itoa(len(args)+1) + ` OFFSET $` + strconv.Itoa(len(args)+2)
	args = append(args, limit+1, offset)

	rows, err := h.pool.Query(ctx, query, args...)
	if err != nil {
		return page, err
	}
	defer rows.Close()

	articleIDs := map[string]int{}
	for rows.Next() {
		var it apiHighlightItem
		var readerName, readerUsername, readerLogo *string
		var articleAuthorID string
		var createdAt time.Time
		if err := rows.Scan(
			&it.ID, &it.Text, &it.Note, &it.IsPublic, &it.IsOfficial, &it.QuoteOrdinal, &createdAt,
			&it.Upvotes, &it.Comments,
			&it.Reader.ID, &readerUsername, &readerName, &readerLogo,
			&it.Article.ID, &it.Article.Slug, &it.Article.Title, &articleAuthorID,
		); err != nil {
			continue
		}
		it.CreatedAt = createdAt.Format("2006-01-02T15:04:05Z07:00")
		it.Reader.Username = readerUsername
		it.Reader.Name = readerName
		it.Reader.LogoURL = readerLogo
		it.Article.Authors = []string{articleAuthorID}
		if _, seen := articleIDs[it.Article.ID]; !seen {
			articleIDs[it.Article.ID] = len(page.Items)
		}
		page.Items = append(page.Items, it)
	}
	if err := rows.Err(); err != nil {
		return page, err
	}

	h.appendCoAuthors(ctx, page.Items, articleIDs)

	if len(page.Items) > limit {
		page.Items = page.Items[:limit]
		page.HasMore = true
		page.NextCursor = strconv.Itoa(offset + limit)
	}
	return page, nil
}

// appendCoAuthors complète article.authors avec les co-auteurs (batch unique).
func (h *Handler) appendCoAuthors(ctx context.Context, items []apiHighlightItem, articleIDs map[string]int) {
	if len(articleIDs) == 0 {
		return
	}
	args := make([]string, 0, len(articleIDs))
	for id := range articleIDs {
		args = append(args, id)
	}
	rows, err := h.pool.Query(ctx, `
		SELECT c."A", u.id::text
		FROM "_CoAuthors" c JOIN "User" u ON u.id = c."B"
		WHERE c."A" = ANY($1::text[])`, args)
	if err != nil {
		log.Printf("[creator] co-auteurs: %v", err)
		return
	}
	defer rows.Close()
	for rows.Next() {
		var articleID, coAuthorID string
		if err := rows.Scan(&articleID, &coAuthorID); err != nil {
			continue
		}
		if idx, ok := articleIDs[articleID]; ok && idx < len(items) {
			items[idx].Article.Authors = append(items[idx].Article.Authors, coAuthorID)
		}
	}
}

// apiComment est une réponse/discussion sur un surlignage, exposée à
// l'API créateur. IsAuthor = commentaire de l'auteur de l'article
// (réponse éditoriale) — permet au front de la styliser comme telle.
type apiComment struct {
	ID        string   `json:"id"`
	Content   string   `json:"content"`
	CreatedAt string   `json:"createdAt"`
	Author    apiActor `json:"author"`
	IsAuthor  bool     `json:"isAuthor"`
}

// highlightComments renvoie les commentaires d'un surlignage, auteur de
// l'article résolu pour poser le flag isAuthor.
func (h *Handler) highlightComments(ctx context.Context, publisherID, userID, highlightID string) ([]apiComment, error) {
	// Portée créateur : l'annotation doit appartenir à un article de la
	// publication de la clé, signé par l'utilisateur ou co-écrit par lui.
	var owned int
	err := h.pool.QueryRow(ctx, `
		SELECT 1
		FROM "Highlight" h
		JOIN "Article" a ON a.id = h."articleId"
		WHERE h.id = $1
		  AND (a."publisherId" = $2
		       OR ($3 <> '' AND a."authorId"::text = $3)
		       OR ($3 <> '' AND a.id IN (SELECT "A" FROM "_CoAuthors" WHERE "B"::text = $3)))
		LIMIT 1`, highlightID, publisherID, userID).Scan(&owned)
	if err != nil {
		return nil, err
	}

	out := []apiComment{}
	rows, err := h.pool.Query(ctx, `
		SELECT c.id::text, c.content, c."createdAt",
		       u.id::text, u.username, u.name, u."logoUrl",
		       COALESCE(a."authorId"::text, ''),
		       (c."authorId"::text = COALESCE(a."authorId"::text,''))
		FROM "AnnotationComment" c
		JOIN "User" u ON u.id = c."authorId"
		JOIN "Highlight" h ON h.id = c."highlightId"
		JOIN "Article" a ON a.id = h."articleId"
		WHERE c."highlightId" = $1
		ORDER BY c."createdAt" ASC, c."id" ASC`, highlightID)
	if err != nil {
		return out, err
	}
	defer rows.Close()

	for rows.Next() {
		var c apiComment
		var createdAt time.Time
		var articleAuthor string
		if err := rows.Scan(
			&c.ID, &c.Content, &createdAt,
			&c.Author.ID, &c.Author.Username, &c.Author.Name, &c.Author.LogoURL,
			&articleAuthor, &c.IsAuthor,
		); err != nil {
			continue
		}
		c.CreatedAt = createdAt.Format("2006-01-02T15:04:05Z07:00")
		out = append(out, c)
	}
	return out, rows.Err()
}

// effectiveSlugsByArticle charge en UNE requête les variantes de slug de tous
// les articles d'une page. La liste appelait auparavant withEffectiveSlugs par
// article : N+1 requêtes pour N résultats.
func (h *Handler) effectiveSlugsByArticle(ctx context.Context, articleIDs []string) (map[string]map[string]string, error) {
	out := make(map[string]map[string]string, len(articleIDs))
	if len(articleIDs) == 0 {
		return out, nil
	}
	rows, err := h.pool.Query(ctx,
		`SELECT "articleId", "ownerUserId"::text, slug FROM "ArticleSlug" WHERE "articleId" = ANY($1::text[])`,
		articleIDs)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var articleID, ownerID, slug string
		if err := rows.Scan(&articleID, &ownerID, &slug); err != nil {
			return nil, err
		}
		if out[articleID] == nil {
			out[articleID] = map[string]string{}
		}
		out[articleID][ownerID] = slug
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return out, nil
}

// applyEffectiveSlugs pose le slug effectif de chaque auteur (variante
// personnelle ou slug principal) à partir des surcharges déjà chargées.
func applyEffectiveSlugs(authors []apiAuthor, baseSlug string, overrides map[string]string) []apiAuthor {
	for i := range authors {
		out := baseSlug
		if v, ok := overrides[authors[i].ID]; ok && v != "" {
			out = v
		}
		authors[i].Slug = out
	}
	return authors
}

// applyPageEffectiveSlugs résout les slugs d'auteurs de toute une page avec
// une seule requête, quel que soit le nombre d'articles.
func (h *Handler) applyPageEffectiveSlugs(ctx context.Context, page *apiArticlesPage) {
	if len(page.Items) == 0 {
		return
	}
	ids := make([]string, 0, len(page.Items))
	for i := range page.Items {
		ids = append(ids, page.Items[i].ID)
	}
	overrides, err := h.effectiveSlugsByArticle(ctx, ids)
	if err != nil {
		// Le slug personnel est un enrichissement : une panne de la table
		// ArticleSlug ne doit pas vider la liste. On retombe sur le slug
		// principal, comme le faisait le helper unitaire.
		log.Printf("[creator] effective slugs page: %v", err)
	}
	for i := range page.Items {
		page.Items[i].Authors = applyEffectiveSlugs(
			page.Items[i].Authors, page.Items[i].Slug, overrides[page.Items[i].ID],
		)
	}
}

// withEffectiveSlugs remplace le champ slug de chaque auteur par SON slug
// effectif pour cet article (variant personnel ou slug principal).
func (h *Handler) withEffectiveSlugs(
	ctx context.Context,
	articleID string,
	authors []apiAuthor,
	baseSlug string,
) []apiAuthor {
	if len(authors) == 0 {
		return authors
	}
	overrides, err := h.effectiveSlugsByArticle(ctx, []string{articleID})
	if err != nil {
		log.Printf("[creator] effective slugs: %v", err)
		return applyEffectiveSlugs(authors, baseSlug, nil)
	}
	return applyEffectiveSlugs(authors, baseSlug, overrides[articleID])
}

// apiHighlights — GET /v1/creator/highlights : surlignages publics des
// lecteurs sur les articles liés au créateur (multi-auteurs inclus),
// paginés. Réservé aux clés API (scope READ).
func (h *Handler) apiHighlights(w http.ResponseWriter, r *http.Request) {
	publisherID, _ := middleware.PublisherID(r.Context())
	userID, _ := middleware.UserID(r.Context())
	if userID == "" && publisherID == "" {
		response.Unauthorized(w, "Authentification requise")
		return
	}
	limit, offset := parseLimitCursor(r)
	officialOnly := r.URL.Query().Get("official") == "true"
	page, err := h.apiHighlightsPage(
		r.Context(),
		publisherID,
		userID,
		r.URL.Query().Get("article"),
		officialOnly,
		limit,
		offset,
	)
	if err != nil {
		log.Printf("[creator] api highlights: %v", err)
		response.Internal(w)
		return
	}
	response.OK(w, page)
}

// apiHighlightComments — GET /v1/creator/highlights/{id}/comments :
// discussion d'un surlignage, avec flag isAuthor sur les réponses
// éditoriales de l'auteur de l'article.
func (h *Handler) apiHighlightComments(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	publisherID, _ := middleware.PublisherID(r.Context())
	userID, _ := middleware.UserID(r.Context())
	comments, err := h.highlightComments(r.Context(), publisherID, userID, id)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			response.NotFound(w, "Annotation introuvable")
			return
		}
		log.Printf("[creator] highlight comments: %v", err)
		response.Internal(w)
		return
	}
	response.OK(w, map[string]any{"comments": comments})
}

// Package search — recherche sémantique (pgvector + jina-embeddings-v3).
package search

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/pgvector/pgvector-go"
	db "github.com/qoefi/api/internal/database"
	"github.com/qoefi/api/internal/language/resolver"
	"github.com/qoefi/api/internal/textutil"
	"github.com/qoefi/api/internal/vectorfeed"
)

// uuidString formate un pgtype.UUID en chaîne canonique.
func uuidString(u pgtype.UUID) string {
	if !u.Valid {
		return ""
	}
	return fmt.Sprintf("%x-%x-%x-%x-%x", u.Bytes[0:4], u.Bytes[4:6], u.Bytes[6:8], u.Bytes[8:10], u.Bytes[10:16])
}

// SemanticService effectue la recherche sémantique plein corpus : la requête
// est vectorisée par le service d'inférence (TEI, OpenAI-compatible), puis les
// articles publiés sont classés par similarité cosinus (index HNSW).
type SemanticService struct {
	pool     *pgxpool.Pool
	q        semanticQuerier
	embedder embedClient
}

type embedClient interface {
	Embed(ctx context.Context, text string) ([]float32, error)
}

// semanticQuerier est la surface de requêtes utilisée par SemanticService
// (mockable en test — *db.Queries l'implémente en prod).
type semanticQuerier interface {
	SearchSemanticArticles(ctx context.Context, params db.SearchSemanticArticlesParams) ([]db.SearchSemanticArticlesRow, error)
	SearchThoughts(ctx context.Context, params db.SearchThoughtsParams) ([]db.SearchThoughtsRow, error)
}

func NewSemanticService(pool *pgxpool.Pool) *SemanticService {
	return &SemanticService{
		pool: pool,
		q:    db.New(pool),
		embedder: &httpEmbedClient{
			base:  envOr("EMBEDDING_URL", "http://localhost:8081"),
			model: envOr("EMBEDDING_MODEL", "jina-embeddings-v3"),
			// Tâche typée jina pour les requêtes (retrieval.query). Vide =
			// champ omis (llama.cpp crashe sur ce champ ; TEI s'en passe).
			task: os.Getenv("EMBEDDING_QUERY_TASK"),
			http: &http.Client{Timeout: 60 * time.Second},
		},
	}
}

// embeddingDims retourne la dimension cible (MRL) : EMBEDDING_DIMS, défaut 512.
// Doit correspondre à la colonne vector(512) en base.
func embeddingDims() int {
	d, _ := strconv.Atoi(os.Getenv("EMBEDDING_DIMS"))
	if d < 64 || d > 4096 {
		d = 512
	}
	return d
}

// httpEmbedClient appelle le service d'inférence (API OpenAI-compatible).
type httpEmbedClient struct {
	base  string
	model string
	// task est la tâche jina-embeddings-v3 (retrieval.query etc.). Vide =
	// champ omis (compatibilité llama.cpp / services sans tâches typées).
	task string
	http *http.Client
}

func (c *httpEmbedClient) Embed(ctx context.Context, text string) ([]float32, error) {
	payload := map[string]any{
		"model": c.model,
		"input": text,
	}
	if c.task != "" {
		// Tâche de récupération (recherche), pas d'indexation.
		payload["task"] = c.task
	}
	body, _ := json.Marshal(payload)
	req, err := http.NewRequestWithContext(
		ctx, http.MethodPost,
		strings.TrimSuffix(c.base, "/")+"/v1/embeddings",
		bytes.NewReader(body),
	)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")

	resp, err := c.http.Do(req)
	if err != nil {
		return nil, fmt.Errorf("embedding service unreachable: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("embedding service status %d", resp.StatusCode)
	}

	var out struct {
		Data []struct {
			Embedding []float32 `json:"embedding"`
		} `json:"data"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&out); err != nil {
		return nil, fmt.Errorf("embedding response decode: %w", err)
	}
	if len(out.Data) == 0 || len(out.Data[0].Embedding) == 0 {
		return nil, fmt.Errorf("embedding response vide")
	}
	return out.Data[0].Embedding, nil
}

// SemanticHit est un article retourné par la recherche sémantique.
type SemanticHit struct {
	ID          string  `json:"id"`
	Title       string  `json:"title"`
	Slug        string  `json:"slug"`
	IsPremium   bool    `json:"isPremium"`
	ReadingTime int     `json:"readingTime"`
	CreatedAt   string  `json:"createdAt"`
	PublisherID string  `json:"publisherId"`
	AuthorID    string  `json:"authorId"`
	AuthorName  *string `json:"authorName"`
	AuthorLogo  *string `json:"authorLogo"`
	Publisher   *string `json:"publisherName"`
	Score       float64 `json:"score"`
}

// Search vectorise la requête et retourne les articles les plus proches.
// Erreur sentinelle ErrNoEmbeddingService si l'inférence n'est pas branchée.
var ErrNoEmbeddingService = fmt.Errorf("service d'embedding non configuré")

// truncateQueryUTF8 tronque une requête de recherche à maxBytes sur une
// frontière de rune UTF-8 valide.

// Search vectorise la requête et retourne les articles les plus proches.
// `viewerID` sert au prédicat de visibilité (compte privé, blocage) : la
// recherche sémantique fuyait les articles d'auteurs bloqués ou de comptes
// privés, là où la recherche lexicale les filtrait déjà.
func (s *SemanticService) Search(ctx context.Context, query string, limit int, viewerID string) ([]SemanticHit, error) {
	if os.Getenv("EMBEDDING_URL") == "" {
		return nil, ErrNoEmbeddingService
	}
	if limit <= 0 || limit > 50 {
		limit = 10
	}

	query = textutil.TruncateUTF8(strings.TrimSpace(query), 1500)
	if query == "" {
		return []SemanticHit{}, nil
	}

	vec, err := s.embedder.Embed(ctx, query)
	if err != nil {
		return nil, err
	}
	// MRL : tronque à la dimension stockée (512), refuse un vecteur trop court
	// et normalise L2 sur la sphère unité (cosinus).
	dims := embeddingDims()
	if len(vec) < dims {
		return nil, fmt.Errorf("dimension %d < %d", len(vec), dims)
	}
	vec = vectorfeed.Normalize(vec[:dims])

	// Même filtre explicite que la recherche lexicale et Découvrir. Une panne
	// de résolution laisse la recherche intacte (fail-open) : la langue est un
	// raffinement, jamais un prérequis.
	filtering := []string{}
	if s.pool != nil && viewerID != "" {
		if prefs, err := resolver.Resolve(ctx, s.pool, viewerID); err == nil {
			filtering = prefs.Filtering()
		}
	}
	rows, err := s.q.SearchSemanticArticles(ctx, db.SearchSemanticArticlesParams{
		Column1:  pgvector.NewVector(vec),
		Limit:    int32(limit),
		ViewerID: toUUID(viewerID),
		Column4:  filtering,
	})
	if err != nil {
		return nil, err
	}

	out := make([]SemanticHit, 0, len(rows))
	for _, r := range rows {
		var authorName, authorLogo *string
		if r.AuthorName.Valid {
			v := r.AuthorName.String
			authorName = &v
		}
		if r.AuthorLogo.Valid {
			v := r.AuthorLogo.String
			authorLogo = &v
		}
		var pubName *string
		v := r.PublisherName
		pubName = &v
		out = append(out, SemanticHit{
			ID:          r.ID,
			Title:       r.Title,
			Slug:        r.Slug,
			IsPremium:   r.IsPremium,
			ReadingTime: int(r.ReadingTime),
			CreatedAt:   r.CreatedAt.Time.Format(time.RFC3339),
			PublisherID: r.PublisherId,
			AuthorID:    uuidString(r.AuthorId),
			AuthorName:  authorName,
			AuthorLogo:  authorLogo,
			Publisher:   pubName,
			Score:       r.Score,
		})
	}
	return out, nil
}

// ThoughtHit — pensée trouvée par la recherche lexicale (contrat web
// search.searchThoughts : { id, content, author, createdAt, ... }).
type ThoughtHit struct {
	ID          string   `json:"id"`
	Content     string   `json:"content"`
	Tags        []string `json:"tags"`
	ImageURL    *string  `json:"imageUrl"`
	CreatedAt   string   `json:"createdAt"`
	AuthorID    string   `json:"authorId"`
	AuthorName  *string  `json:"authorName"`
	AuthorUser  *string  `json:"authorUsername"`
	AuthorLogo  *string  `json:"authorLogo"`
	IsCertified bool     `json:"isCertified"`
	LikeCount   int32    `json:"likeCount"`
	RepostCount int32    `json:"repostCount"`
	ReplyCount  int32    `json:"replyCount"`
}

// SearchThoughts cherche les pensées publiques par contenu/tags (ILIKE,
// parité search.searchThoughts Prisma — sans Meilisearch).
func toUUID(id string) pgtype.UUID {
	var uuid pgtype.UUID
	_ = uuid.Scan(id)
	return uuid
}

// escapeLikePattern neutralise les caractères spéciaux PostgreSQL LIKE/ILIKE
// (`\`, `%`, `_`) afin qu'une saisie finissant par `\` ne provoque pas SQLSTATE 22025.
var likeEscaper = strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`)

func escapeLikePattern(q string) string {
	return likeEscaper.Replace(q)
}

// ThoughtSearchFilter porte les filtres avancés optionnels de la recherche
// de pensées : tag exact (insensible à la casse) et fenêtre en jours.
type ThoughtSearchFilter struct {
	Tag       string
	SinceDays int
}

func (s *SemanticService) SearchThoughts(
	ctx context.Context, query string, limit, offset int, viewerID string, filters ...ThoughtSearchFilter,
) ([]ThoughtHit, bool, error) {
	var filter ThoughtSearchFilter
	if len(filters) > 0 {
		filter = filters[0]
	}
	// Le `#` d'un hashtag est un marqueur d'intention : le terme nu matche le
	// contenu comme les tags (parité searchThoughts TS).
	query = strings.TrimPrefix(strings.TrimSpace(query), "#")
	if limit <= 0 {
		limit = 20
	}
	if limit > 50 {
		limit = 50
	}
	// Un offset hors bornes débordait l'int32 du paramètre SQL (valeur
	// négative) ; on le plafonne comme le curseur du handler.
	if offset < 0 {
		offset = 0
	}
	if offset > maxSearchCursor {
		offset = maxSearchCursor
	}
	if query == "" {
		return []ThoughtHit{}, false, nil
	}

	// Une ligne de plus que demandé : elle sert uniquement à savoir s'il reste
	// une page, sans COUNT() supplémentaire.
	filtering := []string{}
	if s.pool != nil && viewerID != "" {
		if prefs, err := resolver.Resolve(ctx, s.pool, viewerID); err == nil {
			filtering = prefs.Filtering()
		}
	}
	rows, err := s.q.SearchThoughts(ctx, db.SearchThoughtsParams{
		Column1:  pgtype.Text{String: escapeLikePattern(query), Valid: true},
		Limit:    int32(limit + 1),
		Offset:   int32(offset),
		ViewerID: toUUID(viewerID),
		Column5:  filtering,
		Column6:  strings.TrimSpace(filter.Tag),
		Column7:  int32(filter.SinceDays),
	})
	if err != nil {
		return nil, false, err
	}
	hasMore := len(rows) > limit
	if hasMore {
		rows = rows[:limit]
	}
	out := make([]ThoughtHit, 0, len(rows))
	for _, r := range rows {
		hit := ThoughtHit{
			ID:          r.ID,
			Content:     r.Content,
			Tags:        r.Tags,
			CreatedAt:   r.CreatedAt.Time.Format(time.RFC3339),
			AuthorID:    r.AuthorID,
			IsCertified: r.AuthorCertified,
			LikeCount:   r.LikeCount,
			RepostCount: r.RepostCount,
			ReplyCount:  r.ReplyCount,
		}
		if r.ImageUrl.Valid {
			hit.ImageURL = &r.ImageUrl.String
		}
		if r.AuthorName.Valid {
			hit.AuthorName = &r.AuthorName.String
		}
		if r.AuthorUsername.Valid {
			hit.AuthorUser = &r.AuthorUsername.String
		}
		if r.AuthorLogo.Valid {
			hit.AuthorLogo = &r.AuthorLogo.String
		}
		out = append(out, hit)
	}
	return out, hasMore, nil
}

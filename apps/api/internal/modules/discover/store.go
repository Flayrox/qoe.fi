package discover

import (
	"context"
	"errors"
	"fmt"
	"regexp"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/qoefi/api/internal/eligibility"
	"github.com/qoefi/api/internal/modules/articles"
	"github.com/qoefi/api/internal/modules/home"
	"github.com/qoefi/api/internal/textutil"
)

// AnchorArticle représente l'article source utilisé pour l'étagère because_you_liked.
type AnchorArticle struct {
	ID            string
	Title         string
	Slug          string
	EmbeddingText string
}

// Store abstrait les requêtes de découverte pour permettre le mocking en test unitaire.
type Store interface {
	PopularRecentArticles(ctx context.Context, viewerID string, excludeFollowed bool, limit int) ([]ArticleHit, error)
	LatestEngagedAnchor(ctx context.Context, viewerID string) (*AnchorArticle, error)
	SimilarArticles(ctx context.Context, anchorID, embeddingText, viewerID string, limit int) ([]ArticleHit, error)
	TopicArticles(ctx context.Context, topic, viewerID string, limit int) ([]ArticleHit, error)
	FallbackActiveTopics(ctx context.Context, limit int) ([]string, error)
}

// TrendsProvider fournit les sujets émergents (implémenté par *home.Service).
type TrendsProvider interface {
	GetSemanticTrends(ctx context.Context, limit int) ([]home.SemanticTrendingTopic, error)
}

// CreatorsProvider fournit les créateurs suggérés (implémenté par *home.Service).
type CreatorsProvider interface {
	GetSuggestedCreators(ctx context.Context, userID string, limit int) ([]home.SuggestedCreator, error)
}

type pgStore struct {
	pool *pgxpool.Pool
}

func newPGStore(pool *pgxpool.Pool) *pgStore {
	return &pgStore{pool: pool}
}

func toUUID(id string) pgtype.UUID {
	var u pgtype.UUID
	if id != "" {
		_ = u.Scan(id)
	}
	return u
}

func textPtr(t pgtype.Text) *string {
	if !t.Valid {
		return nil
	}
	v := t.String
	return &v
}

var htmlTagRe = regexp.MustCompile(`<[^>]+>`)

// buildExcerpt produit un extrait sûr (tronqué au paywall avant nettoyage HTML)
// afin qu'aucun contenu premium ne fuite dans les cartes de découverte.
func buildExcerpt(seoDesc pgtype.Text, content, visibility string, tierID *string) string {
	if seoDesc.Valid {
		if trimmed := strings.TrimSpace(seoDesc.String); trimmed != "" {
			return textutil.TruncateUTF8(trimmed, 220)
		}
	}
	cut := articles.SliceContentAtPaywall(content, articles.UserEntitlements{}, visibility, tierID)
	plain := htmlTagRe.ReplaceAllString(cut.Content, " ")
	plain = strings.Join(strings.Fields(plain), " ")
	if len(plain) > 220 {
		return textutil.TruncateUTF8(plain, 217) + "..."
	}
	return plain
}

// articleSelectAndJoins centralise la projection et les jointures communes pour
// construire un ArticleHit complet avec compteurs et état viewer.
// $1 doit toujours être viewerUUID (pgtype.UUID, NULL si anonyme).
const articleSelectAndJoins = `
	SELECT a.id, a.slug, a.title, a.content, a."seoDescription",
	       a."imageUrl", a."readingTime", a.visibility::text, a."tierId",
	       COALESCE(a."scheduledAt", a."createdAt") AS published_at,
	       a."authorId"::text,
	       u.name, u.username, u."logoUrl", u."isCertified",
	       p.id, p.name, p.slug, p.subdomain, p."customDomain", p."logoUrl", p.type::text,
	       c.id, c.name, c.slug,
	       (SELECT count(*)::int FROM "Interaction" i WHERE i."targetType" = 'ARTICLE' AND i.kind = 'LIKE' AND i."targetId" = a.id) AS likes_count,
	       (SELECT count(*)::int FROM "Interaction" i WHERE i."targetType" = 'ARTICLE' AND i.kind = 'REPOST' AND i."targetId" = a.id) AS reposts_count,
	       (SELECT count(*)::int FROM "Post" cp WHERE cp."rootArticleId" = a.id AND cp."parentId" IS NULL AND cp."deletedAt" IS NULL) AS comments_count,
	       EXISTS(SELECT 1 FROM "Interaction" i WHERE $1::uuid IS NOT NULL AND i."userId" = $1::uuid AND i."targetType" = 'ARTICLE' AND i.kind = 'LIKE' AND i."targetId" = a.id) AS is_liked,
	       EXISTS(SELECT 1 FROM "Bookmark" b WHERE $1::uuid IS NOT NULL AND b."readerId" = $1::uuid AND b."articleId" = a.id) AS is_bookmarked,
	       EXISTS(SELECT 1 FROM "Interaction" i WHERE $1::uuid IS NOT NULL AND i."userId" = $1::uuid AND i."targetType" = 'ARTICLE' AND i.kind = 'REPOST' AND i."targetId" = a.id) AS is_reposted
	FROM "Article" a
	JOIN "User" u ON u.id = a."authorId"
	JOIN "Publisher" p ON p.id = a."publisherId"
	LEFT JOIN "Category" c ON c.id = a."categoryId"
	LEFT JOIN LATERAL (
		SELECT owner.id AS id
		FROM "Publisher" pv
		JOIN "User" owner ON owner."publisherId" = pv.id
		WHERE pv.id = a."publisherId"
		LIMIT 1
	) po ON true
`

func baseEligibleWhere() string {
	return `
	WHERE a.published = true
	  AND a."isHiddenByModerator" = false
	  AND (a."scheduledAt" IS NULL OR a."scheduledAt" <= now())
	  AND u."isShadowbanned" = false
	  AND u."isSuspended" = false` + eligibility.ArticlePredicates(eligibility.Aliases{
		Entity:        "a",
		Authors:       []string{"u.id", "po.id"},
		Publisher:     `a."publisherId"`,
		Viewer:        "$1",
		RequirePublic: true,
	})
}

func scanArticleHits(rows pgx.Rows) ([]ArticleHit, error) {
	defer rows.Close()
	out := make([]ArticleHit, 0)
	for rows.Next() {
		var (
			id, slug, title, content, visibility, authorID             string
			seoDesc, imageURL, tierID                                  pgtype.Text
			readingTime                                                int32
			publishedAt                                                pgtype.Timestamp
			authorName, authorUsername, authorLogo                     pgtype.Text
			authorCertified                                            bool
			pubID, pubName, pubSlug, pubType                           string
			pubSubdomain, pubCustomDomain, pubLogo                     pgtype.Text
			catID, catName, catSlug                                    pgtype.Text
			likesCount, repostsCount, commentsCount                    int
			isLiked, isBookmarked, isReposted                          bool
		)
		if err := rows.Scan(
			&id, &slug, &title, &content, &seoDesc,
			&imageURL, &readingTime, &visibility, &tierID,
			&publishedAt,
			&authorID,
			&authorName, &authorUsername, &authorLogo, &authorCertified,
			&pubID, &pubName, &pubSlug, &pubSubdomain, &pubCustomDomain, &pubLogo, &pubType,
			&catID, &catName, &catSlug,
			&likesCount, &repostsCount, &commentsCount,
			&isLiked, &isBookmarked, &isReposted,
		); err != nil {
			return nil, err
		}

		var tierPtr *string
		if tierID.Valid {
			v := tierID.String
			tierPtr = &v
		}
		var cat *ArticleCategory
		if catID.Valid {
			cat = &ArticleCategory{
				ID:   catID.String,
				Name: catName.String,
				Slug: catSlug.String,
			}
		}

		pubAt := ""
		if publishedAt.Valid {
			pubAt = publishedAt.Time.UTC().Format(time.RFC3339)
		}

		out = append(out, ArticleHit{
			ID:          id,
			Slug:        slug,
			Title:       title,
			Excerpt:     buildExcerpt(seoDesc, content, visibility, tierPtr),
			CoverImage:  textPtr(imageURL),
			ReadingTime: int(readingTime),
			PublishedAt: pubAt,
			AuthorID:    authorID,
			Author: ArticleAuthor{
				ID:          authorID,
				Name:        textPtr(authorName),
				Username:    textPtr(authorUsername),
				LogoURL:     textPtr(authorLogo),
				IsCertified: authorCertified,
			},
			Publisher: &ArticlePublisher{
				ID:           pubID,
				Name:         pubName,
				Slug:         pubSlug,
				Subdomain:    textPtr(pubSubdomain),
				CustomDomain: textPtr(pubCustomDomain),
				LogoURL:      textPtr(pubLogo),
				Type:         pubType,
			},
			Category:      cat,
			LikesCount:    likesCount,
			RepostsCount:  repostsCount,
			CommentsCount: commentsCount,
			IsLiked:       isLiked,
			IsBookmarked:  isBookmarked,
			IsReposted:    isReposted,
		})
	}
	return out, rows.Err()
}

// PopularRecentArticles retourne les articles populaires des 7 derniers jours.
// Si excludeFollowed est true et viewerID non vide, exclut les publications suivies.
func (s *pgStore) PopularRecentArticles(ctx context.Context, viewerID string, excludeFollowed bool, limit int) ([]ArticleHit, error) {
	if s.pool == nil {
		return nil, errors.New("pool nil")
	}
	if limit <= 0 {
		limit = 10
	}
	viewer := toUUID(viewerID)
	q := articleSelectAndJoins + baseEligibleWhere() + `
	  AND COALESCE(a."scheduledAt", a."createdAt") >= now() - interval '7 days'`
	if excludeFollowed && viewer.Valid {
		q += `
	  AND NOT EXISTS (
	    SELECT 1 FROM "Follows" f
	    WHERE f."readerId" = $1::uuid AND f."publisherId" = a."publisherId"
	  )`
	}
	q += `
	ORDER BY (
		(SELECT count(*) FROM "Interaction" i WHERE i."targetType" = 'ARTICLE' AND i."targetId" = a.id) * 2
		+ (SELECT count(*) FROM "Bookmark" b WHERE b."articleId" = a.id) * 2
		+ (SELECT count(*) FROM "Post" cp WHERE cp."rootArticleId" = a.id AND cp."parentId" IS NULL AND cp."deletedAt" IS NULL)
	) DESC, COALESCE(a."scheduledAt", a."createdAt") DESC, a.id DESC
	LIMIT $2`

	rows, err := s.pool.Query(ctx, q, viewer, limit)
	if err != nil {
		return nil, err
	}
	return scanArticleHits(rows)
}

// LatestEngagedAnchor trouve le dernier article aimé, bookmarké ou lu (hors bounce)
// par le viewer qui possède un embedding calculé.
func (s *pgStore) LatestEngagedAnchor(ctx context.Context, viewerID string) (*AnchorArticle, error) {
	if s.pool == nil || viewerID == "" {
		return nil, nil
	}
	viewer := toUUID(viewerID)
	if !viewer.Valid {
		return nil, nil
	}

	const q = `
		WITH engaged AS (
			SELECT i."targetId" AS article_id, i."createdAt" AS ts
			FROM "Interaction" i
			WHERE i."userId" = $1::uuid AND i."targetType" = 'ARTICLE' AND i.kind = 'LIKE'
			UNION ALL
			SELECT b."articleId" AS article_id, b."createdAt" AS ts
			FROM "Bookmark" b
			WHERE b."readerId" = $1::uuid
			UNION ALL
			SELECT rs."articleId" AS article_id, rs."createdAt" AS ts
			FROM "ReadingSession" rs
			WHERE rs."userId" = $1::uuid AND rs.status <> 'BOUNCE'
		)
		SELECT a.id, a.title, a.slug, a."embedding"::text
		FROM engaged e
		JOIN "Article" a ON a.id = e.article_id
		WHERE a.published = true
		  AND a."embedding" IS NOT NULL
		ORDER BY e.ts DESC
		LIMIT 1`

	var anchor AnchorArticle
	err := s.pool.QueryRow(ctx, q, viewer).Scan(&anchor.ID, &anchor.Title, &anchor.Slug, &anchor.EmbeddingText)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, nil
		}
		return nil, err
	}
	return &anchor, nil
}

// SimilarArticles retourne les articles publiés éligibles les plus proches
// sémantiquement du vecteur d'ancrage (index HNSW pgvector).
func (s *pgStore) SimilarArticles(ctx context.Context, anchorID, embeddingText, viewerID string, limit int) ([]ArticleHit, error) {
	if s.pool == nil || embeddingText == "" {
		return nil, nil
	}
	if limit <= 0 {
		limit = 8
	}
	viewer := toUUID(viewerID)
	q := articleSelectAndJoins + baseEligibleWhere() + `
	  AND a."embedding" IS NOT NULL
	  AND a.id <> $2
	ORDER BY a."embedding" <=> $3::vector ASC
	LIMIT $4`

	rows, err := s.pool.Query(ctx, q, viewer, anchorID, embeddingText, limit)
	if err != nil {
		return nil, fmt.Errorf("similar articles: %w", err)
	}
	return scanArticleHits(rows)
}

// TopicArticles retourne les articles publiés éligibles associés à un tag sémantique
// ou une catégorie donnée.
func (s *pgStore) TopicArticles(ctx context.Context, topic, viewerID string, limit int) ([]ArticleHit, error) {
	if s.pool == nil || strings.TrimSpace(topic) == "" {
		return nil, nil
	}
	if limit <= 0 {
		limit = 8
	}
	viewer := toUUID(viewerID)
	q := articleSelectAndJoins + baseEligibleWhere() + `
	  AND (
	    $2 = ANY(a."semanticTags")
	    OR LOWER(COALESCE(c.name, '')) = LOWER($2)
	    OR LOWER(COALESCE(c.slug, '')) = LOWER($2)
	  )
	ORDER BY COALESCE(a."scheduledAt", a."createdAt") DESC, a.id DESC
	LIMIT $3`

	rows, err := s.pool.Query(ctx, q, viewer, topic, limit)
	if err != nil {
		return nil, err
	}
	return scanArticleHits(rows)
}

// FallbackActiveTopics retourne les tags sémantiques les plus fréquents sur les
// articles publiés récents quand GetSemanticTrends est vide.
func (s *pgStore) FallbackActiveTopics(ctx context.Context, limit int) ([]string, error) {
	if s.pool == nil {
		return nil, nil
	}
	if limit <= 0 {
		limit = 2
	}
	const q = `
		SELECT tag
		FROM (
			SELECT unnest(a."semanticTags") AS tag
			FROM "Article" a
			WHERE a.published = true
			  AND a."isHiddenByModerator" = false
			  AND cardinality(a."semanticTags") > 0
			  AND COALESCE(a."scheduledAt", a."createdAt") >= now() - interval '30 days'
		) t
		GROUP BY tag
		ORDER BY count(*) DESC, tag ASC
		LIMIT $1`

	rows, err := s.pool.Query(ctx, q, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var topics []string
	for rows.Next() {
		var t string
		if err := rows.Scan(&t); err != nil {
			return nil, err
		}
		topics = append(topics, t)
	}
	return topics, rows.Err()
}

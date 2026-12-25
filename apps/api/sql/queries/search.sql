-- name: GetArticleForSearch :one
SELECT id, title, content, slug, "authorId", "categoryId", "publisherId", published, "isPremium",
       COALESCE("language", '') AS language,
       "imageUrl", "readingTime",
       "seoTitle", "seoDescription", "createdAt", "updatedAt"
FROM "Article"
WHERE id = $1;

-- name: ListArticleSlugs :many
SELECT slug FROM "ArticleSlug" WHERE "articleId" = $1;

-- name: SearchThoughts :many
SELECT p.id, p.content, p.tags, p."imageUrl", p."createdAt", p."authorId"::text AS author_id,
       u.name AS author_name, u.username AS author_username, u."logoUrl" AS author_logo,
       u."isCertified" AS author_certified,
       p."likeCount", p."repostCount", p."replyCount"
FROM "Post" p
JOIN "User" u ON u.id = p."authorId"
WHERE p."isDraft" = false
  AND p."deletedAt" IS NULL
  AND p.visibility = 'public'
  AND u."isShadowbanned" = false
  AND u."isSuspended" = false
  -- Blocage symétrique + compte privé + abonnés + propriétaire : une seule
  -- source, le prédicat canonique en base (le propriétaire voyait auparavant
  -- ses propres pensées privées disparaître de sa recherche).
  AND can_view_profile($4, u.id)
  -- Langues de lecture explicites : tableau vide = fail-open.
  AND (
    COALESCE(cardinality($5::text[]), 0) = 0
    OR COALESCE(p."language", '') = ''
    OR language_base(p."language") = ANY($5::text[])
  )
  AND (
    p.content ILIKE '%' || $1 || '%'
    OR EXISTS (SELECT 1 FROM unnest(p.tags) AS tag WHERE tag ILIKE $1)
  )
  -- Filtres avancés optionnels : tag exact (insensible à la casse) et fenêtre
  -- temporelle en jours (0 = pas de borne).
  AND (
    $6::text = ''
    OR EXISTS (SELECT 1 FROM unnest(p.tags) AS tag WHERE lower(tag) = lower($6::text))
  )
  AND (
    $7::int = 0
    OR p."createdAt" >= now() - ($7::int * interval '1 day')
  )
ORDER BY p."createdAt" DESC, p.id DESC
LIMIT $2 OFFSET $3;

-- name: ListSearchCategories :many
-- Catégories ayant au moins un article publié : alimente le filtre catégorie
-- de la recherche sans exposer les catégories vides. Tri par volume puis nom.
SELECT c.id, c.name, c.slug, COUNT(a.id)::int AS article_count
FROM "Category" c
JOIN "Article" a ON a."categoryId" = c.id
WHERE a.published = true
GROUP BY c.id, c.name, c.slug
ORDER BY article_count DESC, c.name ASC
LIMIT 100;

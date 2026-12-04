-- name: GetUserByID :one
SELECT id, username, name, "logoUrl", "isCertified", "isShadowbanned", "isSuspended", role
FROM "User"
WHERE id = $1;

-- name: GetThoughtByID :one
SELECT p.id,
       p.content,
       p."authorId",
       p."createdAt",
       p."updatedAt",
       p.tags,
       p."imageUrl",
       p."likeCount",
       p."repostCount",
       p."replyCount",
       p."parentId",
       p."rootId",
       p."repostId",
       p."replyRestriction",
       p."isPinned",
       p."isHiddenByAuthor",
       p."isDraft",
       p."scheduledAt",
       p."deletedAt",
       u.id::text   AS author_id,
       u.name       AS author_name,
       u.username   AS author_username,
       u."logoUrl"  AS author_logo,
       u."isCertified" AS author_certified
FROM "Post" p
JOIN "User" u ON u.id = p."authorId"
WHERE p.id = $1
  AND p."deletedAt" IS NULL
  AND p."isHiddenByModerator" = false;

-- name: GetCanonicalThoughtID :one
SELECT COALESCE("repostId", id)::text AS id
FROM "Post"
WHERE id = $1;

-- name: GetThreadRootID :one
-- Racine du fil d'une pensée : la pensée de base à laquelle une réponse
-- doit être rattachée (rootId de la chaîne, sinon son id canonique).
SELECT COALESCE("rootId", COALESCE("repostId", id))::text AS id
FROM "Post"
WHERE id = $1;

-- name: CreateThought :one
INSERT INTO "Post" (id, "content", "authorId", "updatedAt", tags, "imageUrl", visibility, "contentVisibility", "isDraft", "scheduledAt", "triggerWarning", "parentId", "rootId", "repostId", "quotedArticleId", "quotedExcerpt", "quotedAnnotation", "replyRestriction", "isPinned", "likeCount", "repostCount", "replyCount", "language")
VALUES (gen_random_uuid()::text, sqlc.arg('content'), sqlc.arg('authorId'), now(), sqlc.arg('tags'), sqlc.arg('imageUrl'), sqlc.arg('visibility'), sqlc.arg('contentVisibility'), sqlc.arg('isDraft'), sqlc.arg('scheduledAt'), sqlc.arg('triggerWarning'), NULLIF(sqlc.arg('parentId'), ''), NULLIF(sqlc.arg('rootId'), ''), NULLIF(sqlc.arg('repostId'), ''), NULLIF(sqlc.arg('quotedArticleId'), ''), NULLIF(sqlc.arg('quotedExcerpt'), ''), sqlc.arg('quotedAnnotation'), sqlc.arg('replyRestriction'), false, 0, 0, 0, COALESCE(NULLIF(sqlc.arg('language')::text, ''), COALESCE((SELECT u."languageCode" FROM "User" u WHERE u.id = sqlc.arg('authorId')), '')))
RETURNING id, "content", "authorId", "createdAt", tags, "parentId", "rootId", "repostId", "isDraft", "visibility", "contentVisibility";

-- name: GetBlockedUserIDs :many
-- IDs des utilisateurs bloqués dans un sens ou l'autre avec le viewer, parmi
-- une liste candidate. Sert à filtrer les snapshots dénormalisés (auteur
-- d'une annotation citée) que le serveur ne peut pas filtrer par jointure.
SELECT (CASE WHEN b."readerId" = sqlc.arg('viewerId') THEN b."creatorId" ELSE b."readerId" END)::text AS user_id
FROM "BlockedUser" b
WHERE (b."readerId" = sqlc.arg('viewerId') AND b."creatorId" = ANY(sqlc.arg('ids')::uuid[]))
   OR (b."creatorId" = sqlc.arg('viewerId') AND b."readerId" = ANY(sqlc.arg('ids')::uuid[]));

-- name: ListUserDrafts :many
SELECT id, content, "imageUrl", visibility, "scheduledAt", "triggerWarning", tags, "updatedAt"
FROM "Post"
WHERE "authorId" = $1
  AND "isDraft" = true
  AND "deletedAt" IS NULL
  AND "isHiddenByModerator" = false
ORDER BY "updatedAt" DESC
LIMIT $2;

-- name: HidePostByAuthor :one
UPDATE "Post" r
SET "isHiddenByAuthor" = NOT r."isHiddenByAuthor"
FROM "Post" p
WHERE r.id = $1
  AND r."deletedAt" IS NULL
  AND r."parentId" IS NOT NULL
  AND r."parentId" = p.id
  AND p."authorId" = $2
RETURNING r."isHiddenByAuthor";

-- name: InsertLike :one
-- Le registre Interaction est la source de vérité du like (L45) ; la cible est
-- réelle (post ou commentaire), le compteur "Post"."likeCount" n'en est qu'un
-- cache entretenu dans la même transaction.
INSERT INTO "Interaction" (id, "userId", kind, "targetType", "targetId")
VALUES (gen_random_uuid()::text, sqlc.arg(userId), 'LIKE', 'POST', sqlc.arg(postId))
RETURNING id;

-- name: DeleteLike :exec
DELETE FROM "Interaction"
WHERE "userId" = sqlc.arg(userId) AND kind = 'LIKE' AND "targetType" = 'POST' AND "targetId" = sqlc.arg(postId);

-- name: IncrementLikeCount :exec
UPDATE "Post"
SET "likeCount" = "likeCount" + 1
WHERE id = $1;

-- name: DecrementLikeCount :exec
UPDATE "Post"
SET "likeCount" = GREATEST("likeCount" - 1, 0)
WHERE id = $1;

-- name: IncrementReplyCount :exec
UPDATE "Post"
SET "replyCount" = "replyCount" + 1
WHERE id = $1;

-- name: DecrementReplyCount :exec
UPDATE "Post"
SET "replyCount" = GREATEST("replyCount" - 1, 0)
WHERE id = $1;

-- name: InsertPureRepost :one
INSERT INTO "Post" (id, "content", "authorId", "updatedAt", "repostId", "replyRestriction", "visibility", "contentVisibility", "isDraft", "likeCount", "repostCount", "replyCount", "language")
VALUES (gen_random_uuid()::text, '', $1, now(), $2, 'everyone', 'public', 'PUBLIC', false, 0, 0, 0, COALESCE((SELECT t."language" FROM "Post" t WHERE t.id = $2), ''))
RETURNING id;

-- name: DeletePureReposts :exec
DELETE FROM "Post"
WHERE "authorId" = $1
  AND "repostId" = $2
  AND "deletedAt" IS NULL
  AND (content = '' OR content = ' ');

-- name: IncrementRepostCount :exec
UPDATE "Post"
SET "repostCount" = "repostCount" + 1
WHERE id = $1;

-- name: DecrementRepostCount :exec
UPDATE "Post"
SET "repostCount" = GREATEST("repostCount" - 1, 0)
WHERE id = $1;

-- name: GetExistingLike :one
SELECT 1 AS present
FROM "Interaction"
WHERE "userId" = sqlc.arg(userId) AND kind = 'LIKE' AND "targetType" = 'POST' AND "targetId" = sqlc.arg(postId);

-- name: CountPureReposts :one
SELECT COUNT(*)::int AS count
FROM "Post"
WHERE "authorId" = $1
  AND "repostId" = $2
  AND "deletedAt" IS NULL
  AND (content = '' OR content = ' ');

-- name: SoftDeletePost :one
UPDATE "Post"
SET "deletedAt" = now()
WHERE id = $1 AND "authorId" = $2 AND "deletedAt" IS NULL
RETURNING id;

-- name: PinPost :one
UPDATE "Post"
SET "isPinned" = true
WHERE id = $1 AND "authorId" = $2 AND "deletedAt" IS NULL
RETURNING "isPinned";

-- name: UnpinPost :one
UPDATE "Post"
SET "isPinned" = false
WHERE id = $1 AND "authorId" = $2
RETURNING "isPinned";

-- name: ClearPinnedPosts :exec
UPDATE "Post"
SET "isPinned" = false
WHERE "authorId" = $1
  AND "isPinned" = true
  AND "deletedAt" IS NULL;

-- name: ListLikesForPost :many
SELECT u.id::text     AS user_id,
       u.name         AS user_name,
       u.username     AS user_username,
       u."logoUrl"    AS user_logo,
       u."isCertified" AS user_certified,
       l."createdAt"  AS liked_at
FROM "Interaction" l
JOIN "User" u ON u.id = l."userId"
LEFT JOIN "UserSettings" privacy ON privacy."userId" = l."userId"
WHERE l."targetType" = 'POST'
  AND l."targetId" = sqlc.arg(postId)
  AND l.kind = 'LIKE'
  AND COALESCE(privacy."likeVisibility", 'PUBLIC') = 'PUBLIC'
ORDER BY l."createdAt" DESC, l.id DESC
LIMIT sqlc.arg(rowLimit) OFFSET sqlc.arg(rowOffset);

-- name: ListRepostsForPost :many
SELECT u.id::text     AS user_id,
       u.name         AS user_name,
       u.username     AS user_username,
       u."logoUrl"    AS user_logo,
       u."isCertified" AS user_certified,
       r."createdAt"  AS reposted_at
FROM "Interaction" r
JOIN "User" u ON u.id = r."userId"
WHERE r."targetType" = 'POST'
  AND r."targetId" = sqlc.arg(postId)
  AND r.kind = 'REPOST'
ORDER BY r."createdAt" DESC, r.id DESC
LIMIT sqlc.arg(rowLimit) OFFSET sqlc.arg(rowOffset);

-- name: ListQuotePostIDs :many
SELECT r.id
FROM "Post" r
WHERE r."repostId" = $1
  AND r."deletedAt" IS NULL
  AND r."isDraft" = false
  AND (r.content <> '' AND r.content <> ' ')
ORDER BY r."createdAt" DESC, r.id DESC
LIMIT $2 OFFSET $3;

-- name: GetExistingBlock :one
SELECT 1 AS present
FROM "BlockedUser"
WHERE "creatorId" = $1 AND "readerId" = $2;

-- name: InsertBlock :exec
INSERT INTO "BlockedUser" (id, "creatorId", "readerId")
VALUES (gen_random_uuid()::text, $1, $2);

-- name: DeleteBlock :exec
DELETE FROM "BlockedUser"
WHERE "creatorId" = $1 AND "readerId" = $2;

-- name: GetExistingMute :one
SELECT 1 AS present
FROM "MutedUser"
WHERE "muterId" = $1 AND "mutedId" = $2;

-- name: InsertMute :exec
INSERT INTO "MutedUser" (id, "muterId", "mutedId")
VALUES (gen_random_uuid()::text, $1, $2);

-- name: DeleteMute :exec
DELETE FROM "MutedUser"
WHERE "muterId" = $1 AND "mutedId" = $2;

-- name: CreateModerationReport :one
INSERT INTO "ModerationReport" (id, "reporterId", "targetId", "targetType", "reason", "details", "createdAt", "updatedAt")
VALUES (gen_random_uuid()::text, $1, $2, $3, $4, $5, now(), now())
RETURNING id;

-- name: ListSitemapPosts :many
-- Catalogue SEO slim des pensées (index de sitemaps) : id + auteur +
-- date de MAJ, SANS contenu. Règle éditoriale : originaux + réponses +
-- citations (repost avec commentaire ou article cité) ; reposts purs
-- exclus (repostId + contenu vide = doublon sans valeur SEO).
-- Visibilité : public, non brouillon, non supprimé, auteur ni shadowban
-- ni suspendu, programmé passé. Tri stable pour pagination par offset.
SELECT p.id,
       u.username AS author_username,
       p."updatedAt" AS "updatedAt"
FROM "Post" p
JOIN "User" u ON u.id = p."authorId"
WHERE p."isDraft" = false
  AND p."deletedAt" IS NULL
  AND p.visibility = 'public'
  AND p."contentVisibility" = 'PUBLIC'
  AND u."isShadowbanned" = false
  AND u."isSuspended" = false
  AND (p."scheduledAt" IS NULL OR p."scheduledAt" <= now())
  AND NOT (p."repostId" IS NOT NULL AND TRIM(p.content) = '')
  AND NOT EXISTS (
    SELECT 1
    FROM "Publisher" pv
    JOIN "User" owner ON owner."publisherId" = pv.id
    JOIN "UserSettings" us ON us."userId" = owner.id
    WHERE pv.id = u."publisherId" AND us."profileVisibility" <> 'PUBLIC'
  )
ORDER BY p."createdAt" DESC, p.id DESC
LIMIT $1 OFFSET $2;

-- name: CountSitemapPosts :one
-- Total de pensées indexables (dimensionne les shards du sitemap index).
SELECT COUNT(*)::bigint AS total
FROM "Post" p
JOIN "User" u ON u.id = p."authorId"
WHERE p."isDraft" = false
  AND p."deletedAt" IS NULL
  AND p.visibility = 'public'
  AND p."contentVisibility" = 'PUBLIC'
  AND u."isShadowbanned" = false
  AND u."isSuspended" = false
  AND (p."scheduledAt" IS NULL OR p."scheduledAt" <= now())
  AND NOT (p."repostId" IS NOT NULL AND TRIM(p.content) = '')
  AND NOT EXISTS (
    SELECT 1
    FROM "Publisher" pv
    JOIN "User" owner ON owner."publisherId" = pv.id
    JOIN "UserSettings" us ON us."userId" = owner.id
    WHERE pv.id = u."publisherId" AND us."profileVisibility" <> 'PUBLIC'
  );

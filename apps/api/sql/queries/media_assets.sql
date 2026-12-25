-- name: GetMediaAssetBySha256 :one
-- Dédoublonnage CAS **par propriétaire** : un même contenu peut appartenir à
-- plusieurs comptes (chacun sa ligne, un seul objet storage) ; chercher le hash
-- sans owner renvoyait l'asset d'un autre utilisateur (fuite d'id/URL/statut).
SELECT * FROM "MediaAsset"
WHERE "ownerId" = sqlc.arg(owner_id) AND "sha256" = sqlc.arg(sha256)
ORDER BY "createdAt" ASC, id ASC
LIMIT 1;

-- name: CreateMediaAsset :one
-- Nouvel asset orphelin (DRAFT_ORPHAN, purgé dans 3 jours si non attaché).
INSERT INTO "MediaAsset" (id, sha256, url, "storagePath", bucket, "mimeType", width, height,
                          "sizeBytes", blurhash, "isNsfw", "isSensitive", "safetyScores",
                          "ownerId", "targetType", status, "purgeDueAt", "updatedAt")
VALUES (gen_random_uuid()::text, $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14,
        'DRAFT_ORPHAN', now() + interval '3 days', now())
RETURNING *;

-- name: ReactivateMediaAsset :one
-- Réactive un asset purgé/supprimé (nouvelle fenêtre de 3 jours).
UPDATE "MediaAsset"
SET status = 'DRAFT_ORPHAN', "purgeDueAt" = now() + interval '3 days', "deletedAt" = NULL, "updatedAt" = now()
WHERE id = $1
RETURNING *;

-- name: AttachMediaAssetsByUrls :many
-- Marque ATTACHED les assets référencés par les tables métier (couvertures,
-- avatars, bannières, promos…). Ne touche jamais un asset PURGED (objet déjà
-- supprimé du storage) : celui-ci sera ré-uploadé via réactivation CAS.
UPDATE "MediaAsset"
SET status = 'ATTACHED', "attachedToId" = NULLIF($1, ''), "purgeDueAt" = NULL, "deletedAt" = NULL, "updatedAt" = now()
WHERE url = ANY($2::text[]) AND status IN ('DRAFT_ORPHAN', 'SOFT_DELETED')
RETURNING id;

-- name: SoftDeleteDetachedMediaAssets :many
-- Détache les assets ATTACHED qui ne sont plus référencés nulle part
-- (image remplacée ou ligne métier supprimée) : grâce de $2 avant purge.
UPDATE "MediaAsset"
SET status = 'SOFT_DELETED', "purgeDueAt" = $2, "updatedAt" = now()
WHERE status = 'ATTACHED' AND NOT (url = ANY($1::text[]))
RETURNING id, url, "storagePath", bucket;

-- name: ListPurgeableMediaAssets :many
-- Orphelins expirés (jamais attachés) + détachés au-delà de la grâce.
SELECT id, url, "storagePath", bucket, status FROM "MediaAsset"
WHERE status IN ('DRAFT_ORPHAN', 'SOFT_DELETED') AND "purgeDueAt" < now()
ORDER BY "purgeDueAt" ASC
LIMIT $1;

-- name: CountOtherLiveMediaAssetsByStoragePath :one
-- Références vivantes au même objet storage (dédoublonnage CAS : plusieurs
-- propriétaires partagent un seul objet) — l'objet ne doit être supprimé que
-- lorsque la dernière ligne vivante disparaît.
SELECT COUNT(*)::bigint AS "liveCount"
FROM "MediaAsset"
WHERE bucket = sqlc.arg(bucket)
  AND "storagePath" = sqlc.arg(storage_path)
  AND id <> sqlc.arg(id)
  AND status <> 'PURGED';

-- name: GetMediaAssetForOwner :one
-- Lecture bornée au propriétaire (suppression idempotente sans fuite d'existence).
SELECT * FROM "MediaAsset"
WHERE id = $1 AND "ownerId" = $2;

-- name: SoftDeleteMediaAssetForOwner :one
-- Suppression demandée par le propriétaire : sort immédiatement de la
-- bibliothèque/quota, purge storage éligible dès maintenant (worker ou
-- suppression immédiate quand un deleter est branché).
UPDATE "MediaAsset"
SET status = 'SOFT_DELETED', "purgeDueAt" = now(), "updatedAt" = now()
WHERE id = $1 AND "ownerId" = $2 AND status <> 'PURGED'
RETURNING id, bucket, "storagePath";

-- name: MarkMediaAssetPurged :exec
-- Purge définitive : l'objet storage a été supprimé (ou était déjà absent).
UPDATE "MediaAsset"
SET status = 'PURGED', "purgeDueAt" = NULL, "deletedAt" = now(), "updatedAt" = now()
WHERE id = $1;

-- name: OwnerMediaUsage :one
-- Volume et nombre d'assets non purgés d'un utilisateur (quota de stockage).
SELECT COALESCE(SUM("sizeBytes"), 0)::bigint AS "totalBytes", COUNT(*)::bigint AS "assetCount"
FROM "MediaAsset" WHERE "ownerId" = $1 AND status <> 'PURGED';

-- name: ListMediaAssetsByOwner :many
-- Bibliothèque personnelle : assets non purgés, du plus récent au plus ancien.
-- Le filtre `q` porte sur l'URL (pas de nom de fichier en base) et reste
-- volontairement simple : la médiathèque n'est pas un moteur de recherche.
SELECT id, url, "mimeType", width, height, "sizeBytes", blurhash, status, "targetType", "createdAt"
FROM "MediaAsset"
WHERE "ownerId" = $1
  AND status <> 'PURGED'
  AND "mimeType" LIKE 'image/%'
  AND (sqlc.arg(target_type)::text = '' OR "targetType"::text = sqlc.arg(target_type)::text)
  AND (sqlc.arg(q)::text = '' OR url ILIKE '%' || sqlc.arg(q)::text || '%' ESCAPE '\')
ORDER BY "createdAt" DESC, id DESC
LIMIT sqlc.arg(page_size) OFFSET sqlc.arg(page_offset);

-- name: CountRecentUploads :one
-- Nombre d'uploads d'un utilisateur depuis $2 (throttle anti-flood : borne
-- le coût Sharp + modération + storage, multi-instance safe).
SELECT COUNT(*)::bigint AS "recentCount"
FROM "MediaAsset" WHERE "ownerId" = $1 AND "createdAt" > $2;

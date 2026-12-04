-- +goose Up
SET lock_timeout = '2s';

-- Langue des articles et préférences multi-langues lecteur (Lot A).
-- `"Article"."language"` est un instantané BCP-47 normalisé (vide = automatique / inconnue),
-- backfilled depuis la langue déclarée de l'auteur (`"User"."languageCode"`).
ALTER TABLE "Article" ADD COLUMN IF NOT EXISTS "language" TEXT NOT NULL DEFAULT '';

UPDATE "Article" a
SET "language" = COALESCE(NULLIF(u."languageCode", ''), '')
FROM "User" u
WHERE u.id = a."authorId"
  AND a."language" = '';

-- Langues de lecture explicites choisies par le lecteur (BCP-47 normalisées).
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "readingLanguages" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- +goose Down
SET lock_timeout = '2s';

ALTER TABLE "User" DROP COLUMN IF EXISTS "readingLanguages";
ALTER TABLE "Article" DROP COLUMN IF EXISTS "language";

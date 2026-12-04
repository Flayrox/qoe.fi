-- +goose Up
SET lock_timeout = '2s';

-- Langue du contenu (L47). `User."languageCode"` est la langue déclarée par
-- l'auteur ; `Post."language"` en est un instantané pris à l'écriture, pour
-- que la décision d'éligibilité n'ait pas à joindre `User` et ne change pas
-- quand le profil change de langue. Un repost pur emprunte la langue du
-- contenu reposté : son texte n'est pas celui de l'auteur du repost.
ALTER TABLE "Post" ADD COLUMN IF NOT EXISTS "language" TEXT NOT NULL DEFAULT '';

-- Backfill : langue déclarée de l'auteur au moment de la migration.
UPDATE "Post" p
SET "language" = COALESCE(NULLIF(u."languageCode", ''), '')
FROM "User" u
WHERE u.id = p."authorId"
  AND p."language" = '';

-- Un repost pur porte le contenu d'un autre : sa langue est celle du contenu.
UPDATE "Post" p
SET "language" = t."language"
FROM "Post" t
WHERE t.id = p."repostId"
  AND p."language" IS DISTINCT FROM t."language";

-- +goose Down
SET lock_timeout = '2s';
ALTER TABLE "Post" DROP COLUMN IF EXISTS "language";
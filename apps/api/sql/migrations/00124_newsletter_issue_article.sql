-- +goose Up
SET lock_timeout = '2s';

-- =====================================================================
-- 📬 Newsletter rattachée à un article (chemin par défaut)
-- =====================================================================
-- Une newsletter peut annoncer un article précis : `articleId` optionnel.
-- NULL = message libre (réservé au forfait Pro) ou digest multi-articles.
-- Si l'article est supprimé, la newsletter garde son contenu : on met NULL.
ALTER TABLE "NewsletterIssue" ADD COLUMN IF NOT EXISTS "articleId" TEXT;
ALTER TABLE "NewsletterIssue" DROP CONSTRAINT IF EXISTS "NewsletterIssue_articleId_fkey";
ALTER TABLE "NewsletterIssue" ADD CONSTRAINT "NewsletterIssue_articleId_fkey"
    FOREIGN KEY ("articleId") REFERENCES "Article"("id") ON UPDATE CASCADE ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS "NewsletterIssue_articleId_idx" ON "NewsletterIssue"("articleId");

-- +goose Down
DROP INDEX IF EXISTS "NewsletterIssue_articleId_idx";
ALTER TABLE "NewsletterIssue" DROP CONSTRAINT IF EXISTS "NewsletterIssue_articleId_fkey";
ALTER TABLE "NewsletterIssue" DROP COLUMN IF EXISTS "articleId";

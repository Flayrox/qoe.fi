-- +goose Up
SET lock_timeout = '2s';

-- =====================================================================
-- 📰 Digest ouvert à tous les forfaits
-- =====================================================================
-- Une newsletter générée depuis plusieurs articles (digest) n'est pas un
-- message libre. Ce marqueur la distingue d'un message sans article saisi à
-- la main, seul cas qui reste réservé au forfait Pro.
ALTER TABLE "NewsletterIssue" ADD COLUMN IF NOT EXISTS "isDigest" BOOLEAN NOT NULL DEFAULT false;

-- +goose Down
ALTER TABLE "NewsletterIssue" DROP COLUMN IF EXISTS "isDigest";

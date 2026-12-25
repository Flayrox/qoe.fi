-- +goose Up
SET lock_timeout = '2s';

-- =====================================================================
-- 🗓️ Programmation d'envoi des newsletters (brouillons)
-- =====================================================================
-- Date d'envoi planifiée nullable : les brouillons existants restent non
-- programmés. La tâche asynq différée relit cette date avant d'envoyer ;
-- l'annulation ou un envoi immédiat la remet à NULL.

ALTER TABLE "NewsletterIssue" ADD COLUMN IF NOT EXISTS "scheduledAt" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "NewsletterIssue_status_scheduledAt_idx"
    ON "NewsletterIssue"(status, "scheduledAt");

-- +goose Down
SET lock_timeout = '2s';

DROP INDEX IF EXISTS "NewsletterIssue_status_scheduledAt_idx";
ALTER TABLE "NewsletterIssue" DROP COLUMN IF EXISTS "scheduledAt";

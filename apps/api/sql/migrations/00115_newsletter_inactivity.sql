-- +goose Up
SET lock_timeout = '2s';

-- Politique des abonnés inactifs (sans suivi d'ouverture) : on trace la
-- dernière activité connue côté Subscriber, le rappel envoyé et la mise en
-- pause automatique. La mise en pause coupe receiveArticles mais garde la
-- ligne visible et réactivable par l'admin.
ALTER TABLE "Subscriber"
    ADD COLUMN "lastActivityAt" TIMESTAMP(3),
    ADD COLUMN "inactivityReminderSentAt" TIMESTAMP(3),
    ADD COLUMN "isPaused" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "pausedAt" TIMESTAMP(3),
    ADD COLUMN "pauseReason" TEXT;

-- Dernière activité de connexion/usage du compte (lecture et autres signaux
-- sont déjà datés ailleurs) : sert au calcul d'inactivité newsletter.
ALTER TABLE "User"
    ADD COLUMN "lastSeenAt" TIMESTAMP(3);

CREATE INDEX "Subscriber_inactivity_scan_idx"
    ON "Subscriber"("receiveArticles", "isPaused", "inactivityReminderSentAt");

-- Registre des types d'e-mails : le rappel d'inactivité est un envoi de liste
-- (opt-in, sans suivi d'ouverture) géré par les newsletters.
INSERT INTO "MessageTypePolicy" ("key", "family", "owner", "baseRule", "priority", "tracking", "staffApproval", "description", "updatedAt") VALUES
    ('newsletter.inactivity_reminder', 'newsletter', 'newsletters', 'opt_in', 100, 'none', false,
     'Rappel envoyé aux abonnés sans activité avant mise en pause automatique.', now())
ON CONFLICT ("key") DO NOTHING;

-- +goose Down
DELETE FROM "MessageTypePolicy" WHERE "key" = 'newsletter.inactivity_reminder';
DROP INDEX IF EXISTS "Subscriber_inactivity_scan_idx";
ALTER TABLE "User" DROP COLUMN IF EXISTS "lastSeenAt";
ALTER TABLE "Subscriber"
    DROP COLUMN IF EXISTS "pauseReason",
    DROP COLUMN IF EXISTS "pausedAt",
    DROP COLUMN IF EXISTS "isPaused",
    DROP COLUMN IF EXISTS "inactivityReminderSentAt",
    DROP COLUMN IF EXISTS "lastActivityAt";

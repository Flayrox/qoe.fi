-- +goose Up
SET lock_timeout = '2s';

-- Interrupteur global des e-mails de notification : couper ce bouton coupe
-- tous les e-mails de notification, y compris les avis de modération (qui
-- restent visibles dans l'application), sans toucher aux e-mails légaux,
-- de sécurité ou transactionnels.
ALTER TABLE "NotificationPreference"
    ADD COLUMN IF NOT EXISTS "emailEnabled" BOOLEAN NOT NULL DEFAULT true;

-- +goose Down
SET lock_timeout = '2s';

ALTER TABLE "NotificationPreference" DROP COLUMN IF EXISTS "emailEnabled";

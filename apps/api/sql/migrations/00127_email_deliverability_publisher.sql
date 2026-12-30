-- +goose NO TRANSACTION
-- +goose Up
SET lock_timeout = '2s';

-- Rattache les événements de délivrabilité (livraison, rebond dur/mou,
-- plainte) à la publication émettrice quand elle est connue (expéditeur
-- fixe p-xxxx@send.qoe.fi, bounce SMTP synchrone, ou dernière livraison).
-- Pas de FK : un événement entrant ne doit jamais échouer si une publication
-- a été supprimée entre l'envoi et le webhook.
ALTER TABLE "EmailDeliverabilityEvent" ADD COLUMN IF NOT EXISTS "publisherId" TEXT;

CREATE INDEX CONCURRENTLY IF NOT EXISTS "EmailDeliverabilityEvent_publisher_occurred_idx"
    ON "EmailDeliverabilityEvent"("publisherId", "occurredAt" DESC)
    WHERE "publisherId" IS NOT NULL;

-- +goose Down
DROP INDEX CONCURRENTLY IF EXISTS "EmailDeliverabilityEvent_publisher_occurred_idx";
ALTER TABLE "EmailDeliverabilityEvent" DROP COLUMN IF EXISTS "publisherId";

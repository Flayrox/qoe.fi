-- +goose Up
SET lock_timeout = '2s';

-- Rebonds mous : nouvelle raison de suppression, posée seulement après
-- répétition (voir comms.RecordDeliverabilityEvent : 5 rebonds mous sur
-- 14 jours sans livraison entre-temps). La contrainte CHECK doit accepter
-- la valeur avant que la passerelle puisse l'insérer.
ALTER TABLE "EmailSuppression" DROP CONSTRAINT IF EXISTS "EmailSuppression_reason_check";
ALTER TABLE "EmailSuppression" ADD CONSTRAINT "EmailSuppression_reason_check" CHECK ("reason" IN (
    'unsubscribe', 'hard_bounce', 'soft_bounce', 'complaint', 'staff_exclusion',
    'import_exclusion', 'manual'
));

-- Journal des événements de délivrabilité (webhooks Resend / Stalwart) :
-- sert à compter les rebonds mous depuis la dernière livraison et garde la
-- trace des rebonds durs et plaintes reçus.
CREATE TABLE "EmailDeliverabilityEvent" (
    "id"              TEXT NOT NULL,
    "email"           TEXT NOT NULL,
    "eventType"       TEXT NOT NULL,
    "provider"        TEXT NOT NULL DEFAULT '',
    "providerEventId" TEXT NOT NULL DEFAULT '',
    "diagnostic"      TEXT NOT NULL DEFAULT '',
    "occurredAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmailDeliverabilityEvent_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "EmailDeliverabilityEvent_eventType_check" CHECK ("eventType" IN (
        'soft_bounce', 'delivered', 'hard_bounce', 'complaint'
    ))
);

CREATE INDEX "EmailDeliverabilityEvent_email_occurredAt_idx"
    ON "EmailDeliverabilityEvent"(LOWER(email), "occurredAt" DESC);

-- Déduplication des webhooks rejoués (Svix réessaie un événement en cas de
-- délai) : un même identifiant fournisseur n'est journalisé qu'une fois.
CREATE UNIQUE INDEX "EmailDeliverabilityEvent_provider_event_key"
    ON "EmailDeliverabilityEvent"("provider", "providerEventId")
    WHERE "providerEventId" <> '';

-- +goose Down
SET lock_timeout = '2s';

DROP TABLE IF EXISTS "EmailDeliverabilityEvent";

ALTER TABLE "EmailSuppression" DROP CONSTRAINT IF EXISTS "EmailSuppression_reason_check";
ALTER TABLE "EmailSuppression" ADD CONSTRAINT "EmailSuppression_reason_check" CHECK ("reason" IN (
    'unsubscribe', 'hard_bounce', 'complaint', 'staff_exclusion',
    'import_exclusion', 'manual'
));

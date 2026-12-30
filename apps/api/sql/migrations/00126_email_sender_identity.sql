-- +goose Up
SET lock_timeout = '2s';

-- =====================================================================
-- ✉️ Identité d'envoi propre à chaque publication (pseudo fixe)
-- =====================================================================
-- L'adresse d'envoi d'une publication est `<localPart>@send.qoe.fi`.
-- Le pseudo (localPart) est choisi une fois, unique, et jamais réattribué :
-- il survit à la suppression de la publication (statut `retired`, publisherId
-- remis à NULL) et reste donc réservé à vie. Le nom affiché reste
-- `Publisher.name`, librement modifiable sans changer l'adresse.
CREATE TABLE IF NOT EXISTS "EmailSenderIdentity" (
    "id" TEXT NOT NULL,
    "publisherId" TEXT,
    "localPart" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "retiredAt" TIMESTAMP(3),
    "retiredReason" TEXT,

    CONSTRAINT "EmailSenderIdentity_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "EmailSenderIdentity_localPart_key" UNIQUE ("localPart"),
    CONSTRAINT "EmailSenderIdentity_publisherId_key" UNIQUE ("publisherId"),
    CONSTRAINT "EmailSenderIdentity_publisherId_fkey" FOREIGN KEY ("publisherId")
        REFERENCES "Publisher"("id") ON UPDATE CASCADE ON DELETE SET NULL,
    CONSTRAINT "EmailSenderIdentity_status_check"
        CHECK ("status" IN ('active', 'retired')),
    CONSTRAINT "EmailSenderIdentity_localPart_check"
        CHECK (
            "localPart" = lower("localPart")
            AND char_length("localPart") BETWEEN 1 AND 64
            AND "localPart" ~ '^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$'
            AND position('..' in "localPart") = 0
        )
);

CREATE INDEX IF NOT EXISTS "EmailSenderIdentity_publisherId_idx"
    ON "EmailSenderIdentity"("publisherId");
CREATE INDEX IF NOT EXISTS "EmailSenderIdentity_status_idx"
    ON "EmailSenderIdentity"("status");

-- Suppression d'une publication : le pseudo est retiré (tombstone) mais
-- jamais effacé ni remis en vente.
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION retire_email_sender_identity_on_publisher_delete()
RETURNS TRIGGER AS $$
BEGIN
    UPDATE "EmailSenderIdentity"
    SET status = 'retired',
        "retiredAt" = now(),
        "retiredReason" = COALESCE("retiredReason", 'publisher_deleted'),
        "publisherId" = NULL
    WHERE "publisherId" = OLD.id;
    RETURN OLD;
END;
$$ LANGUAGE plpgsql;
-- +goose StatementEnd

DROP TRIGGER IF EXISTS trg_retire_email_sender_identity ON "Publisher";
CREATE TRIGGER trg_retire_email_sender_identity
BEFORE DELETE ON "Publisher"
FOR EACH ROW
EXECUTE FUNCTION retire_email_sender_identity_on_publisher_delete();

-- +goose Down
DROP TRIGGER IF EXISTS trg_retire_email_sender_identity ON "Publisher";
DROP FUNCTION IF EXISTS retire_email_sender_identity_on_publisher_delete();
DROP TABLE IF EXISTS "EmailSenderIdentity";

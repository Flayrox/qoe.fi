-- =====================================================================
-- ⚖️ Migration 00112 : suivi des contestations de paiement Stripe
-- =====================================================================
-- Un litige (chargeback) est un événement financier qui doit survivre au
-- webhook : on garde l'identifiant Stripe, le montant, le motif, le statut,
-- les dates, le compte concerné et la résolution humaine (qui a marqué
-- réglé, quand, note). La preuve à fournir à Stripe est reconstruite à la
-- lecture depuis les données du compte — rien n'est envoyé automatiquement.
-- =====================================================================

-- +goose Up
-- +goose StatementBegin
CREATE TABLE IF NOT EXISTS "StripeDispute" (
    "id"              TEXT NOT NULL,
    "chargeId"        TEXT NOT NULL DEFAULT '',
    "customerId"      TEXT NOT NULL DEFAULT '',
    "userId"          UUID,
    "email"           TEXT NOT NULL DEFAULT '',
    "amountCents"     INTEGER NOT NULL DEFAULT 0,
    "currency"        TEXT NOT NULL DEFAULT 'eur',
    "reason"          TEXT NOT NULL DEFAULT '',
    "status"          TEXT NOT NULL DEFAULT 'open',
    "openedAt"        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "evidenceDueBy"   TIMESTAMP(3),
    "resolvedAt"      TIMESTAMP(3),
    "resolvedBy"      UUID,
    "resolutionNote"  TEXT NOT NULL DEFAULT '',
    "createdAt"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StripeDispute_pkey" PRIMARY KEY ("id")
);
-- +goose StatementEnd

CREATE INDEX IF NOT EXISTS "StripeDispute_userId_idx" ON "StripeDispute" ("userId");
CREATE INDEX IF NOT EXISTS "StripeDispute_open_idx" ON "StripeDispute" ("resolvedAt", "openedAt" DESC);

-- +goose Down
DROP TABLE IF EXISTS "StripeDispute";

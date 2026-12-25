-- =====================================================================
-- 💳 Migration 00116 : paiements et remboursements Stripe (comptabilité)
-- =====================================================================
-- Chaque facture payée est un enregistrement `StripePayment` (montant brut,
-- commission, part nette créateur, montants remboursés/litigés et total
-- déjà reversé). `StripeRefund` journalise chaque remboursement (admin ou
-- webhook Stripe) par son identifiant Stripe pour rester idempotent.
-- Les effets (LTV abonné, solde et mouvements du portefeuille créateur)
-- sont appliqués dans la même transaction que la mise à jour du paiement.
-- =====================================================================

-- +goose Up
-- +goose StatementBegin
CREATE TABLE IF NOT EXISTS "StripePayment" (
    "id"               TEXT NOT NULL,
    "invoiceId"        TEXT NOT NULL DEFAULT '',
    "chargeId"         TEXT NOT NULL DEFAULT '',
    "paymentIntentId"  TEXT NOT NULL DEFAULT '',
    "subscriptionId"   TEXT NOT NULL DEFAULT '',
    "customerId"       TEXT NOT NULL DEFAULT '',
    "email"            TEXT NOT NULL DEFAULT '',
    "publisherId"      TEXT REFERENCES "Publisher"("id") ON DELETE SET NULL,
    "ownerId"          UUID REFERENCES "User"("id") ON DELETE SET NULL,
    "readerUserId"     UUID REFERENCES "User"("id") ON DELETE SET NULL,
    "tierId"           TEXT NOT NULL DEFAULT '',
    "amountCents"      INTEGER NOT NULL DEFAULT 0,
    "currency"         TEXT NOT NULL DEFAULT 'eur',
    "feePercent"       INTEGER NOT NULL DEFAULT 10,
    "feeCents"         INTEGER NOT NULL DEFAULT 0,
    "netCents"         INTEGER NOT NULL DEFAULT 0,
    "refundedCents"    INTEGER NOT NULL DEFAULT 0,
    "disputedCents"    INTEGER NOT NULL DEFAULT 0,
    "reversedCents"    INTEGER NOT NULL DEFAULT 0,
    "status"           TEXT NOT NULL DEFAULT 'paid',
    "paidAt"           TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt"        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StripePayment_pkey" PRIMARY KEY ("id")
);
-- +goose StatementEnd

CREATE INDEX IF NOT EXISTS "StripePayment_chargeId_idx" ON "StripePayment" ("chargeId");
CREATE INDEX IF NOT EXISTS "StripePayment_paymentIntentId_idx" ON "StripePayment" ("paymentIntentId");
CREATE INDEX IF NOT EXISTS "StripePayment_subscriptionId_idx" ON "StripePayment" ("subscriptionId");
CREATE INDEX IF NOT EXISTS "StripePayment_ownerId_idx" ON "StripePayment" ("ownerId");

-- +goose StatementBegin
CREATE TABLE IF NOT EXISTS "StripeRefund" (
    "id"         TEXT NOT NULL,
    "paymentId"  TEXT NOT NULL REFERENCES "StripePayment"("id") ON DELETE CASCADE,
    "amountCents" INTEGER NOT NULL DEFAULT 0,
    "feeCents"   INTEGER NOT NULL DEFAULT 0,
    "netCents"   INTEGER NOT NULL DEFAULT 0,
    "reason"     TEXT NOT NULL DEFAULT '',
    "source"     TEXT NOT NULL DEFAULT 'admin',
    "createdBy"  UUID REFERENCES "User"("id") ON DELETE SET NULL,
    "createdAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StripeRefund_pkey" PRIMARY KEY ("id")
);
-- +goose StatementEnd

CREATE INDEX IF NOT EXISTS "StripeRefund_paymentId_idx" ON "StripeRefund" ("paymentId");

-- +goose Down
DROP TABLE IF EXISTS "StripeRefund";
DROP TABLE IF EXISTS "StripePayment";

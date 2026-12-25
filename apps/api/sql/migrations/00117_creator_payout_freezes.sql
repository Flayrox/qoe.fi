-- =====================================================================
-- 🔒 Migration 00117 : gel des versements créateur sur litige Stripe
-- =====================================================================
-- Un litige ouvert sur un paiement relié à un compte Connect met les
-- versements du créateur en pause (`status = 'frozen'`). Si Stripe refuse
-- faute de permission, le gel local est enregistré en échec (`failed`) avec
-- l'erreur, sans forcer. Le gel est levé (`released`) quand le litige est
-- gagné et qu'aucun autre litige n'est en cours pour ce créateur.
-- =====================================================================

-- +goose Up
-- +goose StatementBegin
CREATE TABLE IF NOT EXISTS "CreatorPayoutFreeze" (
    "id"               TEXT NOT NULL,
    "publisherId"      TEXT NOT NULL REFERENCES "Publisher"("id") ON DELETE CASCADE,
    "stripeAccountId"  TEXT NOT NULL DEFAULT '',
    "disputeId"        TEXT NOT NULL,
    "status"           TEXT NOT NULL DEFAULT 'frozen',
    "reason"           TEXT NOT NULL DEFAULT '',
    "previousSchedule" TEXT NOT NULL DEFAULT 'daily',
    "error"            TEXT NOT NULL DEFAULT '',
    "frozenAt"         TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "releasedAt"       TIMESTAMP(3),
    "createdAt"        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CreatorPayoutFreeze_pkey" PRIMARY KEY ("id")
);
-- +goose StatementEnd

CREATE UNIQUE INDEX IF NOT EXISTS "CreatorPayoutFreeze_disputeId_key"
    ON "CreatorPayoutFreeze" ("disputeId");
CREATE INDEX IF NOT EXISTS "CreatorPayoutFreeze_publisherId_idx"
    ON "CreatorPayoutFreeze" ("publisherId");
CREATE INDEX IF NOT EXISTS "CreatorPayoutFreeze_status_idx"
    ON "CreatorPayoutFreeze" (status);

-- +goose Down
DROP TABLE IF EXISTS "CreatorPayoutFreeze";

-- =====================================================================
-- 🗓️ Migration 00118 : agenda éditorial du studio
-- =====================================================================
-- Deux tables :
--   * "AgendaPreference" : fuseau horaire, jour de début de semaine et vue
--     par défaut, enregistrés côté serveur par utilisateur et publication.
--   * "AgendaEntry" : idées et échéances posées dans le calendrier, par
--     publication (partagées par les membres du média).
-- La programmation des articles et des pensées réutilise les colonnes
-- existantes ("Article"."scheduledAt"/status, "Post"."scheduledAt"/"isDraft").
-- =====================================================================

-- +goose Up
-- +goose StatementBegin
CREATE TABLE IF NOT EXISTS "AgendaPreference" (
    "id"          TEXT NOT NULL DEFAULT gen_random_uuid()::text,
    "userId"      UUID NOT NULL,
    "publisherId" TEXT NOT NULL,
    "timezone"    TEXT NOT NULL DEFAULT 'Europe/Paris',
    "weekStart"   INTEGER NOT NULL DEFAULT 1,
    "defaultView" TEXT NOT NULL DEFAULT 'month',
    "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgendaPreference_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AgendaPreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AgendaPreference_publisherId_fkey" FOREIGN KEY ("publisherId") REFERENCES "Publisher"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AgendaPreference_userId_publisherId_key" UNIQUE ("userId", "publisherId"),
    CONSTRAINT "AgendaPreference_weekStart_check" CHECK ("weekStart" IN (0, 1, 6)),
    CONSTRAINT "AgendaPreference_defaultView_check" CHECK ("defaultView" IN ('month', 'week'))
);
-- +goose StatementEnd

-- +goose StatementBegin
CREATE TABLE IF NOT EXISTS "AgendaEntry" (
    "id"          TEXT NOT NULL DEFAULT gen_random_uuid()::text,
    "userId"      UUID NOT NULL,
    "publisherId" TEXT NOT NULL,
    "kind"        TEXT NOT NULL,
    "title"       TEXT NOT NULL,
    "notes"       TEXT,
    "dueAt"       TIMESTAMP(3),
    "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgendaEntry_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AgendaEntry_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AgendaEntry_publisherId_fkey" FOREIGN KEY ("publisherId") REFERENCES "Publisher"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AgendaEntry_kind_check" CHECK ("kind" IN ('idea', 'deadline'))
);
-- +goose StatementEnd

CREATE INDEX IF NOT EXISTS "AgendaPreference_userId_idx" ON "AgendaPreference" ("userId");
CREATE INDEX IF NOT EXISTS "AgendaEntry_publisherId_dueAt_idx" ON "AgendaEntry" ("publisherId", "dueAt");

-- +goose Down
-- +goose StatementBegin
DROP TABLE IF EXISTS "AgendaEntry";
DROP TABLE IF EXISTS "AgendaPreference";
-- +goose StatementEnd

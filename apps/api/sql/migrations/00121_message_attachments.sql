-- +goose Up
SET lock_timeout = '2s';

-- =====================================================================
-- 📎 Pièces jointes des messages directs (URL d'image uploadée)
-- =====================================================================
-- Colonne nullable : les messages texte existants restent inchangés. La
-- validation d'URL et le choix du dossier d'upload vivent côté application.

ALTER TABLE "Message" ADD COLUMN IF NOT EXISTS "attachmentUrl" TEXT;

-- +goose Down
SET lock_timeout = '2s';

ALTER TABLE "Message" DROP COLUMN IF EXISTS "attachmentUrl";

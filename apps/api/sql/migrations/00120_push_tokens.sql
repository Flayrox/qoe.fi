-- +goose Up
SET lock_timeout = '2s';

-- =====================================================================
-- 🔔 Jetons de notification push (Expo)
-- =====================================================================
-- Un jeton par appareil. Le jeton est unique : si un autre compte se
-- connecte sur le même appareil, l'upsert le rattache au compte courant
-- (le téléphone n'envoie plus les notifications de l'ancien compte).
-- La préférence fine (pushLikes, pushReplies, ...) reste dans
-- "NotificationPreference" ; cette table ne stocke que l'adresse d'envoi.

CREATE TABLE IF NOT EXISTS "PushToken" (
    "id"         TEXT NOT NULL DEFAULT gen_random_uuid()::text,
    "userId"     UUID NOT NULL,
    "token"      TEXT NOT NULL,
    "platform"   TEXT NOT NULL,
    "createdAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PushToken_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PushToken_userId_fkey" FOREIGN KEY ("userId")
        REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PushToken_token_key" UNIQUE ("token"),
    CONSTRAINT "PushToken_platform_check" CHECK ("platform" IN ('ios', 'android', 'web')),
    CONSTRAINT "PushToken_token_length_check" CHECK (char_length("token") BETWEEN 8 AND 512)
);

CREATE INDEX IF NOT EXISTS "PushToken_userId_idx" ON "PushToken"("userId");

-- +goose Down
SET lock_timeout = '2s';

DROP TABLE IF EXISTS "PushToken";

-- +goose Up
SET lock_timeout = '2s';

-- =====================================================================
-- 📬 Suivi des clics e-mail (sans pixel d'ouverture)
-- =====================================================================
-- Deux tables :
--   - EmailTrackedLink : un lien suivi par (message, destinataire, URL).
--     Le jeton est opaque (aucune adresse ni URL de destination lisible dans
--     l'URL), la destination reste stockée côté serveur : le redirecteur ne
--     lit jamais d'URL fournie par le client (pas d'open redirect).
--   - EmailClick : une ligne par couple (lien suivi, e-mail) avec le nombre
--     de clics et la dernière date. Le comptage est donc exact par lien ET
--     par e-mail, sans journaliser l'IP ni l'agent utilisateur.
-- Aucune donnée n'est insérée pour les e-mails sensibles : seuls les liens
-- du corps des newsletters et des parutions d'articles sont réécrits ; les
-- liens de désinscription, confirmation et maintien restent directs.

CREATE TABLE "EmailTrackedLink" (
    "id"             TEXT NOT NULL,
    "token"          TEXT NOT NULL,
    "messageType"    TEXT NOT NULL,
    "messageId"      TEXT NOT NULL,
    "publisherId"    TEXT NOT NULL,
    "email"          TEXT NOT NULL,
    "urlHash"        TEXT NOT NULL,
    "destinationUrl" TEXT NOT NULL,
    "createdAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmailTrackedLink_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "EmailTrackedLink_messageType_check" CHECK ("messageType" IN (
        'newsletter_issue', 'article_release'
    ))
);

CREATE UNIQUE INDEX "EmailTrackedLink_token_key"
    ON "EmailTrackedLink"("token");

CREATE UNIQUE INDEX "EmailTrackedLink_message_email_url_key"
    ON "EmailTrackedLink"("messageType", "messageId", "email", "urlHash");

CREATE INDEX "EmailTrackedLink_publisher_idx"
    ON "EmailTrackedLink"("publisherId", "createdAt" DESC);

CREATE TABLE "EmailClick" (
    "id"              TEXT NOT NULL,
    "linkId"          TEXT NOT NULL,
    "email"           TEXT NOT NULL,
    "messageType"     TEXT NOT NULL,
    "messageId"       TEXT NOT NULL,
    "publisherId"     TEXT NOT NULL,
    "destinationUrl"  TEXT NOT NULL,
    "clicks"          INTEGER NOT NULL DEFAULT 1,
    "firstClickedAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastClickedAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmailClick_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "EmailClick_linkId_fkey" FOREIGN KEY ("linkId")
        REFERENCES "EmailTrackedLink"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "EmailClick_linkId_key" ON "EmailClick"("linkId");
CREATE INDEX "EmailClick_publisher_message_idx"
    ON "EmailClick"("publisherId", "messageType", "messageId");
CREATE INDEX "EmailClick_lastClickedAt_idx"
    ON "EmailClick"("lastClickedAt" DESC);

-- +goose Down
SET lock_timeout = '2s';

DROP TABLE IF EXISTS "EmailClick";
DROP TABLE IF EXISTS "EmailTrackedLink";

-- +goose Up
SET lock_timeout = '2s';

-- =====================================================================
-- 🛡️ Garde-fous e-mail : preuve de consentement, revue première newsletter,
--    plafonds par publication, réglages en base, journal de modération.
-- =====================================================================

-- Preuve de consentement (RGPD) : en plus de confirmedAt, on garde la date
-- d'acceptation, la source, l'IP hachée, l'agent utilisateur et la version
-- du texte accepté. Les colonnes sont nullables : les abonnés existants ne
-- sont pas réécrits.
ALTER TABLE "Subscriber" ADD COLUMN IF NOT EXISTS "consentSource" TEXT;
ALTER TABLE "Subscriber" ADD COLUMN IF NOT EXISTS "consentIpHash" TEXT;
ALTER TABLE "Subscriber" ADD COLUMN IF NOT EXISTS "consentUserAgent" TEXT;
ALTER TABLE "Subscriber" ADD COLUMN IF NOT EXISTS "consentTextVersion" TEXT;
ALTER TABLE "Subscriber" ADD COLUMN IF NOT EXISTS "consentAt" TIMESTAMP(3);

-- Revue humaine de la première newsletter d'une publication.
-- Les issues existantes restent 'approved' (pas de blocage rétroactif) ;
-- les nouvelles sont créées 'pending' quand la publication n'est pas de
-- confiance (/ ou 'not_required' si le réglage est coupé).
ALTER TABLE "NewsletterIssue" ADD COLUMN IF NOT EXISTS "reviewStatus" TEXT NOT NULL DEFAULT 'approved';
ALTER TABLE "NewsletterIssue" ADD COLUMN IF NOT EXISTS "reviewNote" TEXT;
ALTER TABLE "NewsletterIssue" ADD COLUMN IF NOT EXISTS "reviewedBy" TEXT;
ALTER TABLE "NewsletterIssue" ADD COLUMN IF NOT EXISTS "reviewedAt" TIMESTAMP(3);
ALTER TABLE "NewsletterIssue" DROP CONSTRAINT IF EXISTS "NewsletterIssue_reviewStatus_check";
ALTER TABLE "NewsletterIssue" ADD CONSTRAINT "NewsletterIssue_reviewStatus_check"
    CHECK ("reviewStatus" IN ('not_required', 'pending', 'approved', 'rejected'));

-- Compteur de tentatives d'envoi (reprise des pannes transitoires).
ALTER TABLE "NewsletterDelivery" ADD COLUMN IF NOT EXISTS "attempts" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "ArticleReleaseDelivery" ADD COLUMN IF NOT EXISTS "attempts" INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS "NewsletterDelivery_issueId_status_idx"
    ON "NewsletterDelivery"("issueId", "status");

-- Plafonds, coupe-feu et revue par publication. Absence de ligne = défauts
-- prudents (revue obligatoire, plafond de base). Les colonnes *Override
-- priment sur le barème automatique.
CREATE TABLE IF NOT EXISTS "PublisherEmailPolicy" (
    "publisherId"           TEXT NOT NULL,
    "bulkEnabled"           BOOLEAN NOT NULL DEFAULT true,
    "suspendedAt"           TIMESTAMP(3),
    "suspendedReason"       TEXT,
    "requiresReview"        BOOLEAN NOT NULL DEFAULT true,
    "trustedAt"             TIMESTAMP(3),
    "dailyCapOverride"      INTEGER,
    "campaignCapOverride"   INTEGER,
    "warmupStartedAt"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"             TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PublisherEmailPolicy_pkey" PRIMARY KEY ("publisherId"),
    CONSTRAINT "PublisherEmailPolicy_publisherId_fkey" FOREIGN KEY ("publisherId")
        REFERENCES "Publisher"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PublisherEmailPolicy_caps_check" CHECK (
        ("dailyCapOverride" IS NULL OR "dailyCapOverride" > 0)
        AND ("campaignCapOverride" IS NULL OR "campaignCapOverride" > 0)
    )
);

-- Réglages e-mail éditables par l'admin (aucun seuil en dur) :
--   caps                        barème évolutif (âge, envois réussis, plafonds)
--   requireFirstNewsletterApproval  revue humaine de la première newsletter
--   forbiddenNames              noms interdits (usurpation de médias/marques)
--   retention                   {emailTracesMonths, notificationDays}
--   webhookStaleHours           alerte si plus d'événement mail-events depuis N h
CREATE TABLE IF NOT EXISTS "EmailPolicySetting" (
    "key"        TEXT NOT NULL,
    "value"      JSONB NOT NULL,
    "updatedAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EmailPolicySetting_pkey" PRIMARY KEY ("key")
);

INSERT INTO "EmailPolicySetting" ("key", "value") VALUES
('caps', '{"tiers":[{"maxAgeDays":7,"minDelivered":0,"minAgeDays":0,"dailyCap":100,"campaignCap":200},{"maxAgeDays":30,"minDelivered":100,"minAgeDays":3,"dailyCap":500,"campaignCap":1000},{"maxAgeDays":90,"minDelivered":500,"minAgeDays":14,"dailyCap":2000,"campaignCap":5000},{"maxAgeDays":365,"minDelivered":2000,"minAgeDays":45,"dailyCap":10000,"campaignCap":20000},{"maxAgeDays":100000,"minDelivered":10000,"minAgeDays":90,"dailyCap":50000,"campaignCap":100000}]}'::jsonb),
('requireFirstNewsletterApproval', 'true'::jsonb),
('forbiddenNames', '["qoefi","qoe","admin","support","le monde","lemonde","le figaro","lefigaro","mediapart","france info","franceinfo","bfm tv","bfmtv","le parisien","leparisien","liberation","20 minutes","20minutes","l equipe","lequipe","le point","lepoint","l express","lexpress","les echos","lesechos","la croix","lacroix","tf1","france 2","france 3","france 5","arte","canal plus","canalplus","google","gmail","facebook","instagram","twitter","tiktok","youtube","amazon","apple","microsoft","banque","impots","ameli","cpam"]'::jsonb),
('retention', '{"emailTracesMonths":24,"notificationDays":90}'::jsonb),
('webhookStaleHours', '24'::jsonb)
ON CONFLICT ("key") DO NOTHING;

-- Journal des décisions de modération e-mail (coupe-feu, revue, exclusion,
-- plafond, réglage). Append-only côté service.
CREATE TABLE IF NOT EXISTS "EmailModerationLog" (
    "id"          TEXT NOT NULL,
    "publisherId" TEXT,
    "actorId"     TEXT,
    "action"      TEXT NOT NULL,
    "detail"      JSONB NOT NULL DEFAULT '{}'::jsonb,
    "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EmailModerationLog_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "EmailModerationLog_publisher_created_idx"
    ON "EmailModerationLog"("publisherId", "createdAt" DESC);
CREATE INDEX IF NOT EXISTS "EmailModerationLog_created_idx"
    ON "EmailModerationLog"("createdAt" DESC);

-- +goose Down
SET lock_timeout = '2s';

DROP TABLE IF EXISTS "EmailModerationLog";
DROP TABLE IF EXISTS "EmailPolicySetting";
DROP TABLE IF EXISTS "PublisherEmailPolicy";

DROP INDEX IF EXISTS "NewsletterDelivery_issueId_status_idx";
ALTER TABLE "ArticleReleaseDelivery" DROP COLUMN IF EXISTS "attempts";
ALTER TABLE "NewsletterDelivery" DROP COLUMN IF EXISTS "attempts";

ALTER TABLE "NewsletterIssue" DROP CONSTRAINT IF EXISTS "NewsletterIssue_reviewStatus_check";
ALTER TABLE "NewsletterIssue" DROP COLUMN IF EXISTS "reviewedAt";
ALTER TABLE "NewsletterIssue" DROP COLUMN IF EXISTS "reviewedBy";
ALTER TABLE "NewsletterIssue" DROP COLUMN IF EXISTS "reviewNote";
ALTER TABLE "NewsletterIssue" DROP COLUMN IF EXISTS "reviewStatus";

ALTER TABLE "Subscriber" DROP COLUMN IF EXISTS "consentAt";
ALTER TABLE "Subscriber" DROP COLUMN IF EXISTS "consentTextVersion";
ALTER TABLE "Subscriber" DROP COLUMN IF EXISTS "consentUserAgent";
ALTER TABLE "Subscriber" DROP COLUMN IF EXISTS "consentIpHash";
ALTER TABLE "Subscriber" DROP COLUMN IF EXISTS "consentSource";

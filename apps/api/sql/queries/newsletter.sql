-- =====================================================================
-- 📬 Newsletters créateurs (NewsletterIssue / NewsletterDelivery).
-- =====================================================================

-- name: CreateNewsletterIssue :one
INSERT INTO "NewsletterIssue" (id, "publisherId", subject, "previewText", html, "articleId", "isDigest", "updatedAt")
VALUES (gen_random_uuid()::text, $1, $2, $3, $4, $5, $6, now())
RETURNING *;

-- name: ListNewsletterIssuesByPublisher :many
-- Liste bornée : chaque ligne porte le HTML complet (jusqu'à 512 Ko), une
-- liste non bornée produisait une réponse de plusieurs dizaines de Mo.
-- Tie-break id : deux brouillons créés dans la même milliseconde gardaient un
-- ordre instable d'un appel à l'autre.
SELECT *
FROM "NewsletterIssue"
WHERE "publisherId" = $1
ORDER BY "createdAt" DESC, id DESC, id DESC
LIMIT $2;

-- name: GetNewsletterIssue :one
SELECT *
FROM "NewsletterIssue"
WHERE id = $1;

-- name: GetNewsletterIssueWithPublisher :one
SELECT i.*, p.name AS publisher_name, p.subdomain AS publisher_subdomain,
       p."customDomain" AS publisher_custom_domain, p."logoUrl" AS publisher_logo_url,
       COALESCE(p."emailSettings", '{}'::jsonb) AS publisher_email_settings,
       COALESCE(si."localPart", '')::text AS sender_local_part
FROM "NewsletterIssue" i
JOIN "Publisher" p ON p.id = i."publisherId"
LEFT JOIN "EmailSenderIdentity" si ON si."publisherId" = i."publisherId" AND si.status = 'active'
WHERE i.id = $1;

-- name: UpdateNewsletterIssueDraft :one
UPDATE "NewsletterIssue"
SET subject       = $2,
    "previewText" = $3,
    html          = $4,
    "articleId"   = $5,
    "updatedAt"   = now()
WHERE id = $1
  AND (status = 'DRAFT' OR status = 'FAILED')
RETURNING *;

-- name: DeleteNewsletterIssueDraft :execrows
-- execrows : une suppression qui ne touche aucune ligne (issue passée en
-- SENDING entre le contrôle de statut et le DELETE) ne doit pas être
-- rapportée comme un succès au client.
DELETE FROM "NewsletterIssue"
WHERE id = $1
  AND (status = 'DRAFT' OR status = 'FAILED');

-- name: SetNewsletterIssueSending :one
UPDATE "NewsletterIssue"
SET status        = 'SENDING',
    "scheduledAt" = NULL,
    "updatedAt"   = now()
WHERE id = $1
  AND (status = 'DRAFT' OR status = 'FAILED')
RETURNING id;

-- name: ScheduleNewsletterIssue :one
-- Planifie l'envoi d'un brouillon (ou d'un envoi en échec) : la date est
-- relue par la tâche différée et effacée au passage en SENDING.
UPDATE "NewsletterIssue"
SET "scheduledAt" = $2,
    "updatedAt"   = now()
WHERE id = $1
  AND (status = 'DRAFT' OR status = 'FAILED')
RETURNING *;

-- name: CancelNewsletterIssueSchedule :one
UPDATE "NewsletterIssue"
SET "scheduledAt" = NULL,
    "updatedAt"   = now()
WHERE id = $1
  AND (status = 'DRAFT' OR status = 'FAILED')
RETURNING *;

-- name: ResetFailedNewsletterDeliveries :exec
UPDATE "NewsletterDelivery"
SET status     = 'QUEUED',
    error      = NULL,
    "updatedAt" = now()
WHERE "issueId" = $1
  AND status = 'FAILED';

-- name: FinishNewsletterIssue :one
UPDATE "NewsletterIssue"
SET status           = $2,
    "sentCount"      = $3,
    "failedCount"    = $4,
    "totalRecipients" = $5,
    "sentAt"         = COALESCE("sentAt", now()),
    "updatedAt"      = now()
WHERE id = $1
RETURNING id;

-- name: InsertNewsletterDeliveries :exec
INSERT INTO "NewsletterDelivery" (id, "issueId", email, "subscriberId", "updatedAt")
SELECT gen_random_uuid()::text, $1, s.email, s.id, now()
FROM "Subscriber" s
WHERE s."publisherId" = $2
  AND s."isActive" = true
  AND s."receiveArticles" = true
  AND s."confirmedAt" IS NOT NULL  -- double opt-in : jamais de bulk vers un email non confirmé
  -- Opposition durable (fiche 04 §3.5) : une adresse en suppression globale
  -- ou pour cette publication n'est jamais matérialisée, même si sa ligne
  -- Subscriber est restée active (course entre désinscription et envoi).
  AND NOT EXISTS (
      SELECT 1 FROM "EmailSuppression" x
      WHERE x.email = s.email
        AND (x."scope" = 'global'
             OR (x."scope" = 'publisher' AND x."publisherId" = s."publisherId"))
  )
ON CONFLICT ("issueId", email) DO NOTHING;

-- name: ListNewsletterDeliveriesByIssue :many
SELECT id, email, status, error
FROM "NewsletterDelivery"
WHERE "issueId" = $1
  AND status = 'QUEUED'
ORDER BY "createdAt" ASC, id ASC
LIMIT $2;

-- name: MarkNewsletterDelivery :exec
UPDATE "NewsletterDelivery"
SET status     = $3,
    error      = $4,
    "sentAt"   = CASE WHEN $3 = 'SENT' THEN now() ELSE NULL END,
    "updatedAt" = now()
WHERE "issueId" = $1
  AND email = $2;

-- name: InsertArticleReleaseDeliveries :exec
INSERT INTO "ArticleReleaseDelivery" (id, "articleId", email, "subscriberId", "deliveryType", "updatedAt")
SELECT gen_random_uuid()::text, $1, s.email, s.id, 'INITIAL', now()
FROM "Subscriber" s
WHERE s."publisherId" = $2
  AND s."isActive" = true
  AND s."receiveArticles" = true
  AND s."confirmedAt" IS NOT NULL  -- double opt-in : jamais de bulk vers un email non confirmé
  -- Opposition durable : une adresse supprimée (globale ou pour cette
  -- publication) n'est jamais matérialisée, même si sa ligne Subscriber est
  -- restée active.
  AND NOT EXISTS (
      SELECT 1 FROM "EmailSuppression" x
      WHERE LOWER(x.email) = LOWER(s.email)
        AND (x."scope" = 'global'
             OR (x."scope" = 'publisher' AND x."publisherId" = s."publisherId"))
  )
ON CONFLICT ("articleId", email, "deliveryType") DO NOTHING;

-- name: InsertArticleReleaseMajorUpdateDeliveries :exec
INSERT INTO "ArticleReleaseDelivery" (id, "articleId", email, "subscriberId", "deliveryType", "updatedAt")
SELECT gen_random_uuid()::text, $1, s.email, s.id, 'MAJOR_UPDATE', now()
FROM "Subscriber" s
WHERE s."publisherId" = $2
  AND s."isActive" = true
  AND s."receiveArticles" = true
  AND s."confirmedAt" IS NOT NULL
  AND NOT EXISTS (
      SELECT 1 FROM "EmailSuppression" x
      WHERE LOWER(x.email) = LOWER(s.email)
        AND (x."scope" = 'global'
             OR (x."scope" = 'publisher' AND x."publisherId" = s."publisherId"))
  )
ON CONFLICT ("articleId", email, "deliveryType") DO NOTHING;

-- name: InsertArticleReleaseCatchUpDeliveries :exec
INSERT INTO "ArticleReleaseDelivery" (id, "articleId", email, "subscriberId", "deliveryType", "updatedAt")
SELECT gen_random_uuid()::text, $1, s.email, s.id, 'CATCH_UP', now()
FROM "Subscriber" s
JOIN "Article" a ON a.id = $1
WHERE s."publisherId" = $2
  AND s."isActive" = true
  AND s."receiveArticles" = true
  AND s."confirmedAt" IS NOT NULL
  AND a."emailSentAt" IS NOT NULL
  AND s."confirmedAt" > a."emailSentAt"
  AND NOT EXISTS (
      SELECT 1 FROM "EmailSuppression" x
      WHERE LOWER(x.email) = LOWER(s.email)
        AND (x."scope" = 'global'
             OR (x."scope" = 'publisher' AND x."publisherId" = s."publisherId"))
  )
ON CONFLICT ("articleId", email, "deliveryType") DO NOTHING;

-- name: TryLockArticleForEmailRelease :one
UPDATE "Article"
SET "emailStatus" = 'SENDING',
    "emailSubject" = COALESCE(NULLIF(sqlc.arg('subject')::text, ''), title),
    "emailPreviewText" = NULLIF(sqlc.arg('preview_text')::text, ''),
    "updatedAt" = now()
WHERE id = sqlc.arg('id')
  AND ("emailStatus" = 'NOT_SENT' OR "emailStatus" = 'FAILED')
RETURNING id;

-- name: TryLockArticleForMajorUpdate :one
UPDATE "Article"
SET "emailStatus" = 'SENDING',
    "emailSubject" = COALESCE(NULLIF(sqlc.arg('subject')::text, ''), title),
    "emailPreviewText" = NULLIF(sqlc.arg('preview_text')::text, ''),
    "emailResendCount" = COALESCE("emailResendCount", 0) + 1,
    "updatedAt" = now()
WHERE id = sqlc.arg('id')
  AND "emailStatus" = 'SENT'
  AND COALESCE("emailResendCount", 0) = 0
RETURNING id;

-- name: FinishArticleRelease :exec
UPDATE "Article"
SET "emailStatus" = $2,
    "emailSentCount" = $3,
    "emailFailedCount" = $4,
    "emailTotalRecipients" = $5,
    "emailSentAt" = COALESCE("emailSentAt", now()),
    "updatedAt" = now()
WHERE id = $1;

-- name: GetArticleEmailReleaseStatus :one
SELECT id, "emailStatus", "emailSentAt", "emailSubject", "emailPreviewText",
       "emailSentCount", "emailFailedCount", "emailTotalRecipients", "emailResendCount"
FROM "Article"
WHERE id = $1;

-- name: CheckPublisherEmailCooldown :one
SELECT "emailSentAt"
FROM "Article"
WHERE "publisherId" = $1
  AND "emailSentAt" > now() - INTERVAL '2 hours'
ORDER BY "emailSentAt" DESC
LIMIT 1;

-- name: ListQueuedArticleReleaseDeliveries :many
SELECT id, email, status, error
FROM "ArticleReleaseDelivery"
WHERE "articleId" = $1
  AND status = 'QUEUED'
ORDER BY "createdAt" ASC, id ASC
LIMIT $2;

-- name: MarkArticleReleaseDelivery :exec
UPDATE "ArticleReleaseDelivery"
SET status     = $3,
    error      = $4,
    "sentAt"   = CASE WHEN $3 = 'SENT' THEN now() ELSE NULL END,
    "updatedAt" = now()
WHERE "articleId" = $1
  AND email = $2;

-- name: ResetNewsletterIssueToDraft :exec
UPDATE "NewsletterIssue"
SET status     = 'DRAFT',
    "updatedAt" = now()
WHERE id = $1
  AND status = 'SENDING';

-- name: GetArticleReleaseInfo :one
SELECT a.id, a.title, a.slug, a.visibility, a."isPremium", a.content,
       a."publisherId", a."emailSubject", a."emailPreviewText",
       p.name AS publisher_name, p.subdomain, p."customDomain",
       p."logoUrl" AS publisher_logo_url,
       COALESCE(p."emailSettings", '{}'::jsonb) AS publisher_email_settings,
       COALESCE(si."localPart", '')::text AS sender_local_part
FROM "Article" a
JOIN "Publisher" p ON p.id = a."publisherId"
LEFT JOIN "EmailSenderIdentity" si ON si."publisherId" = a."publisherId" AND si.status = 'active'
WHERE a.id = $1
  AND a.published = true
  AND a.status = 'PUBLISHED';

-- name: GetEmailSenderIdentityByPublisher :one
SELECT id, "publisherId", "localPart", status, "createdAt", "retiredAt", "retiredReason"
FROM "EmailSenderIdentity"
WHERE "publisherId" = $1
LIMIT 1;

-- name: CreateEmailSenderIdentity :execrows
-- ON CONFLICT DO NOTHING couvre à la fois le pseudo déjà pris (autre
-- publication) et la course entre deux créations pour la même publication.
INSERT INTO "EmailSenderIdentity" (id, "publisherId", "localPart")
VALUES (gen_random_uuid()::text, $1, $2)
ON CONFLICT DO NOTHING;

-- name: CountArticleReleaseDeliveries :one
SELECT COUNT(*)::bigint AS total,
       COUNT(*) FILTER (WHERE status = 'SENT')::bigint   AS sent,
       COUNT(*) FILTER (WHERE status = 'FAILED')::bigint AS failed
FROM "ArticleReleaseDelivery"
WHERE "articleId" = $1;

-- name: CountNewsletterDeliveriesByIssue :one
SELECT COUNT(*)::bigint AS total,
       COUNT(*) FILTER (WHERE status = 'SENT')::bigint   AS sent,
       COUNT(*) FILTER (WHERE status = 'FAILED')::bigint AS failed
FROM "NewsletterDelivery"
WHERE "issueId" = $1;

-- name: UnsubscribeNewsletterSubscriber :exec
UPDATE "Subscriber"
SET "receiveArticles" = false,
    "updatedAt"       = now()
WHERE "publisherId" = $1
  AND email = $2;

-- name: GetUserPublisherID :one
SELECT COALESCE("publisherId", '')
FROM "User"
WHERE id = $1;

-- name: UserOwnsPublisher :one
SELECT (
    EXISTS (SELECT 1 FROM "User" WHERE "User".id = $1 AND "User"."publisherId" = $2)
    OR EXISTS (SELECT 1 FROM "MediaMember" mm JOIN "Media" md ON md.id = mm."mediaId"
               WHERE mm."userId" = $1 AND md."publisherId" = $2
                 AND mm.role = 'owner' AND mm.status = 'active')
)::boolean AS owns;

-- =====================================================================
-- 👥 Gestion des abonnés (Subscribers API & Headless integrations)
-- =====================================================================

-- name: UpsertSubscriber :one
INSERT INTO "Subscriber" (
    id, email, "publisherId", status, "isActive", "receiveArticles", "createdAt", "updatedAt"
)
VALUES (
    gen_random_uuid()::text,
    LOWER(TRIM(sqlc.arg(email)::text)),
    sqlc.arg(publisher_id)::text,
    'ACTIVE',
    true,
    true,
    now(),
    now()
)
ON CONFLICT ("email", "publisherId") DO UPDATE
-- Double opt-in : les canaux authentifiés (studio, API clé) confirment
-- d'office l'email — pas de friction là où la relation est déjà vérifiée.
SET "isActive" = true,
    "receiveArticles" = true,
    status = 'ACTIVE',
    "confirmedAt" = COALESCE("Subscriber"."confirmedAt", now()),
    "updatedAt" = now()
RETURNING id, email, status, "isActive", "isPremium", "receiveArticles", "createdAt", "updatedAt", "publisherId";

-- name: UpsertSubscriberPending :one
-- Inscription en attente de confirmation (double opt-in) : crée un abonné
-- NON destinataire (receiveArticles = false, confirmedAt NULL) porteur d'un
-- jeton à usage unique, et ne réactive jamais silencieusement un désabonné.
--
-- Pourquoi : UpsertSubscriber ci-dessus active immédiatement (confirmedAt =
-- now()), donc toute route qui l'appelle avec une adresse arbitraire — clé API
-- créateur, formulaire public — fabrique des destinataires sans preuve. Ces
-- routes doivent passer par ici : l'abonné ne devient destinataire qu'au clic
-- sur le lien (ConfirmSubscriberByToken), jamais à l'inscription.
--
-- Sur conflit :
--   * déjà actif ET confirmé : état et token inchangés (pas de confirmation à
--     renvoyer, le handler le détecte via les flags retournés) ;
--   * sinon : isActive remis à true (seul, il ne rend jamais destinataire :
--     il faut aussi receiveArticles ET confirmedAt) + token frais. Un
--     désabonné n'est donc réactivé que par son propre clic, jamais par une
--     nouvelle saisie.
INSERT INTO "Subscriber" (
    id, email, "publisherId", status, "isActive", "receiveArticles",
    "confirmationToken", "createdAt", "updatedAt"
)
VALUES (
    gen_random_uuid()::text,
    LOWER(TRIM(sqlc.arg(email)::text)),
    sqlc.arg(publisher_id)::text,
    'ACTIVE',
    true,
    false,
    sqlc.arg(token)::text,
    now(),
    now()
)
ON CONFLICT ("email", "publisherId") DO UPDATE SET
    "isActive" = true,
    "confirmationToken" = CASE
        WHEN "Subscriber"."confirmedAt" IS NOT NULL
         AND "Subscriber"."receiveArticles" = true THEN NULL
        ELSE EXCLUDED."confirmationToken" END,
    -- La preuve repart à zéro avec le jeton : tant que le nouveau clic n'a pas
    -- eu lieu, l'adresse n'est PAS confirmée. Garder la confirmation d'une vie
    -- antérieure (désabonné qui se réinscrit) laisserait une ligne « en
    -- attente » qui se déclare vérifiée — les envois et le rattachement à un
    -- compte tiendraient la preuve pour acquise sans aucun clic. Même
    -- condition que le jeton : seul un abonné DÉJÀ destinataire la garde.
    "confirmedAt" = CASE
        WHEN "Subscriber"."confirmedAt" IS NOT NULL
         AND "Subscriber"."receiveArticles" = true THEN "Subscriber"."confirmedAt"
        ELSE NULL END,
    "updatedAt" = now()
RETURNING id, email, status, "isActive", "isPremium", "receiveArticles",
    ("confirmedAt" IS NOT NULL) AS confirmed,
    "createdAt", "updatedAt", "publisherId";

-- name: ListSubscribersByPublisher :many
SELECT id, email, status, "isActive", "isPremium", "receiveArticles", "createdAt", "updatedAt"
FROM "Subscriber"
WHERE "publisherId" = $1
ORDER BY "createdAt" DESC, id DESC
LIMIT $2 OFFSET $3;

-- name: CountSubscribersByPublisher :one
SELECT COUNT(*)::bigint
FROM "Subscriber"
WHERE "publisherId" = $1;

-- name: GetSubscriberStatsByPublisher :one
SELECT 
    COUNT(*)::bigint AS total,
    COUNT(*) FILTER (WHERE "isActive" = true)::bigint AS active,
    COUNT(*) FILTER (WHERE "isActive" = true AND "isPremium" = true)::bigint AS premium
FROM "Subscriber"
WHERE "publisherId" = $1;

-- name: DeactivateSubscriber :one
UPDATE "Subscriber"
SET "isActive" = false,
    "receiveArticles" = false,
    status = 'CANCELED',
    "updatedAt" = now()
WHERE "publisherId" = sqlc.arg(publisher_id)::text
  AND (id = sqlc.arg(id)::text OR LOWER(email) = LOWER(TRIM(sqlc.arg(id)::text)))
RETURNING id;

-- name: ResolvePublisherIDBySlugOrID :one
SELECT id
FROM "Publisher"
WHERE id = $1
   OR LOWER(slug) = LOWER($1)
   OR LOWER(COALESCE(subdomain, '')) = LOWER($1)
LIMIT 1;

-- name: GetPublisherMetadataByID :one
SELECT 
    p.id,
    p.type,
    p.name,
    p.slug,
    p.bio,
    p.subdomain,
    p."customDomain",
    p."heroText",
    p."footerText",
    p."logoUrl",
    p."headerImageUrl",
    p."accentColor",
    p."themeMode",
    p."layoutStyle",
    p."fontFamily",
    p."supportUrl",
    p."seoTitle",
    p."seoDescription",
    p."allowIndexing",
    p."allowPublicAnnotations",
    p."allowComments",
    p."isCertified",
    p."createdAt",
    p."updatedAt"
FROM "Publisher" p
WHERE p.id = $1;


-- =====================================================================
-- ✅ Double opt-in — email de confirmation des inscriptions publiques
-- =====================================================================

-- name: GetSubscriberLocale :one
-- Locale d'un abonné (même confirmé ou sans token) : sert les pages de
-- confirmation (succès comme erreur) dans la langue de l'abonné. Défaut
-- géré côté Go ("fr" si ligne absente).
SELECT s.locale FROM "Subscriber" s
WHERE s.email = $1
  AND s."publisherId" = $2;

-- name: GetPendingConfirmation :one
SELECT s.email, s."publisherId", s.locale,
       s."confirmationToken",
       p.name AS publisher_name, p.subdomain, p."customDomain", p."accentColor",
       p."logoUrl", p."emailSettings"
FROM "Subscriber" s
JOIN "Publisher" p ON p.id = s."publisherId"
WHERE s.email = $1
  AND s."publisherId" = $2
  AND s."confirmationToken" IS NOT NULL;

-- name: GetSubscriberEmailContext :one
-- Contexte complet pour les emails transactionnels (bienvenue) :
-- locale de l'abonné + personnalisation de la publication.
SELECT s.email, s.locale, s."confirmedAt",
       p.name AS publisher_name, p.subdomain, p."customDomain", p."accentColor",
       p."logoUrl", p."emailSettings"
FROM "Subscriber" s
JOIN "Publisher" p ON p.id = s."publisherId"
WHERE s.email = $1
  AND s."publisherId" = $2;

-- name: ConfirmSubscriberByToken :one
UPDATE "Subscriber"
SET "receiveArticles" = true,
    "confirmedAt" = now(),
    "confirmationToken" = NULL,
    "updatedAt" = now()
WHERE email = $1
  AND "publisherId" = $2
  AND "confirmationToken" = $3
RETURNING id;

-- name: SubscribePending :exec
-- Demande d'abonnement en attente (parcours invité et connecté non vérifié,
-- fiche 01) : crée un abonné NON destinataire (receiveArticles = false,
-- confirmedAt NULL) porteur d'un jeton à usage unique. Sur conflit avec un
-- abonné déjà actif et confirmé : état et token inchangés (rien à renvoyer).
-- Sur conflit avec un désabonné : nouveau token, jamais de réactivation — seul
-- son propre clic réactive (ConfirmSubscriberByToken).
INSERT INTO "Subscriber" (
    id, email, "publisherId", status, "isActive", "receiveArticles",
    "confirmationToken", "createdAt", "updatedAt"
)
VALUES (
    gen_random_uuid()::text,
    LOWER(TRIM(sqlc.arg(email)::text)),
    sqlc.arg(publisher_id)::text,
    'ACTIVE',
    true,
    false,
    sqlc.arg(token)::text,
    now(),
    now()
)
ON CONFLICT ("email", "publisherId") DO UPDATE SET
    "isActive" = true,
    "confirmationToken" = CASE
        WHEN "Subscriber"."confirmedAt" IS NOT NULL
         AND "Subscriber"."receiveArticles" = true THEN NULL
        ELSE EXCLUDED."confirmationToken" END,
    -- Même règle que UpsertSubscriberPending : la preuve repart à zéro avec le
    -- jeton — une ligne en attente n'est jamais « déjà confirmée ».
    "confirmedAt" = CASE
        WHEN "Subscriber"."confirmedAt" IS NOT NULL
         AND "Subscriber"."receiveArticles" = true THEN "Subscriber"."confirmedAt"
        ELSE NULL END,
    "updatedAt" = now();

-- name: ActivateVerifiedSubscriber :exec
-- Activation directe réservée au parcours connecté à adresse vérifiée
-- (fiche 01 §2 : adresse confirmée côté fournisseur + action explicite +
-- session). C'est le SEUL cas, avec le paiement, où `confirmedAt` est posé
-- sans clic sur un lien — et la preuve préexiste dans les deux cas.
-- Rattache aussi l'abonnement au compte (userId) : pas de doublon possible
-- (unicité email+publication), pas de réactivation silencieuse ici puisque
-- l'adresse est vérifiée et l'action explicite.
INSERT INTO "Subscriber" (
    id, email, "publisherId", status, "isActive", "receiveArticles",
    "confirmedAt", "userId", "createdAt", "updatedAt"
)
VALUES (
    gen_random_uuid()::text,
    LOWER(TRIM(sqlc.arg(email)::text)),
    sqlc.arg(publisher_id)::text,
    'ACTIVE',
    true,
    true,
    now(),
    sqlc.arg(user_id)::uuid,
    now(),
    now()
)
ON CONFLICT ("email", "publisherId") DO UPDATE SET
    "isActive" = true,
    "receiveArticles" = true,
    "confirmedAt" = COALESCE("Subscriber"."confirmedAt", now()),
    "userId" = COALESCE("Subscriber"."userId", EXCLUDED."userId"),
    "updatedAt" = now();

-- name: GetPublisherPublicProfile :one
-- Profil public minimal d'une publication pour les intégrations externes
-- (fiche 02) : nom + logo uniquement. Rien de sensible, aucune adresse,
-- aucun compteur — le site tiers n'a pas besoin d'en savoir plus pour
-- afficher « Confirmer l'abonnement à [publication] ».
SELECT id, name, "logoUrl"
FROM "Publisher"
WHERE id = $1
   OR LOWER(slug) = LOWER($1)
   OR LOWER(COALESCE(subdomain, '')) = LOWER($1)
ORDER BY (id = $1) DESC
LIMIT 1;

-- name: AttachSubscriberToAccount :exec
-- Rattache un abonnement confirmé au compte qui utilise cette adresse
-- (fiche 01 §4). Conditions strictes : le userId n'est posé que s'il est
-- encore NULL (jamais d'écrasement), et seul l'identifiant est copié — ni les
-- statuts, ni les dates, ni quoi que ce soit qui réactiverait un choix passé.
-- `User.email` est unique (User_email_key) : au plus un compte récupère.
UPDATE "Subscriber" s
SET "userId" = u.id,
    "updatedAt" = now()
FROM "User" u
WHERE s.email = $1
  AND s."publisherId" = $2
  AND s."userId" IS NULL
  AND LOWER(u.email) = LOWER(s.email);

-- name: ListArticlesForDigest :many
-- Articles publiés récemment d'une publication, pour générer un digest
-- éditable. La catégorie sert à construire l'URL canonique
-- /{categorie}/{slug} du site tenant.
SELECT a.id, a.title, a.slug, a.content, a."imageUrl", a."readingTime",
       a."createdAt",
       p.name AS publisher_name, p.subdomain, p."customDomain",
       COALESCE(c.slug, 'uncategorized')::text AS category_slug
FROM "Article" a
JOIN "Publisher" p ON p.id = a."publisherId"
LEFT JOIN "Category" c ON c.id = a."categoryId"
WHERE a."publisherId" = $1
  AND a.published = true
  AND a.status = 'PUBLISHED'
  AND a."isHiddenByModerator" = false
  AND a."createdAt" >= $2
ORDER BY a."createdAt" DESC, a.id DESC
LIMIT $3;

-- name: GetArticleForNewsletter :one
-- Article joint à une newsletter (ou proposé à la création) : le créateur
-- doit posséder la même publication. La catégorie sert à l'URL canonique.
SELECT a.id, a.title, a.slug, a.content, a."imageUrl", a."readingTime",
       a."publisherId", a.published, a.status, a."isHiddenByModerator",
       p.subdomain, p."customDomain",
       COALESCE(c.slug, 'uncategorized')::text AS category_slug
FROM "Article" a
JOIN "Publisher" p ON p.id = a."publisherId"
LEFT JOIN "Category" c ON c.id = a."categoryId"
WHERE a.id = $1;

-- name: ListArticlesForNewsletter :many
-- Articles publiés d'une publication, proposés pour annoncer un article par
-- newsletter. Même filtre que le digest : publié, visible, non masqué.
SELECT a.id, a.title, a.slug, a.content, a."imageUrl", a."readingTime",
       p.subdomain, p."customDomain",
       COALESCE(c.slug, 'uncategorized')::text AS category_slug
FROM "Article" a
JOIN "Publisher" p ON p.id = a."publisherId"
LEFT JOIN "Category" c ON c.id = a."categoryId"
WHERE a."publisherId" = $1
  AND a.published = true
  AND a.status = 'PUBLISHED'
  AND a."isHiddenByModerator" = false
ORDER BY a."createdAt" DESC, a.id DESC
LIMIT $2;

-- =====================================================================
-- 📬 Gestion centralisée des abonnements newsletters côté lecteur
-- =====================================================================

-- name: GetUserEmail :one
SELECT email
FROM "User"
WHERE id = $1;

-- name: ListReaderSubscriptions :many
SELECT
    s.id,
    s."publisherId",
    s.email,
    s."receiveArticles",
    s."isActive",
    s."isPremium",
    s.status,
    s."createdAt",
    p.id AS publisher_id,
    p.name AS publisher_name,
    p.slug AS publisher_slug,
    p.subdomain AS publisher_subdomain,
    p."logoUrl" AS publisher_logo_url,
    p.type AS publisher_type
FROM "Subscriber" s
JOIN "Publisher" p ON p.id = s."publisherId"
WHERE s."userId" = sqlc.arg(user_id)::uuid
   OR (sqlc.arg(email)::text <> '' AND LOWER(s.email) = LOWER(sqlc.arg(email)::text))
ORDER BY s."createdAt" DESC, s.id DESC;

-- name: ResolvePublisherIDForSubscription :one
SELECT p.id
FROM "Publisher" p
WHERE p.id = sqlc.arg(identifier)::text
   OR LOWER(p.slug) = LOWER(sqlc.arg(identifier)::text)
   OR LOWER(COALESCE(p.subdomain, '')) = LOWER(sqlc.arg(identifier)::text)
   OR (
       p.type = 'PERSONAL'
       AND EXISTS (
           SELECT 1 FROM "User" u
           WHERE u."publisherId" = p.id
             AND u.id::text = sqlc.arg(identifier)::text
       )
   )
ORDER BY (p.id = sqlc.arg(identifier)::text) DESC
LIMIT 1;

-- name: GetReaderSubscriptionByPublisher :one
SELECT id, "receiveArticles", "isActive"
FROM "Subscriber"
WHERE "publisherId" = sqlc.arg(publisher_id)::text
  AND (
      "userId" = sqlc.arg(user_id)::uuid
      OR (sqlc.arg(email)::text <> '' AND LOWER(email) = LOWER(sqlc.arg(email)::text))
  )
ORDER BY ("isActive" AND "receiveArticles") DESC, "createdAt" DESC, id DESC
LIMIT 1;

-- name: UpdateReaderSubscription :one
UPDATE "Subscriber"
SET "receiveArticles" = sqlc.arg(receive_articles)::boolean,
    "isActive" = CASE
        WHEN sqlc.narg(is_active)::boolean IS FALSE AND "isPremium" = true THEN "isActive"
        ELSE COALESCE(sqlc.narg(is_active)::boolean, "isActive")
    END,
    "updatedAt" = now()
WHERE id = sqlc.arg(id)::text
  AND (
      "userId" = sqlc.arg(user_id)::uuid
      OR (sqlc.arg(email)::text <> '' AND LOWER(email) = LOWER(sqlc.arg(email)::text))
  )
RETURNING "receiveArticles", "isActive";

-- name: DeleteReaderSubscription :one
UPDATE "Subscriber"
SET "receiveArticles" = false,
    "isActive" = CASE WHEN "isPremium" = true THEN "isActive" ELSE false END,
    "updatedAt" = now()
WHERE id = sqlc.arg(id)::text
  AND (
      "userId" = sqlc.arg(user_id)::uuid
      OR (sqlc.arg(email)::text <> '' AND LOWER(email) = LOWER(sqlc.arg(email)::text))
  )
RETURNING id;

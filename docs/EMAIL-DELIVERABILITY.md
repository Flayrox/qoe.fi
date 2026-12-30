# Délivrabilité des e-mails qoefi

Ce document décrit l'état du code, les garanties de délivrabilité, les
enregistrements DNS à créer chez l'hébergeur et les réglages à faire chez le
fournisseur d'e-mail. **Aucune action DNS ou serveur de production n'est faite
par le dépôt** : tout ce qui est chez l'hébergeur est listé ici, prêt à copier.

Dernière mise à jour : 2026-12-30 (vérification Stalwart et DNS réels : MX,
SPF, DMARC, PTR et DKIM publiés sur `qoe.fi` et `send.qoe.fi` ; adresse
fixe par publication, catch-all et webhook Stalwart en place ; configuration
Stalwart hors dépôt — voir §4).

---

## 1. Ce qui existe dans le code

### Fournisseur et file d'envoi

- `EMAIL_PROVIDER=smtp|resend` (`apps/api/internal/workers/email_provider.go`).
  - **SMTP** via `go-mail` : STARTTLS (587/25) ou TLS implicite (465), relais
    local sans AUTH pour le puits de dev (`pnpm mail:dev`, port 1025).
  - **Resend** via l'API HTTP `https://api.resend.com/emails`.
  - Les deux sont enveloppés dans `comms.Gateway` : contrôle
    `EmailSuppression`, disjoncteur sur pannes transitoires, détection des
    rebonds SMTP 5xx définitifs, métriques `qoe_email_dispatches_total`.
- **Drain des notifications** : table `NotificationDelivery` (channel `EMAIL`),
  réclamation atomique `FOR UPDATE SKIP LOCKED` par `RunEmailDeliveryLoop`
  (`apps/api/internal/workers/email_delivery.go`), statuts `QUEUED →
PROCESSING → SENT/FAILED`, et `SKIPPED` quand le destinataire a coupé les
  e-mails de notification (`NotificationPreference.emailEnabled = false`).
  Chaque e-mail de notification porte une version texte et un lien vers
  `/settings/notifications` (« Gérer mes préférences de notification »).
- **Newsletters et releases d'articles** : `NewsletterWorker`
  (`newsletter.go`), lots bornés (`NEWSLETTER_RATE_PER_MINUTE`, défaut 30/min,
  lot max 200), ralentissement entre chaque envoi, re-enqueue asynq, dédup
  `(issueId, email)` / `(articleId, email, deliveryType)`, coupe-feu
  `workers-newsletter-dispatch` et arrêt d'urgence `workers-email-kill`,
  cooldown de 2 h par publication.
- **Autres flux** : confirmation d'inscription (double opt-in), bienvenue,
  imports/reconfirmations, campagnes staff, alertes de sécurité, avis légaux,
  rappels de revue légale, e-mail de test du studio.
- **Désinscription RFC 8058** : lien signé HMAC (`NEWSLETTER_UNSUB_SECRET`),
  routes publiques `GET|POST /v1/newsletters/unsubscribe`, `/confirm` et
  `/keep` (maintien d'abonnement depuis le rappel d'inactivité).
  En-têtes `List-Unsubscribe` + `List-Unsubscribe-Post: List-Unsubscribe=One-Click`
  posés par le transport ; `Precedence: bulk` pour les envois de masse ;
  `List-Id`, `X-Entity-Ref-ID`, `X-Qoefi-Message-Type`, `Message-ID` sur le
  domaine expéditeur.
- **Suppression** : table `EmailSuppression` (scope global ou publisher,
  raisons `unsubscribe`, `hard_bounce`, `complaint`, `staff_exclusion`,
  `import_exclusion`, `manual`, et désormais `soft_bounce`).
- **Retours entrants** : `POST /internal/events/mail-events` (secret interne
  `x-qoe-internal-secret`) pour Stalwart : rebonds durs, plaintes,
  désinscriptions. L'API attend un objet JSON plat par requête (contrat et
  écart avec le format natif Stalwart : voir §4.4).
- **Modèles** : coquille HTML responsive + texte brut pour confirmation et
  bienvenue (`email_content.go`), newsletters et releases d'articles
  (`newsletter.go`, `articles/email.go`), alertes de sécurité, campagnes,
  imports, avis légaux, rappels d'inactivité et notifications. Inventaire
  complet et corrections : `docs/EMAIL-TEMPLATES.md`.
- **Prévisualisation locale** : `pnpm email:preview` génère tous les modèles
  (HTML + texte + index) dans `.mail-preview/` sans base ni réseau. Les liens
  utilisent les origines configurées (`QOE_PUBLIC_URL`,
  `QOE_CONFIRM_BASE_URL`, `QOE_STUDIO_URL`) et un secret de désinscription
  factice si `NEWSLETTER_UNSUB_SECRET` est absent.

### Garanties ajoutées par le lot délivrabilité

- **Webhook Resend signé Svix** : `POST /internal/events/resend-webhook`
  (`internal/modules/events/handler.go`). Vérifie `svix-id`,
  `svix-timestamp` (tolérance 5 min) et `svix-signature` (HMAC-SHA256 sur
  `id.timestamp.corps`, clé base64 du secret `whsec_...`). Événements mappés :
  - `email.bounced` (Permanent) → `hard_bounce` (suppression globale immédiate) ;
  - `email.bounced` (Transient) et `email.delivery_delayed` → `soft_bounce` ;
  - `email.complained` → `complaint` (suppression globale immédiate) ;
  - `email.delivered` → `delivered` (remet le compteur de rebonds mous à zéro).
    Les événements sont journalisés dans `EmailDeliverabilityEvent` avec
    déduplication par identifiant Svix (rejeu sans doublon).
- **Rebonds mous** : `comms.RecordDeliverabilityEvent` supprime globalement
  l'adresse au **5e rebond mou sur 14 jours** sans livraison entre-temps.
- **`mail-events`** traite aussi `soft_bounce` et `delivered` avec la même
  logique (avant, `soft_bounce` était acquitté sans être enregistré).
- **Version texte garantie** : nouveau `comms.HTMLToText` ; le transport SMTP
  et l'API Resend génèrent automatiquement une partie `text/plain` si le
  message n'en porte pas. Tout e-mail HTML part donc en
  `multipart/alternative`. Les newsletters, releases d'articles, avis légaux
  et rappels portent en plus une version texte explicite.
- **Expéditeur et en-têtes** :
  - `EMAIL_BULK_FROM` sépare l'expéditeur des envois de masse (newsletters,
    releases, imports, campagnes) de l'expéditeur transactionnel
    (`EMAIL_FROM`).
  - `EMAIL_REPLY_TO` (défaut `support@qoe.fi`) est posé par défaut, sauf
    `Reply-To` explicite du créateur (offre Pro).
  - `EMAIL_BOUNCE_FROM` (optionnel, SMTP) fixe l'adresse d'enveloppe
    `Return-Path` (ex. `bounce@qoe.fi`).
  - `Message-ID` utilise le domaine de l'expéditeur (`@send.qoe.fi` pour une
    newsletter, `@qoe.fi` pour le transactionnel).
  - **Adresse fixe par publication** : `EmailSenderIdentity` (migration `00126`),
    pseudo `p-<8 hex>` généré une fois, unique et jamais réattribué (retiré à la
    suppression de la publication). `From: <nom de la publication>
    <p-xxxx@send.qoe.fi>` ; le nom affiché suit le renommage. Repli sur
    `EMAIL_BULK_FROM` si la publication n'a pas encore d'identité.
  - `Auto-Submitted: auto-generated` sur tous les envois automatiques.
  - `List-Id` ajouté aux newsletters et releases d'articles, au format RFC 2919
    entre chevrons (`<p-xxxx.send.qoe.fi>` pour une publication).
  - Pas de `X-Mailer` : SpamAssassin note `XM_RANDOM` (+2,5) sur une valeur
    d'agent peu connue comme `qoe-worker` (mesuré sur mail-tester le
    2026-12-30 : 8,7/10 avec, 10/10 sans).
  - Resend assainit désormais tous les en-têtes (anti-injection CRLF), pose
    `Precedence: bulk` pour les envois de masse et renvoie le corps de réponse
    dans l'erreur (diagnostic immédiat d'un domaine non vérifié, etc.).
- **Désinscription durable** : le désabonnement manuel écrit aussi une ligne
  `EmailSuppression` (scope publisher, raison `unsubscribe`). Les trois
  requêtes de matérialisation des releases d'articles filtrent désormais
  `EmailSuppression` (global et publication), comme le faisait déjà la
  newsletter.
- **Bienvenue** : porte désormais le lien de désabonnement visible et
  l'en-tête `List-Unsubscribe` (RFC 8058) dès le premier message.
- **Contenu** : exemples de bienvenue localisés, version texte, ratio
  texte/HTML, lien « Afficher dans le navigateur » sur les newsletters et
  releases, préheader, pied de page avec désinscription et support.

### Préférences de notification et interrupteur global

- La page `/settings/notifications` (lecteur connecté) permet de choisir
  chaque catégorie (push et e-mail) et propose un interrupteur maître
  « Recevoir les e-mails de notification » ainsi qu'un bouton « Tout couper »
  (`PATCH /v1/notifications/preferences` avec `{ "emailEnabled": false }`).
- `emailEnabled` (colonne `NotificationPreference.emailEnabled`, défaut `true`)
  coupe **tous** les e-mails de notification, y compris les avis de modération
  (`SYSTEM_ALERT`), qui restent visibles dans l'application. Les e-mails de
  sécurité, légaux et transactionnels ne sont pas concernés.
- Quand l'interrupteur est coupé, le drain `NotificationDelivery` marque la
  livraison `SKIPPED` sans appeler le fournisseur. Sans compte associé à
  l'adresse, l'e-mail part (best-effort).

### Politique des abonnés inactifs (sans suivi d'ouverture)

Aucun pixel d'ouverture n'est utilisé. Les clics des newsletters et des
parutions d'articles sont suivis sans pixel via le redirecteur interne
(`/v1/email/click/{token}`, jeton opaque, destination en base) — voir
`docs/EMAIL-TRACKING.md`. La politique d'inactivité ci-dessous n'utilise
toujours pas ce signal : l'activité est calculée à partir de signaux
réellement disponibles :

- `Subscriber.lastActivityAt` (désinscription, maintien d'abonnement,
  réactivation admin), `confirmedAt` et `createdAt` de l'abonnement ;
- `User.lastSeenAt` du compte lié (par `Subscriber.userId` ou même adresse),
  mis à jour par `GET /v1/me` (au plus une fois toutes les 5 min) et par
  l'enregistrement d'une lecture ;
- `MAX(ReadingSession.createdAt)` du compte (la table est purgée à 90 jours ;
  `User.lastSeenAt` garde donc la trace au-delà).

Règles appliquées par `workers.RunNewsletterInactivityLoop` (une passe par
jour, lot de 200, `workers/inactivity.go`) :

1. **Rappel** : abonné actif, confirmé, `receiveArticles = true`,
   `isPaused = false`, sans activité depuis **180 jours (6 mois)** et sans
   rappel plus récent que sa dernière activité → envoi d'un e-mail localisé
   (FR/EN) `newsletter.inactivity_reminder` avec bouton « Rester abonné·e »
   (lien signé `/v1/newsletters/keep`) et lien de désinscription en un clic.
   Le rappel annonce la mise en pause automatique sous 30 jours.
2. **Pause automatique** : **30 jours après le rappel** sans aucune activité
   (ou clic « Rester abonné ») → `receiveArticles = false`, `isPaused = true`,
   `pausedAt = now()`, `pauseReason = 'inactivity'`. Aucun e-mail n'est plus
   envoyé ; la ligne `Subscriber` est conservée.

Réactions qui annulent la pause : clic « Rester abonné » (réactive
immédiatement, même si la pause est déjà posée, sauf adresse désabonnée ou
sous opposition), confirmation d'abonnement, connexion/lecture enregistrée
avant l'échéance. Un abonné désinscrit ou sous `EmailSuppression` n'est jamais
réactivé automatiquement.

Côté console admin (`admin.subscriptions.read` / `.write`) :

- `GET /v1/admin/subscribers/paused?limit=&offset=` liste les abonnés en pause
  (email, publication, dates de pause, dernière activité, rappel, confirmation) ;
- `POST /v1/admin/subscribers/{id}/reactivate` réactive un abonné en pause
  (preuve forte N2, journalisée `subscriber.reactivate` avec avant/après) ;
- panneau « Abonnés en pause (inactivité) » sur `/admin/subscriptions`.

### Santé des e-mails dans la console admin

- `GET /v1/admin/email-health` (`admin.deliveries.read`) : sur 30 jours, envois
  enregistrés (`NotificationDelivery`, `NewsletterDelivery`,
  `ArticleReleaseDelivery`, `StaffCampaignDelivery`,
  `SubscriberImportReconfirmRequest`, `legal_notice_delivery`,
  `legal_review_reminder`), événements `EmailDeliverabilityEvent` (`delivered`,
  `hard_bounce`, `soft_bounce`, `complaint`), abonnés en pause (`Subscriber`)
  et adresses/lignes en liste de suppression (`EmailSuppression`). Aucun appel
  externe, aucune nouvelle table, aucune migration.
- Taux calculés sur les événements de délivrabilité de la fenêtre : rebond
  (dur + mou) et plainte. Seuils : rebond > 2 % vigilance, > 5 % critique ;
  plainte > 0,1 % vigilance, > 0,3 % critique.
- `GET /v1/admin/email-health/suppressions?limit=&offset=&q=` liste la liste
  de suppression (scope global ou publication, filtre email).
- `DELETE /v1/admin/email-health/suppressions/{email}`
  (`admin.subscriptions.write`, preuve forte N2) exige un motif
  (`{ "reason": "..." }`, au moins 3 caractères), retire toutes les lignes de
  l’adresse et journalise `email.suppression.remove` (avant/après) dans
  `AdminAuditLog`.
- UI `/admin/email-health` : tuiles (envois, rebonds durs/mous, plaintes,
  abonnés en pause, adresses supprimées), taux et seuils, alerte, liste
  filtrable et retrait motivé ligne par ligne (lecture seule sans
  `admin.subscriptions.write`). Une lecture impossible est affichée comme telle,
  jamais remplacée par des zéros.
- Le rapport SLO (`GET /v1/admin/slo`) comporte une 5e surface
  `email_deliverability` ; le tableau de bord affiche les alertes
  `alert-email-bounce-rate` / `-critical` et `alert-email-complaints` /
  `-critical` avec un lien vers `/admin/email-health`.

---

## 2. Configuration (variables d'environnement)

| Variable                        | Valeur recommandée                                                       | Rôle                                                                                                      |
| ------------------------------- | ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| `EMAIL_PROVIDER`                | `resend` (ou `smtp` pour Stalwart)                                       | Transport actif.                                                                                          |
| `RESEND_API_KEY`                | clé API Resend (envoi)                                                   | Authentifie l'API Resend.                                                                                 |
| `EMAIL_FROM`                    | `noreply@qoe.fi`                                                         | Expéditeur des messages transactionnels.                                                                  |
| `EMAIL_BULK_FROM`               | `news@qoe.fi` (ou `news@send.qoe.fi` après publication de `send.qoe.fi`) | Expéditeur des newsletters / releases / imports / campagnes (repli `EMAIL_FROM`).                         |
| `EMAIL_REPLY_TO`                | `support@qoe.fi`                                                         | Adresse de réponse par défaut (défaut du code).                                                           |
| `EMAIL_BOUNCE_FROM`             | `bounce@qoe.fi` (optionnel, SMTP)                                        | Enveloppe `Return-Path` / `MAIL FROM` (boîte ou alias réel sur le domaine).                               |
| `RESEND_WEBHOOK_SECRET`         | `whsec_...` (dashboard Resend)                                           | Vérifie la signature Svix du webhook.                                                                     |
| `NEWSLETTER_UNSUB_SECRET`       | secret aléatoire ≥ 32 caractères                                         | Signe les liens de désinscription et de confirmation (exigé au démarrage si `EMAIL_PROVIDER` est défini). |
| `NEWSLETTER_RATE_PER_MINUTE`    | `30` (défaut) ; `10` pendant le préchauffage                             | Débit des envois de masse.                                                                                |
| `QOE_INTERNAL_SECRET`           | secret aléatoire                                                         | Protège `/internal/events/*` et `/metrics` ; en-tête `x-qoe-internal-secret` du webhook Stalwart.         |
| `NOTIFICATION_DELIVERY_ENABLED` | `true`                                                                   | Active le drain de la boîte d'envoi des notifications.                                                    |

`EMAIL_REPLY_TO` doit être une boîte réelle : les réponses des lecteurs y
arrivent. Créer `support@qoe.fi` (ou une redirection vers la boîte support).
`QOE_INTERNAL_SECRET` doit être défini dans `/var/www/qoe.fi/.env.docker` sur le
VPS (docker-compose le transmet au service `api`) et repris à l'identique dans
l'en-tête du webhook Stalwart.

L'adresse `admin@qoe.fi` est déjà le compte superadmin du seed applicatif
(`apps/api/internal/seed/seed.go`) et le destinataire `rua` du DMARC réellement
publié. Le seed ne crée pas de boîte mail : créer la boîte ou l'alias
`admin@qoe.fi` dans Stalwart pour recevoir les rapports DMARC.

---

## 3. DNS — scénario Resend (alternative, non actif au 2026-12-26)

> **État réel au 2026-12-26** : les TXT DKIM Stalwart existent (voir §4.2),
> mais aucun TXT Resend n'est publié et `send.qoe.fi` n'existe pas dans les DNS.
> L'envoi actuel passe par Stalwart sur `qoe.fi` (§4) ; les enregistrements ci-dessous sont la cible
> **si et seulement si** on bascule sur Resend (ou qu'on ouvre `send.qoe.fi`).

Objectif : deux domaines d'envoi vérifiés dans Resend pour séparer la
réputation :

- **`qoe.fi`** pour le transactionnel (`noreply@qoe.fi`) ;
- **`send.qoe.fi`** pour les envois de masse (`news@send.qoe.fi`).

> **Important.** Les valeurs `p=...` (clé publique DKIM), la région SES du
> `Return-Path` et le format exact des enregistrements (MX + TXT ou CNAME
> `send`/`rsend` selon l'ancienneté du domaine Resend) sont **propres à chaque
> compte**. Copier-coller les valeurs exactes affichées dans **Resend →
> Domains → Records** après avoir ajouté chaque domaine. Les lignes ci-dessous
> donnent le nom, le type et la forme attendue. Ne jamais inventer la clé DKIM.

### 3.1 Domaine transactionnel `qoe.fi`

À créer chez le registrar / hébergeur DNS de `qoe.fi` :

| Type | Nom                        | Valeur                                                                                                              |
| ---- | -------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| TXT  | `resend._domainkey.qoe.fi` | `p=<clé publique DKIM affichée par Resend pour qoe.fi>`                                                             |
| MX   | `send.qoe.fi`              | priorité `10` → `feedback-smtp.<région>.amazonses.com` (ex. `us-east-1` ou `eu-west-1`, valeur exacte du dashboard) |
| TXT  | `send.qoe.fi`              | `v=spf1 include:amazonses.com ~all`                                                                                 |

Si le dashboard Resend affiche deux **CNAME** (`send` et `rsend`) à la place des
enregistrements MX/TXT du Return-Path (domaines ajoutés récemment), créer ces
CNAME à la place, en **DNS only** (non proxifiés), sans autre enregistrement au
même nom.

- Pas de doublon : `send.qoe.fi` ne doit porter **qu'un seul** TXT commençant
  par `v=spf1`. S'il existe déjà un SPF sur `send.qoe.fi` (Stalwart, autre
  fournisseur), fusionner les mécanismes dans une seule ligne (maximum 10
  recherches DNS).
- Le DKIM signe avec `d=qoe.fi` ; le Return-Path est sur `send.qoe.fi` :
  SPF passe sur le sous-domaine, DMARC est aligné en `relaxed` (valeur par
  défaut) car `qoe.fi` est le domaine organisationnel.

### 3.2 Sous-domaine d'envoi de masse `send.qoe.fi`

Ajouter **`send.qoe.fi` comme domaine séparé** dans Resend (pas seulement comme
Return-Path de `qoe.fi`), puis créer les enregistrements affichés :

| Type | Nom                             | Valeur                                                                              |
| ---- | ------------------------------- | ----------------------------------------------------------------------------------- |
| TXT  | `resend._domainkey.send.qoe.fi` | `p=<clé publique DKIM affichée par Resend pour send.qoe.fi>`                        |
| MX   | `send.send.qoe.fi`              | priorité `10` → `feedback-smtp.<région>.amazonses.com` (valeur exacte du dashboard) |
| TXT  | `send.send.qoe.fi`              | `v=spf1 include:amazonses.com ~all`                                                 |

(Même remarque : si le dashboard affiche des CNAME `send`/`rsend` sous
`send.send.qoe.fi`, les créer en DNS only à la place.)

Le DKIM signe avec `d=send.qoe.fi`, aligné sur l'expéditeur `news@send.qoe.fi`.
La réputation de l'envoi de masse est ainsi isolée de celle du transactionnel.

### 3.3 DMARC (sur `qoe.fi`, et explicitement sur `send.qoe.fi`)

État publié au 2026-12-26 :

| Type | Nom             | Valeur                                                          |
| ---- | --------------- | --------------------------------------------------------------- |
| TXT  | `_dmarc.qoe.fi` | `v=DMARC1; p=quarantine; rua=mailto:admin@qoe.fi` (déjà publié) |

À créer avec `send.qoe.fi` le jour où ce sous-domaine est publié :

| Type | Nom                  | Valeur                                                             |
| ---- | -------------------- | ------------------------------------------------------------------ |
| TXT  | `_dmarc.send.qoe.fi` | `v=DMARC1; p=quarantine; rua=mailto:admin@qoe.fi; adkim=r; aspf=r` |

La boîte (ou l'alias) `admin@qoe.fi` doit exister pour recevoir les rapports
`rua`. Sans `_dmarc.send.qoe.fi`, les messages de `send.qoe.fi` retombent sur la
politique du domaine organisationnel `qoe.fi`.

Ne pas remplacer la politique déjà publiée `p=quarantine` par `p=none`. Après
2 à 4 semaines de rapports montrant SPF et DKIM alignés à 100 % (transactionnel
et masse), garder `p=quarantine` puis passer à :

```text
v=DMARC1; p=reject; sp=reject; rua=mailto:admin@qoe.fi; adkim=r; aspf=r; fo=1
```

Ne jamais sauter directement à `p=reject` sans DKIM publié et vérifié : un
enregistrement manquant (DKIM ou Return-Path) ferait rejeter les e-mails
légitimes.

### 3.4 Ce qu'il faut vérifier dans le dashboard Resend

- Les deux domaines `qoe.fi` et `send.qoe.fi` sont **Verified** (SPF + DKIM
  verts).
- Clé API créée avec droit d'envoi → `RESEND_API_KEY`.
- **Webhook** créé vers `https://api.qoe.fi/internal/events/resend-webhook`,
  événements cochés : `email.bounced`, `email.complained`,
  `email.delivery_delayed`, `email.delivered`. Copier le **signing secret**
  (`whsec_...`) → `RESEND_WEBHOOK_SECRET`. Le webhook n'utilise pas
  `QOE_INTERNAL_SECRET` : il est authentifié par la signature Svix.
- L'API doit être joignable publiquement sur `api.qoe.fi` (route
  `/internal/events/resend-webhook`, déjà déclarée dans le routeur et la
  surface d'API).

---

## 4. Variante auto-hébergée : Stalwart sur le VPS (état réel au 2026-12-26)

**La configuration Stalwart n'est pas dans le dépôt** : aucun fichier de
configuration Stalwart, aucun service `stalwart` dans `docker-compose.yml`.
Stalwart tourne sur l'hôte du VPS (`/etc/stalwart/stalwart.env`, UI admin
proxée par Caddy sur `mail.admin.qoe.fi` → `127.0.0.1:28080`). Le dépôt ne fixe
donc **aucun sélecteur DKIM** ; seul l'ancien plan de déploiement (fichier
retiré) prévoyait `default._domainkey.qoe.fi`.

### 4.1 Enregistrements réellement publiés

Relevé du 2026-12-30 :

| Enregistrement                      | Valeur réelle                                                                                        | Statut                                |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------- |
| `PTR` de l'IP du VPS                | `mail.qoe.fi`                                                                                        | ✅ publié                             |
| `MX qoe.fi`                         | `10 mail.qoe.fi`                                                                                     | ✅ publié                             |
| `TXT qoe.fi` (SPF)                  | `v=spf1 mx a:mail.qoe.fi ~all`                                                                       | ✅ publié (couvre le VPS)             |
| `TXT _dmarc.qoe.fi`                 | `v=DMARC1; p=quarantine; rua=mailto:admin@qoe.fi`                                                    | ✅ publié                             |
| `TXT v1-rsa-20260831._domainkey.qoe.fi` | `v=DKIM1; k=rsa; h=sha256; p=MIIBIjAN…IDAQAB` (clé publique Stalwart) | ✅ publié (vérifié 2026-12-26) |
| `TXT v1-ed25519-20260831._domainkey.qoe.fi` | `v=DKIM1; k=ed25519; h=sha256; p=OQFISSHTUori5sA6LBGcrJvyJVe2GxyKHI9hsvCPbAg=` | ✅ publié (vérifié 2026-12-26) |
| `TXT default._domainkey.qoe.fi` | absent | ⚪ inutile (aucun sélecteur `default`) |
| `MX send.qoe.fi`                    | `10 mail.qoe.fi`                                                                                     | ✅ publié (2026-12-30)                |
| `TXT send.qoe.fi` (SPF)             | `v=spf1 a:mail.qoe.fi ~all`                                                                          | ✅ publié (2026-12-30)                |
| `TXT _dmarc.send.qoe.fi`            | `v=DMARC1; p=quarantine; rua=mailto:admin@qoe.fi; adkim=r; aspf=r`                                   | ✅ publié (2026-12-30)                |
| `TXT <selecteur>._domainkey.send.qoe.fi` | même paire DKIM que `qoe.fi` (`v1-rsa-20260831`, `v1-ed25519-20260831`)                         | ✅ publié (2026-12-30)                |
| Stalwart domaine `send.qoe.fi`      | `catchAllAddress = relay@qoe.fi` ; le compte de soumission `relay@qoe.fi` envoie depuis tout `@send.qoe.fi` | ✅ en place                           |

Conséquence : MX, SPF, DMARC, PTR et DKIM sont en place sur `qoe.fi` et
`send.qoe.fi`. Les envois réels du 2026-12-30 portent SPF PASS (enveloppe
`bounce@send.qoe.fi`), deux `DKIM-Signature` `d=send.qoe.fi` (RSA 2048 +
Ed25519) en PASS et DMARC PASS (`p=quarantine`). Mail-tester : 10/10.

### 4.2 DKIM (action principale)

Le sélecteur et la clé publique se lisent dans Stalwart (UI
`https://mail.admin.qoe.fi` → Domaines → `qoe.fi` → signatures DKIM, ou
`x:Signature/get` via JMAP). Aucune valeur n'est versionnée dans le dépôt.
Créer le TXT **exact** affiché par Stalwart :

| Type | Nom                             | Valeur                                                       |
| ---- | ------------------------------- | ------------------------------------------------------------ |
| TXT  | `<selecteur>._domainkey.qoe.fi` | `v=DKIM1; k=rsa; p=<clé publique>` (copier la valeur exacte) |

État au 2026-12-26 : deux signatures DKIM existent déjà dans Stalwart pour
`qoe.fi` (sélecteurs `v1-rsa-20260831` et `v1-ed25519-20260831`, toutes deux
`stage=active`) et sont réutilisées. Leurs TXT sont publiés :

```
v1-rsa-20260831._domainkey.qoe.fi     TXT  "v=DKIM1; k=rsa; h=sha256; p=MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA1Jgc5Gkce4+OA++UbKMMjTF6QnC93M22xmZrh+hNI7to3yCyfctKn5mGjxF/PiY3FgJdEuo9aVOFZR5iNP1lkEQ7y+L4qER3NX6SGV4OPFdkKOa8x2Jjqo5SWr8AqnYTshYfMyO7Odn/1c+gbSkDVmjolcstE645ot3FfDEi43okgFR/QeVH5yQQmUmfbSIvvFYImdRiMIzFr77SiQntWZgzSoGZAiZAMyGdlTrV8xAqyd7Tf3WxYZjh7+fFzc2qEzO7EsxbCTIlkY+s6vwNsaJT1gYyfFjUFCzJeI3g3ItqBR4mMhXtpev69t1mxpLw8OlHoHjHg9ycmSlaLGSlGwIDAQAB"
v1-ed25519-20260831._domainkey.qoe.fi TXT  "v=DKIM1; k=ed25519; h=sha256; p=OQFISSHTUori5sA6LBGcrJvyJVe2GxyKHI9hsvCPbAg="
```

Aucun sélecteur `default` n'est utilisé. Vérifier dans un e-mail réel que
`DKIM: PASS` avec `d=qoe.fi`.

### 4.3 SPF, DMARC et boîtes

- **SPF** : conserver l'unique TXT déjà publié
  `v=spf1 mx a:mail.qoe.fi ~all` (ne pas ajouter un second TXT `v=spf1` ni le
  remplacer par une IP en dur). Si un relais (Resend, etc.) est ajouté plus tard,
  fusionner son `include:` dans cette même ligne (maximum 10 recherches DNS).
- **DMARC** : conserver le TXT déjà publié
  `v=DMARC1; p=quarantine; rua=mailto:admin@qoe.fi`. Ne pas le rétrograder en
  `p=none` ; passer à `p=reject; sp=reject` seulement après plusieurs semaines
  de DKIM et SPF alignés à 100 %.
- **`admin@qoe.fi`** : destinataire `rua` du DMARC publié et compte superadmin
  créé par le seed applicatif (`apps/api/internal/seed/seed.go`). Le seed crée
  une ligne `User`, pas une boîte mail. État Stalwart au 2026-12-26 : le compte
  `admin` (`admin@qoe.fi`, rôle Admin) existe, et les alias `support@qoe.fi`
  (`EMAIL_REPLY_TO` par défaut) et `bounce@qoe.fi` (`EMAIL_BOUNCE_FROM`) ont
  été ajoutés sur ce compte. Les destinataires `support@` et `bounce@` sont
  donc désormais lus dans la boîte `admin@qoe.fi`. L'alias
  `unsubscribe@qoe.fi` (adresse de secours `mailto:` du `List-Unsubscribe`)
  est aussi un alias sur `admin@qoe.fi` (comme `support@`, `bounce@`) ; le
  compte `relay@qoe.fi` porte les alias `noreply@qoe.fi`, `news@send.qoe.fi`
  et `bounce@send.qoe.fi`. Aucun enregistrement DNS supplémentaire n'est requis
  pour ces alias.

### 4.4 Webhook `mail-events`

Le dépôt **ne déclare pas** de webhook Stalwart (aucune configuration Stalwart
versionnée). Ce qui est fixé par le dépôt (et accepté par l'API aujourd'hui,
lot natif Stalwart compris) :

- route API : `POST /internal/events/mail-events`
  (`apps/api/internal/modules/events/handler.go`) ;
- en-tête : `x-qoe-internal-secret`, comparé en temps constant à
  `QOE_INTERNAL_SECRET` (`docker-compose.yml` transmet la variable au service
  `api` depuis `.env.docker` ; à définir dans `/var/www/qoe.fi/.env.docker`) ;
- corps attendu : **un objet JSON plat par requête**,
  `{"event":"…","email":"…","recipient":"…","publisherId":"…","source":"…","diagnostic":"…"}`
  (`email` ou `recipient` requis). Événements acceptés : `hard_bounce` /
  `bounce` / `permanent_bounce`, `complaint` / `spam_complaint` / `fbl`,
  `unsubscribe`, `soft_bounce`, `delivered`, `deferred` (acquitté sans
  écriture).

État au 2026-12-30 : le webhook est **déclaré et activé** dans Stalwart
(`x:WebHook` id `jv9jpemuacaa`) : `url =
https://api.qoe.fi/internal/events/mail-events`, authentification par en-tête
`x-qoe-internal-secret`, `eventsPolicy = include`, `events =
{"delivery.delivered", "delivery.failed", "delivery.dsn-perm-fail"}`. La
valeur du secret reste hors dépôt (`/etc/stalwart/stalwart.env` côté VPS,
`QOE_INTERNAL_SECRET` dans `.env.docker`). Procédure de recréation :
`docs/EMAIL-INFRA-PLAYBOOK.md` §11.1.

> ✅ **Format du lot** : l'API accepte le lot natif Stalwart
> `{"events":[{"id":"…","createdAt":"…","type":"delivery.delivered","data":{"to":"…","details":"…"}}]}`
> en plus de l'objet plat historique : aucun relais de traduction n'est
> nécessaire. `delivery.delivered` est enregistré comme `delivered`,
> `delivery.dsn-perm-fail` (ou un `delivery.failed` permanent/5xx) comme rebond
> dur global (`EmailSuppression`), `delivery.failed` transitoire comme rebond
> mou. Les plaintes (FBL) et désinscriptions ne sont pas des événements natifs
> Stalwart : les désinscriptions arrivent par la route signée, les plaintes
> restent à brancher (pas de parseur ARF dans le dépôt).

### 4.5 Autres réglages Stalwart

1. **Enveloppe** : définir `EMAIL_BOUNCE_FROM=bounce@qoe.fi` si le relais
   accepte une enveloppe différente du `From` (créer la boîte ou l'alias
   `bounce@qoe.fi`). Vide = l'enveloppe prend l'adresse du `From`.
2. **Envois de masse** : `EMAIL_BULK_FROM=news@send.qoe.fi` et
   `EMAIL_BOUNCE_FROM=bounce@send.qoe.fi` sont actifs ; `send.qoe.fi` porte
   MX, SPF, DKIM et DMARC. Chaque publication utilise en plus son adresse fixe
   `p-xxxx@send.qoe.fi`.
4. **Démarrage à froid d'une adresse de publication** : `p-xxxx@send.qoe.fi`
   est inconnue du filtre du destinataire au premier message. Envoyer un seul
   message réel (pas de doublon ni de sujet « test »), avec HTML + texte et
   lien de désinscription, et demander au destinataire d'ajouter l'expéditeur
   à ses contacts s'il tombe en indésirable : c'est le filtre du destinataire
   qui décide, pas l'authentification.
3. **Préchauffage** : même progression qu'en section 5 ; Stalwart doit avoir
   une IP propre (pas de liste noire) : vérifier sur MXToolbox / Google
   Postmaster Tools.

---

## 5. Pré lacunes : préchauffage et discipline d'envoi

Un nouveau sous-domaine `send.qoe.fi` n'a aucune réputation : il faut monter en
volume progressivement.

| Période   | Volume indicatif d'envois de masse           | Réglage                                         |
| --------- | -------------------------------------------- | ----------------------------------------------- |
| Jours 1–3 | 50–100 / jour au total                       | `NEWSLETTER_RATE_PER_MINUTE=5` (ou publier peu) |
| Jours 4–7 | 200–500 / jour                               | `NEWSLETTER_RATE_PER_MINUTE=10`                 |
| Semaine 2 | 1 000–2 000 / jour                           | `NEWSLETTER_RATE_PER_MINUTE=15–20`              |
| Semaine 3 | doubler progressivement jusqu'au volume réel | `NEWSLETTER_RATE_PER_MINUTE=30` (défaut)        |

- Le code applique déjà : cooldown de 2 h par publication entre deux envois de
  masse, lots max 200, temporisation entre chaque message, dédup par
  destinataire.
- Seuils de surveillance : rebonds durs **< 2 %**, plaintes **< 0,1 %** (viser
  < 0,05 %), au-delà baisser le rythme et purger les inactifs.
- Ne jamais importer une liste achetée : seuls les abonnés confirmés
  (`confirmedAt` non nul) et non supprimés sont matérialisés.
- Le transactionnel (`qoe.fi`) n'a pas besoin d'être bridé par le préchauffage
  du sous-domaine de masse, mais le volume doit rester régulier (pas de rafale
  artificielle).

---

## 6. Vérifications après mise en place

### DNS

```bash
# Stalwart actif (qoe.fi)
dig +short MX qoe.fi
dig +short TXT qoe.fi
dig +short TXT _dmarc.qoe.fi
dig +short TXT default._domainkey.qoe.fi   # remplacer default par le sélecteur lu dans Stalwart
dig -x <IP_DU_VPS> +short                  # doit renvoyer mail.qoe.fi.
# Resend / send.qoe.fi (seulement si ce scénario est activé)
dig +short TXT resend._domainkey.qoe.fi
dig +short TXT resend._domainkey.send.qoe.fi
dig +short TXT _dmarc.send.qoe.fi
dig +short MX send.qoe.fi
dig +short TXT send.qoe.fi
dig +short MX send.send.qoe.fi
dig +short TXT send.send.qoe.fi
```

Attendu : un seul TXT SPF par nom (`v=spf1 mx a:mail.qoe.fi ~all` sur
`qoe.fi`), DMARC `v=DMARC1` avec `rua=mailto:admin@qoe.fi`, clé `p=` non vide
pour le DKIM sous le sélecteur réellement configuré dans Stalwart. (`dig` peut
mettre en cache : TTL habituel 300–3600 s.)

### Envoi réel

1. Depuis le studio, envoyer un e-mail de test puis une newsletter à une
   adresse Gmail/Outlook contrôlée.
2. Gmail → « Afficher l'original » : `SPF: PASS`, `DKIM: PASS` (avec
   `d=qoe.fi` pour le transactionnel, `d=send.qoe.fi` pour la masse),
   `DMARC: PASS`. Vérifier `Reply-To: support@qoe.fi`,
   `List-Unsubscribe` + `List-Unsubscribe-Post` (newsletter),
   `List-Id: <p-xxxx.send.qoe.fi>`, `Precedence: bulk` (masse),
   `Auto-Submitted: auto-generated`, l'absence de `X-Mailer`, et la présence
   d'une partie `text/plain`.
3. Resend (si utilisé) → Logs : statut `delivered`, aucune erreur ; onglet
   Webhooks : les événements arrivent en `200`. Stalwart : vérifier dans les
   logs que le webhook `mail-events` répond `200` (après pose du relais décrit
   §4.4).
4. Tester un rebond dur avec une adresse inexistante (`user@domaine-invalide.test`)
   → l'adresse doit apparaître dans `EmailSuppression` (raison `hard_bounce`)
   après réception du webhook (Resend ou relais Stalwart), et les envois
   suivants doivent la sauter.
5. Optionnel : Google Postmaster Tools (ajouter `qoe.fi` et `send.qoe.fi`) pour
   suivre réputation, plaintes et taux de rebonds.

### Envoi réel local (sans production)

```bash
pnpm mail:dev                                   # terminal 1 : puits SMTP 127.0.0.1:1025
pnpm email:test -- --to=moi@example.com         # terminal 2 : bienvenue + notification
pnpm email:test -- --to=moi@example.com --kind=welcome
```

Avec `pnpm mail:dev`, les deux messages sont capturés dans
`.mail-outbox/*.eml` (lisibles par Mail.app/Thunderbird). L’outil lit
uniquement l’environnement du shell, sans base, file ni API ; il refuse
`EMAIL_PROVIDER=resend` ou un `SMTP_HOST` non loopback sauf
`EMAIL_TEST_ALLOW_REMOTE=1` explicite.

### Base et code

```bash
pnpm test:db:migrate          # applique les migrations en attente
pnpm email:preview            # 23 aperçus locaux dans .mail-preview/index.html
cd apps/api && go test -p 1 ./internal/comms ./internal/modules/events \
  ./internal/modules/articles ./internal/modules/newsletters ./internal/workers \
  ./internal/modules/admin ./cmd/email-preview ./cmd/email-test-send
cd apps/api && go test ./cmd/server -run 'TestAPISurface|TestSecurityAudit'
```

---

## 7. Limites connues et points laissés pour plus tard

- **Inactifs** : la politique repose sur les signaux disponibles (compte,
  lecture, clic de désinscription/maintien) et non sur l'ouverture ; un
  abonné sans compte qui ne clique jamais sera rappelé puis mis en pause,
  même s'il lit ses e-mails. La réactivation admin et le bouton « Rester
  abonné·e » permettent de rattraper le cas.
- **Suivi des clics** : seuls les liens du corps des newsletters et des
  parutions d'articles passent par le redirecteur interne (comptage par lien
  et par e-mail, sans IP ni user-agent, liens de désinscription/confirmation
  exclus). Pas de pixel d'ouverture, pas de filtrage des préchargements de
  liens, pas d'attribution revenu : détail et reste dans
  `docs/EMAIL-TRACKING.md`.
- **Modèles GoTrue** : `docker/gotrue-templates/` n'est actif que si
  GoTrue/Supabase pointe vers ces fichiers (blocs `[auth.email.template.*]`
  commentés par défaut dans `supabase/config.toml`). Les 12 gabarits sont
  fournis, y compris `invite` et `password_changed` ; la notification de
  changement de mot de passe reste un modèle interne GoTrue
  (`password_changed_notification`) à activer explicitement par
  `GOTRUE_MAILER_NOTIFICATIONS_PASSWORD_CHANGED_ENABLED=true` et les variables
  `GOTRUE_MAILER_TEMPLATES_PASSWORD_CHANGED_NOTIFICATION` /
  `..._SUBJECTS_PASSWORD_CHANGED_NOTIFICATION`.
- **E-mails Stripe** : les reçus et notifications de paiement restent émis par
  Stripe, hors modèles qoe.fi.
- **E-mail de test du studio** : utilise le fournisseur configuré et les
  valeurs par défaut (`Reply-To`, en-têtes) ; il n'a pas de désinscription
  (message de test initié par le créateur).
- **DNS réels et VPS** : non touchés. Les actions restantes (TXT DKIM, boîtes
  `admin@qoe.fi` / `support@qoe.fi`, webhook Stalwart) sont à appliquer par
  Mehmoud chez l'hébergeur DNS et sur le VPS.
- **Stalwart hors dépôt** : sa configuration (sélecteur DKIM, webhook) vit sur
  le VPS et n'est pas versionnée ; le dépôt ne peut donc pas garantir le
  sélecteur DKIM. L'écart de format entre le webhook natif Stalwart et
  `POST /internal/events/mail-events` est décrit §4.4.
- **Santé e-mail** : les taux portent sur les événements de délivrabilité
  reçus des webhooks (Resend/Stalwart) ; sans webhook configuré, les rebonds et
  plaintes restent à zéro. Les rebonds mous sont comptés comme les rebonds durs
  dans le taux affiché.

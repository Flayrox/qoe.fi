# Délivrabilité des e-mails qoefi

Ce document décrit l'état du code, les garanties de délivrabilité, les
enregistrements DNS à créer chez l'hébergeur et les réglages à faire chez le
fournisseur d'e-mail. **Aucune action DNS ou serveur de production n'est faite
par le dépôt** : tout ce qui est chez l'hébergeur est listé ici, prêt à copier.

Dernière mise à jour : 2026-12-25 (migrations `00113_email_deliverability.sql`,
`00114_notification_email_master.sql`, `00115_newsletter_inactivity.sql`,
`00119_email_tracking.sql`).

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
  désinscriptions.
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
    `Return-Path` (ex. `bounce@send.qoe.fi`).
  - `Message-ID` utilise le domaine de l'expéditeur (`@send.qoe.fi` pour une
    newsletter, `@qoe.fi` pour le transactionnel).
  - `Auto-Submitted: auto-generated` sur tous les envois automatiques.
  - `List-Id` ajouté aux newsletters et releases d'articles.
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

| Variable                        | Valeur recommandée                           | Rôle                                                                                                      |
| ------------------------------- | -------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `EMAIL_PROVIDER`                | `resend` (ou `smtp` pour Stalwart)           | Transport actif.                                                                                          |
| `RESEND_API_KEY`                | clé API Resend (envoi)                       | Authentifie l'API Resend.                                                                                 |
| `EMAIL_FROM`                    | `noreply@qoe.fi`                             | Expéditeur des messages transactionnels.                                                                  |
| `EMAIL_BULK_FROM`               | `news@send.qoe.fi`                           | Expéditeur des newsletters / releases / imports / campagnes (repli `EMAIL_FROM`).                         |
| `EMAIL_REPLY_TO`                | `support@qoe.fi`                             | Adresse de réponse par défaut (défaut du code).                                                           |
| `EMAIL_BOUNCE_FROM`             | `bounce@send.qoe.fi` (optionnel, SMTP)       | Enveloppe `Return-Path` / `MAIL FROM`.                                                                    |
| `RESEND_WEBHOOK_SECRET`         | `whsec_...` (dashboard Resend)               | Vérifie la signature Svix du webhook.                                                                     |
| `NEWSLETTER_UNSUB_SECRET`       | secret aléatoire ≥ 32 caractères             | Signe les liens de désinscription et de confirmation (exigé au démarrage si `EMAIL_PROVIDER` est défini). |
| `NEWSLETTER_RATE_PER_MINUTE`    | `30` (défaut) ; `10` pendant le préchauffage | Débit des envois de masse.                                                                                |
| `QOE_INTERNAL_SECRET`           | secret aléatoire                             | Protège `/internal/events/mail-events` (Stalwart).                                                        |
| `NOTIFICATION_DELIVERY_ENABLED` | `true`                                       | Active le drain de la boîte d'envoi des notifications.                                                    |

`EMAIL_REPLY_TO` doit être une boîte réelle : les réponses des lecteurs y
arrivent. Créer `support@qoe.fi` (ou une redirection vers la boîte support).

---

## 3. DNS — scénario recommandé : Resend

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

Phase 1 — observation, **à créer tout de suite** :

| Type | Nom                  | Valeur                                                             |
| ---- | -------------------- | ------------------------------------------------------------------ |
| TXT  | `_dmarc.qoe.fi`      | `v=DMARC1; p=none; rua=mailto:dmarc@qoe.fi; adkim=r; aspf=r; fo=1` |
| TXT  | `_dmarc.send.qoe.fi` | `v=DMARC1; p=none; rua=mailto:dmarc@qoe.fi; adkim=r; aspf=r; fo=1` |

La boîte (ou l'alias) `dmarc@qoe.fi` doit exister pour recevoir les rapports
`rua`. Sans `_dmarc.send.qoe.fi`, les messages de `send.qoe.fi` retombent sur la
politique du domaine organisationnel `qoe.fi`.

Phase 2 — après 2 à 4 semaines de rapports montrant SPF et DKIM alignés à
100 % (transactionnel et masse) :

```text
v=DMARC1; p=quarantine; pct=25; rua=mailto:dmarc@qoe.fi; adkim=r; aspf=r; fo=1
```

puis `pct=100`. Phase 3 quand la quarantaine est propre (aucun faux positif
signalé) :

```text
v=DMARC1; p=reject; sp=reject; rua=mailto:dmarc@qoe.fi; adkim=r; aspf=r; fo=1
```

Ne jamais sauter directement à `p=reject` sans période d'observation : un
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

## 4. Variante auto-hébergée : Stalwart sur le VPS

Si `EMAIL_PROVIDER=smtp` avec Stalwart local :

1. **DNS de `mail.qoe.fi`** : enregistrement `A` (et `AAAA` si IPv6) vers
   l'IP publique du VPS ; `PTR` (reverse DNS) de l'IP → `mail.qoe.fi` chez
   Hetzner (obligatoire pour Gmail/Outlook).
2. **SPF** : sur `qoe.fi`, un seul TXT
   `v=spf1 ip4:116.203.158.47 -all` (remplacer par l'IP egress réelle vérifiée
   avec `curl -4 ifconfig.me` sur le VPS ; ajouter `include:` d'un éventuel
   relais, jamais deux TXT `v=spf1`).
   Sur `send.qoe.fi` : `v=spf1 ip4:116.203.158.47 -all`.
3. **DKIM** : générer la clé dans Stalwart pour `qoe.fi` et `send.qoe.fi`,
   puis créer les TXT `<selecteur>._domainkey.qoe.fi` et
   `<selecteur>._domainkey.send.qoe.fi` avec la clé publique fournie
   (`v=DKIM1; k=rsa; p=...`).
4. **DMARC** : mêmes enregistrements `_dmarc.qoe.fi` et `_dmarc.send.qoe.fi`
   que ci-dessus (phase progressive identique).
5. **Webhook Stalwart** : pointer les bounces/plaintes vers
   `https://api.qoe.fi/internal/events/mail-events` avec l'en-tête
   `x-qoe-internal-secret: $QOE_INTERNAL_SECRET` (événements `hard_bounce`,
   `soft_bounce`, `complaint`, `unsubscribe`, `delivered`).
6. **Enveloppe** : définir `EMAIL_BOUNCE_FROM=bounce@send.qoe.fi` si le relais
   accepte une enveloppe différente du `From` (adresse à créer ou alias
   catch-all sur le domaine).
7. **Préchauffage** : même progression qu'en section 6 ; Stalwart doit avoir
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
dig +short TXT resend._domainkey.qoe.fi
dig +short TXT resend._domainkey.send.qoe.fi
dig +short TXT _dmarc.qoe.fi
dig +short TXT _dmarc.send.qoe.fi
dig +short MX send.qoe.fi
dig +short TXT send.qoe.fi
dig +short MX send.send.qoe.fi
dig +short TXT send.send.qoe.fi
```

Attendu : clé `p=` non vide pour chaque DKIM, un seul TXT SPF par nom, DMARC
`v=DMARC1` avec `rua=mailto:dmarc@qoe.fi`. (`dig` peut mettre en cache : TTL
habituel 300–3600 s.)

### Envoi réel

1. Depuis le studio, envoyer un e-mail de test puis une newsletter à une
   adresse Gmail/Outlook contrôlée.
2. Gmail → « Afficher l'original » : `SPF: PASS`, `DKIM: PASS` (avec
   `d=qoe.fi` pour le transactionnel, `d=send.qoe.fi` pour la masse),
   `DMARC: PASS`. Vérifier `Reply-To: support@qoe.fi`,
   `List-Unsubscribe` + `List-Unsubscribe-Post` (newsletter),
   `Precedence: bulk` (masse), `Auto-Submitted: auto-generated`, et la présence
   d'une partie `text/plain`.
3. Resend → Logs : statut `delivered`, aucune erreur ; onglet Webhooks : les
   événements arrivent en `200`.
4. Tester un rebond dur avec une adresse inexistante (`user@domaine-invalide.test`)
   → l'adresse doit apparaître dans `EmailSuppression` (raison `hard_bounce`)
   après réception du webhook, et les envois suivants doivent la sauter.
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
- **DNS réels et VPS** : non touchés. Toute la section 3/4 est à appliquer
  par Mehmoud chez le registrar et dans Resend/Stalwart.
- **Santé e-mail** : les taux portent sur les événements de délivrabilité
  reçus des webhooks (Resend/Stalwart) ; sans webhook configuré, les rebonds et
  plaintes restent à zéro. Les rebonds mous sont comptés comme les rebonds durs
  dans le taux affiché.

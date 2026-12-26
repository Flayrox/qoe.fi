# Administration e-mail — garde-fous

Documentation des réglages et gestes de modération e-mail livrés par la migration
`00123_email_guardrails.sql`. Les réglages vivent en base (`EmailPolicySetting`),
pas dans le code : l'admin les change sans redéploiement.

## 1. Accès et preuve forte

| Route | Capacité | Niveau |
| --- | --- | --- |
| `GET /v1/admin/email/publishers` | `admin.deliveries.read` | N0 |
| `PATCH /v1/admin/email/publishers/{id}` | `admin.campaigns.write` | N2 |
| `GET /v1/admin/email/issues/pending` | `admin.deliveries.read` | N0 |
| `POST /v1/admin/email/issues/{id}/review` | `admin.campaigns.write` | N2 |
| `POST /v1/admin/email/exclusions` | `admin.subscriptions.write` | N2 |
| `GET /v1/admin/email/moderation-log` | `admin.deliveries.read` | N0 |
| `GET /v1/admin/email/policy` | `admin.deliveries.read` | N0 |
| `PUT /v1/admin/email/policy` | `admin.config.write` | N2 |
| `POST /v1/admin/email/retry-failed` | `admin.deliveries.retry` | N0 (exploitation) |

N2 = preuve forte récente (2FA / step-up). Les routes de modération sont pour
l'instant **API-only** (classées dans `apps/admin/src/lib/admin-coverage.ts`) :
l'écran de console reste à construire.

## 2. Gestes de modération

- **Couper les envois d'une publication** : `PATCH /v1/admin/email/publishers/{id}`
  avec `{"sendDisabled": true}`. Les campagnes sont refusées, les mails de compte
  (confirmation, réinitialisation, notification) ne sont jamais coupés par ce
  bouton.
- **Suspendre une publication** : `{"suspended": true}` (motif obligatoire dans
  le journal). Refuse les envois et les imports.
- **Valider la première newsletter** : `GET /v1/admin/email/issues/pending` puis
  `POST /v1/admin/email/issues/{id}/review` avec
  `{"decision":"approve"|"reject","note":"..."}`. Tant qu'une publication n'a
  jamais eu de newsletter approuvée, chaque nouvelle newsletter est remise en
  `reviewStatus = pending` et ne peut pas être envoyée. Le refus exige un motif.
  Quand `requireFirstNewsletterReview` est désactivé, la revue n'est plus
  imposée (toutes les publications) ; on pourra plus tard marquer des
  publications de confiance (`trusted`).
- **Plafonds par publication** : `{"dailyCap": 500, "campaignCap": 2000}`
  (0 ou `null` = barème automatique). Voir §3.
- **Liste d'exclusion globale** : `POST /v1/admin/email/exclusions` avec
  `{"email":"...","reason":"complaint|manual|..."}`. Elle bloque tout envoi vers
  l'adresse (les suppressions par publication existent déjà via
  `email-health/suppressions`).
- **Plaintes et rebonds par publication** : `GET /v1/admin/email/publishers`
  renvoie `delivered`, `complaints`, `hardBounces`, `complaintRate`, `bounceRate`.
- **Journal des décisions** : `GET /v1/admin/email/moderation-log` (table
  `EmailModerationLog`, écrite aussi dans l'audit admin).

## 3. Barème des plafonds (par défaut, modifiable)

Barème : `EmailPolicySetting` clé `caps`. Valeurs par défaut :

| Palier | Condition | Plafond / jour | Plafond / campagne |
| --- | --- | --- | --- |
| Nouveau | compte < 7 jours | 100 | 300 |
| Établi | ≥ 7 jours et ≥ 100 envois réussis | 500 | 2 000 |
| Confirmé | ≥ 30 jours, ≥ 1 000 envois réussis, taux de plaintes/rebonds < 2 % | 2 000 | 10 000 |
| Premium | ≥ 90 jours, ≥ 5 000 envois réussis, taux < 0,5 % | 10 000 | 50 000 |

Règles :
- la campagne dépasse le plafond → refus explicite (on ne tronque pas en
  silence) ;
- le plafond / jour est contrôlé à l'envoi et par le worker (`NewsletterSender`) ;
- un compte payant (Pro/Plus) ne change rien aux plafonds : pas de passe-droit ;
- une campagne plus grosse que le plafond est refusée, même pour un compte payant.

## 4. Noms interdits

Réglage : `EmailPolicySetting` clé `forbiddenNames` (liste JSON).
Défaut : mots de la plateforme (`qoefi`, `qoe`, `admin`, `support`, `moderation`,
`billing`, `security`, `noreply`, `no-reply`) + médias/marques connus (`TF1`,
`France 2`, `Le Monde`, `Le Figaro`, `Libération`, `Mediapart`, `BFM TV`,
`L'Équipe`, `Canard Enchaîné`, etc.). La comparaison ignore casse, accents,
espaces et ponctuation. Les noms courts (< 4 caractères) ne bloquent que le nom
exact. Les noms sont contrôlés à la création/modification de la publication et à
l'envoi d'une newsletter. Il n'existe pas encore de liste d'insultes : à ajouter
dans le réglage `forbiddenNames`.

## 5. File d'attente, pannes et relance

- Mails **de compte** (confirmation, reset, notification) : file séparée et
  prioritaire, jamais bloquée par les campagnes ni par le bouton stop d'une
  publication. Voir `internal/queue/email.go`.
- Erreur SMTP **transitoire** (5xx réseau, timeout, 421/450/451/452) : la
  livraison repasse en `PENDING` avec `nextAttemptAt` et n'est **pas** marquée en
  échec. Le worker la reprend (`internal/workers/newsletter.go`, `retry.go`).
- Erreur **définitive** (550 permanent, adresse invalide) : `FAILED`.
- Relance manuelle : `POST /v1/admin/email/retry-failed` (corps optionnel
  `{"publisherId":"..."}`). Remet en file les livraisons `FAILED` récentes.
- Si l'API tombe : l'en-tête `List-Unsubscribe` porte l'URL signée **et** une
  adresse de secours `mailto:unsubscribe@qoe.fi` (boîte à traiter côté support).

## 6. Rebonds, plaintes et alerte webhook

- Webhook Stalwart : à configurer vers `POST /v1/events/mail` avec le secret
  `QOE_MAIL_EVENTS_SECRET`. L'API accepte aussi le format
  `{"events":[...]}` (relais).
- Alerte : `GET /v1/admin/email-health` renvoie `lastEventAt`, `eventsStale` et
  `webhookStaleHours` (réglage `webhookStaleHours`, défaut 24 h). `eventsStale`
  passe à `true` si aucun événement n'arrive depuis plus de N heures.
- Reply-To payant : enregistrer un `replyTo` dans les réglages e-mail vérifie que
  l'adresse appartient au créateur (adresse du compte, même domaine, ou domaine
  personnalisé de la publication). Sinon refus 400.

## 7. Consentement, conservation et export

- Preuve de consentement sur `Subscriber` : `consentAt`, `consentSource`,
  `consentIpHash` (IP jamais en clair), `consentUserAgent`, `consentTextVersion`.
  L'abonnement par un compte connecté enregistre `account_verified`.
- Double opt-in : tout abonnement sans compte connecté exige la confirmation par
  e-mail. Un compte connecté qui s'abonne explicitement (`POST
  /v1/newsletters/subscribe-self`) est confirmé immédiatement. Un compte
  payant/gratuit ne change rien : un créateur non payant ne peut pas abonner de
  force.
- Conservation : `EmailPolicySetting` clé `retention`. Défaut : traces e-mail
  (destinataires, liens suivis, clics, événements de délivrabilité) **24 mois**,
  notifications **90 jours**. Registre et purge dans l'admin (`retention.go`).
- DSAR : l'export de compte inclut les preuves de consentement.
- Un créateur qui quitte qoefi ne peut pas exporter ses abonnés ; seul le support
  traite une demande conforme (modèle dans le centre d'aide).

## 8. Import d'abonnés

L'import n'est jamais automatique. Le créateur envoie une demande au staff ; le
staff décide (`admin/import`), puis les contacts reçoivent un e-mail de
reconfirmation avant tout abonnement (table `SubscriberImportReconfirmRequest`).

## 9. Centre d'aide et logo

- Textes lecteur, règles créateur, modèles support et FAQ RGPD : page
  `https://hi.qoe.fi/support` (`apps/hi/src/app/support`), contenu statique
  `help-faq.ts` surchargeable par la console staff.
- Logo : dans le corps des mails uniquement pour l'instant, pas de BIMI payant.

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

N2 = preuve forte récente (2FA / step-up). Ces routes sont portées par l'écran
**`/admin/email-moderation`** (« Modération e-mail », dans la navigation de la
console pour les porteurs de `admin.deliveries.read`) : publications et
plafonds, file de revue des premières newsletters, liste d'exclusion, réglages
globaux, relance des livraisons en échec et journal des décisions. Lecture
seule quand la capacité d'acte manque ; une lecture impossible est dite, jamais
remplacée par des zéros.

## 2. Gestes de modération

- **Couper les envois d'une publication** : `PATCH /v1/admin/email/publishers/{id}`
  avec `{"bulkEnabled": false, "reason": "..."}` (bouton « Couper les envois »
  de l'écran). Les campagnes sont refusées, les mails de compte (confirmation,
  réinitialisation, notification) ne sont jamais coupés par ce bouton.
- **Suspendre une publication** : `{"suspended": true, "suspendedReason": "...",
  "reason": "..."}` (motif obligatoire dans le journal). Refuse les envois et les
  imports.
- **Valider la première newsletter** : `GET /v1/admin/email/issues/pending` puis
  `POST /v1/admin/email/issues/{id}/review` avec
  `{"approve": true|false, "note": "..."}`. Tant qu'une publication n'a
  jamais eu de newsletter approuvée, chaque nouvelle newsletter est remise en
  `reviewStatus = pending` et ne peut pas être envoyée. Le refus exige un motif.
  Quand `requireFirstNewsletterReview` est désactivé, la revue n'est plus
  imposée (toutes les publications) ; on pourra plus tard marquer des
  publications de confiance (`trusted`).
- **Plafonds par publication** : `{"dailyCapOverride": 500,
  "campaignCapOverride": 2000}` (`0` = efface la surcharge, retour au barème
  automatique). Voir §3.
- **Liste d'exclusion globale** : `POST /v1/admin/email/exclusions` avec
  `{"email":"...","scope":"global|publisher","publisherId":"...","reason":"..."}`
  (motif libre, par défaut « exclusion staff »). Elle bloque tout envoi vers
  l'adresse (les suppressions par publication existent déjà via
  `email-health/suppressions`).
- **Relance des livraisons en échec** : `POST /v1/admin/email/retry-failed`
  (corps optionnel `{"publisherId":"..."}`), bouton « Relancer les livraisons
  en échec » de l'écran.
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

Ces chiffres sont ceux de `DefaultCaps` (`internal/emailpolicy/policy.go`),
modifiables dans l'écran (`EmailPolicySetting` clé `caps`). Un palier ne
s'applique que si l'âge ET les envois réussis ET le taux sont atteints ; sinon
la publication retombe au palier de base (100 / 300).

Règles :
- la campagne dépasse le plafond → refus explicite au clic d'envoi (code
  `campaign_cap`, on ne tronque pas en silence) ;
- le plafond / jour est contrôlé à l'envoi et par le worker (`NewsletterSender`) :
  le surplus est différé au lendemain, jamais perdu ;
- une surcharge admin (`dailyCapOverride` / `campaignCapOverride`) prime sur le
  barème ; `0` efface la surcharge ;
- un compte payant (Pro/Plus) ne change rien aux plafonds : pas de passe-droit ;
- une campagne plus grosse que le plafond est refusée, même pour un compte payant.

### Vérification pour un lancement (quelques publications, quelques centaines d'abonnés)

- **≤ 300 abonnés par publication** : une première campagne passe (plafond
  campagne 300), mais le plafond de 100/jour l'étale sur 3 jours (le worker
  reprend le lendemain). C'est lent mais rien n'est perdu. À 300 abonnés pile,
  une petite marge au-dessus (ex. 301 après une inscription) fait refuser la
  campagne.
- **> 300 abonnés, ou > 100 abonnés voulant partir le même jour** : la première
  campagne est refusée (`campaign_cap`) ou étalée. Pour débloquer sans attendre
  7 jours + 100 envois réussis, l'admin pose une surcharge sur la publication
  (`dailyCapOverride` / `campaignCapOverride`) depuis `/admin/email-moderation`,
  ou ajuste le palier « Nouveau » dans les réglages (`caps`) — par exemple
  500/jour et 1 000/campagne.
- **Décision à prendre** : garder 100/300 (plus prudent pour l'IP neuve) et
  poser une surcharge au cas par cas, ou passer le palier « Nouveau » à
  500/1 000 si le lancement vise plusieurs centaines d'abonnés dès la première
  semaine. Ne pas dépasser les volumes de préchauffage du playbook infra
  (`docs/EMAIL-INFRA-PLAYBOOK.md` §6).

## 4. Noms interdits

Réglage : `EmailPolicySetting` clé `forbiddenNames` (liste JSON).
Défaut : mots de la plateforme (`qoefi`, `qoe`, `admin`, `support`), médias et
marques connus (`TF1`, `France 2`, `Le Monde`, `Le Figaro`, `Libération`,
`Mediapart`, `BFM TV`, `L'Équipe`, `Google`, `Amazon`, `Impots`, etc.), et
**insultes et termes grossiers** (`merde`, `putain`, `connard`, `salope`,
`enculé`, `bâtard`, `abruti`, `débile`, `ordure`, `pédophile`, `nazi`, `porno`,
`fdp`, `ntm`, etc. — liste complète dans `DefaultForbiddenNames`). La comparaison
ignore casse, accents, espaces et ponctuation. Les noms courts (< 4 caractères)
ne bloquent que le nom exact. Les noms sont contrôlés à la création/modification
de la publication et à l'envoi d'une newsletter. La liste se modifie dans
l'écran (`forbiddenNames`) : le remplacement est complet, la liste par défaut
sert de repli si la clé manque.

## 4 bis. Double authentification avant le premier envoi

- Un compte qui n'a aucun facteur fort vérifié (TOTP / passkey dans
  `auth.mfa_factors`, côté GoTrue) ne peut **ni envoyer ni programmer** une
  newsletter : refus `403`, code `mfa_required`, message qui dit d'activer la
  double authentification dans les réglages de sécurité du compte.
- Le studio affiche ce message et propose « Gérer mes facteurs » (ouvre
  `/settings`, section sécurité).
- La vérification se fait au clic d'envoi/programmation (`Service.Send`,
  `Service.Schedule`) sur le compte du créateur qui agit.
- Si le schéma `auth` n'existe pas (base de test sans GoTrue), la règle n'est
  pas évaluée : elle est journalisée et l'envoi passe. En production GoTrue est
  présent, donc la règle s'applique.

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
  adresse de secours `mailto:unsubscribe@qoe.fi` (alias à créer sur la boîte
  `admin@qoe.fi` dans Stalwart, traité par le support — voir
  `docs/EMAIL-INFRA-PLAYBOOK.md` §11.2).

## 6. Rebonds, plaintes et alerte webhook

- Webhook Stalwart : route exacte `POST /internal/events/mail-events`, avec
  l'en-tête `x-qoe-internal-secret` = `QOE_INTERNAL_SECRET`. L'API accepte le lot
  natif Stalwart `{"events":[{"type":"delivery.*","data":{...}}]}`. Marche à
  suivre exacte (UI et CLI Stalwart) : `docs/EMAIL-INFRA-PLAYBOOK.md` §11.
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

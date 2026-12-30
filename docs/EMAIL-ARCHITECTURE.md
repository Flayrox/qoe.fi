# Architecture e-mail qoefi — audit de référence

Document de référence pour l'architecture d'envoi multi-publications
(`qoe.fi` transactionnel + `send.qoe.fi` newsletters). Il complète
[`docs/EMAIL-DELIVERABILITY.md`](EMAIL-DELIVERABILITY.md) (ce qui existe dans le
code), [`docs/EMAIL-INFRA-PLAYBOOK.md`](EMAIL-INFRA-PLAYBOOK.md) (exploitation
Stalwart) et [`docs/EMAIL-TRACKING.md`](EMAIL-TRACKING.md) (suivi).

Dernière mise à jour : 2026-12-26 (compléments Mehmoud : identité d'expédition
fixe, supervision admin, support, logo/BIMI, sous-domaines). **Aucune
modification de DNS, de Stalwart ni du code de production n'a été faite pour ce
document.** Les constats DNS sont issus de `dig` réels (résolveurs publics et NS
Hetzner) ; les constats code sont issus du dépôt, branche `dev`.

---

## 1. Schéma complet des flux

### 1.1 Acteurs et domaines

| Élément | Valeur | Rôle |
| --- | --- | --- |
| Serveur mail | Stalwart 0.16.22, hôte `mail.qoe.fi`, IP `159.195.110.239` | Réception (MX) et soumission authentifiée (587/465). Nom jamais affiché au lecteur. |
| Domaine plateforme | `qoe.fi` | Comptes, sécurité, notifications, confirmations, désinscriptions, réponses humaines (`support@`), DMARC (`rua`), comptage des rebonds (`bounce@`). |
| Domaine d'envoi de masse | `send.qoe.fi` | Newsletters et parutions d'articles. **Pas encore publié** (voir §3). |
| Domaine de suivi de clics | `api.qoe.fi` aujourd'hui | Redirecteur `/v1/email/click/{token}` ; domaine unique pour toutes les publications (voir §2.7). |
| Sous-domaine futur | `<slug>.send.qoe.fi` | Non prévu maintenant ; à ouvrir au cas par cas pour une publication qui grandit (voir §3.5). |

### 1.2 Expéditeurs, enveloppe et visages

| Flux | Domaine From | Adresse From (local-part) | Nom affiché | Reply-To | Return-Path (enveloppe) |
| --- | --- | --- | --- | --- | --- |
| Inscription / confirmation / bienvenue | `qoe.fi` | `noreply@qoe.fi` | nom de la publication (ou `qoefi`) | `support@qoe.fi`, ou `emailSettings.replyTo` (offre Pro) | `bounce@qoe.fi` (global, si `EMAIL_BOUNCE_FROM` défini) |
| Mot de passe / sécurité (GoTrue ou interne) | `qoe.fi` | `noreply@qoe.fi` | `qoefi` | `support@qoe.fi` | `bounce@qoe.fi` |
| Notification (j'aime, commentaire, modération…) | `qoe.fi` | `noreply@qoe.fi` | `qoefi` | `support@qoe.fi` | `bounce@qoe.fi` |
| Newsletter | **`send.qoe.fi`** (cible) | **`<slug>@send.qoe.fi`** (cible) | nom de la publication, jamais qoefi | **boîte de la rédaction** (cible `reply+<slug>@qoe.fi` ou adresse Pro) | **`bounce+<token>@send.qoe.fi`** (VERP, cible) |
| Parution d'article | `send.qoe.fi` (cible) | `<slug>@send.qoe.fi` (cible) | nom de la publication | idem newsletter | idem newsletter |
| Campagne staff / import | `send.qoe.fi` (cible) | `news@send.qoe.fi` (cible, pas une publication) | nom de la publication ou `qoefi` | `support@qoe.fi` | `bounce@send.qoe.fi` ou VERP |
| Désinscription (lien et en-tête RFC 8058) | aucune (URL) | — | — | — | — |
| Rebond / plainte (retour vers qoefi) | aucune (webhook / boîte) | — | — | — | — |

Ce que le lecteur voit concrètement :

- **Inscription** : expéditeur « Nom de la publication » (ou `qoefi`) ; lien de confirmation sur `api.qoe.fi` ; pied de page avec désinscription.
- **Mot de passe** : « qoefi » <noreply@qoe.fi> ; aucun lien de désinscription (transactionnel).
- **Notification** : « qoefi » <noreply@qoe.fi> ; lien vers `/settings/notifications`.
- **Newsletter** : « Le Média Clair » <le-media-clair@send.qoe.fi> ; sujet et contenu de la publication ; `List-Unsubscribe` pointant vers `api.qoe.fi/v1/newsletters/unsubscribe?...` ; réponse vers la boîte de la rédaction.
- **Parution d'article** : même identité que la newsletter.
- **Désinscription** : soit lien dans le pied de page, soit bouton « Se désinscrire » de Gmail/Outlook (RFC 8058, `List-Unsubscribe-Post`), effet immédiat sans second clic de confirmation. Le lecteur ne voit jamais `bounce@` ni l'adresse VERP.
- **Rebond** : invisible pour le lecteur. Le serveur destinataire écrit à l'adresse d'enveloppe `bounce+<token>@send.qoe.fi` (ou `bounce@qoe.fi` aujourd'hui) ; l'application marque l'adresse en suppression.

### 1.3 Boîtes et alias existants (Stalwart, état 2026-12-30)

| Adresse | État | Usage |
| --- | --- | --- |
| `admin@qoe.fi` | Compte `admin`, rôle Admin | Superadmin applicatif (seed), destinataire `rua` du DMARC. |
| `support@qoe.fi` | Alias sur `admin@qoe.fi` | `EMAIL_REPLY_TO` par défaut ; reçoit aujourd'hui toutes les réponses lecteurs. |
| `bounce@qoe.fi` | Alias sur `admin@qoe.fi` | Enveloppe `EMAIL_BOUNCE_FROM` actuelle ; commande `RCPT TO` acceptée (250). |
| `relay@qoe.fi` | Compte `relay` (alias `noreply@qoe.fi`) | Compte de soumission applicatif. |
| `send.qoe.fi` | Domaine Stalwart avec catch-all `relay@qoe.fi`, MX/SPF/DKIM/DMARC publiés (2026-12-30) | Domaine des envois de masse et des adresses fixes par publication (`p-xxxx@send.qoe.fi`). |

Point d'attention : aujourd'hui `support@`, `bounce@` et le `rua` DMARC tombent
tous dans la même boîte `admin@qoe.fi`. À volume réel, une boîte dédiée pour
les réponses éditoriales (`reply+...@qoe.fi` ou `support@qoe.fi`) et une boîte
`dmarc@qoe.fi` sont plus sûres.

---

## 2. Code : ce qui existe, ce qui manque, ce que ça coûte

### 2.1 Résumé des écarts

| Sujet demandé | État au 2026-12-26 | Fichier(s) concerné(s) |
| --- | --- | --- |
| `EMAIL_BULK_FROM` sur `@qoe.fi` | Existe, **une seule adresse globale** pour toutes les publications | `apps/api/internal/config/config.go`, `apps/api/cmd/worker/main.go` |
| Sélection de l'expéditeur par publication (`p-xxxx@send.qoe.fi`) | **En place (2026-12-30)** : table `EmailSenderIdentity`, pseudo opaque `p-<8 hex>` unique et jamais réattribué, créé au premier envoi ; le nom affiché reste le nom modifiable de la publication. Couvre la newsletter, la parution d'article et l'aperçu de l'adresse au studio (`GET /v1/newsletters/sender`). | `apps/api/internal/emailsender/`, `workers/newsletter.go` (`composeNewsletterEmail`, `buildArticleReleaseEmail`), migration `00126_email_sender_identity.sql` |
| Calcul du slug / domaine d'envoi | **Manque** : `Publisher.slug` existe et est unique (`Publisher_slug_key`), mais aucune règle « slug → local-part e-mail » (RFC 5321, mots réservés, longueur 64) | `apps/api/internal/shared/identifier/identifier.go` (denylist existante, réutilisable) |
| Reply-To par publication pour les newsletters | **Partiel** : le champ Pro `emailSettings.replyTo` existe et sert aux e-mails d'abonnés (confirmation, bienvenue), mais il n'est **pas** posé sur les newsletters ni les parutions | `apps/api/internal/workers/email_content.go` (`EmailPrefs.ReplyTo`), `newsletter.go` |
| Adresse de réponse par défaut | Existe : `EMAIL_REPLY_TO`, défaut `support@qoe.fi` | `config.go`, `email_provider.go` (`DefaultReplyTo`) |
| En-tête `List-Id` | Existe : `<p-xxxx.send.qoe.fi>` pour une publication (RFC 2919, chevrons ajoutés par le transport), `.qoe.fi` pour les flux sans publication | `email_content.go` (`listIDFor`), `newsletter.go` (`listIDForSender`), `email_provider.go` (`listIDHeader`) |
| `List-Unsubscribe` / `List-Unsubscribe-Post` | **Existe** (newsletter, parution, bienvenue, rappels) ; lien signé HMAC par publication | `newsletter.go`, `email_provider.go`, modules `newsletters` et `articles` |
| Suivi de clics | **Existe** : réécriture des liens vers `api.qoe.fi/v1/email/click/{token}` (sans IP ni user-agent). Domaine unique, non séparé de l'API | `apps/api/internal/emailtrack/emailtrack.go`, `publicurl/base.go` |
| Return-Path / VERP (`bounce+...@send.qoe.fi`) | **Manque** : une seule enveloppe globale `EMAIL_BOUNCE_FROM` ; `EmailMessage` n'a pas de champ enveloppe par message | `email_provider.go` (`resolveSenderAddresses`), `comms/types.go` |
| Données par publication | `Publisher.emailSettings` JSONB existe (Pro : `fromName`, `replyTo`, `accentColor`, `subjects`, `preheaders`, `footerNote`, `welcomeBody`, `welcomeEnabled`). **Manque** : adresse d'envoi/domaine, Reply-To éditorial, activation de l'envoi de masse, statut de préchauffage, plafond par publication | schéma `Publisher` (`apps/api/sql/schema/schema.sql`), migrations goose |
| Santé e-mail par publication | **Manque** : `/admin/email-health` est global ; aucun taux ni coupe-feu par publication | `apps/api/internal/modules/admin/service_email_health.go` |
| Rebonds / plaintes / désinscriptions entrants | Route `mail-events` prête (accepte `publisherId`), **webhook Stalwart et relais de format non faits** | `apps/api/internal/modules/events/handler.go`, §4.5 |
| Consentement | Double opt-in en place (`Subscriber.confirmedAt`, `confirmationToken`), désinscription 1 clic en place, `EmailSuppression` (global ou publication) en place. **Manque** : preuve de consentement stockée (source, IP/hash, user-agent, version du texte) | `apps/api/sql/migrations/00020_*`, `00034_*`, table `Subscriber` |

### 2.2 Variables d'environnement à faire évoluer

- `EMAIL_BULK_FROM` aujourd'hui : valeur unique (ex. `news@send.qoe.fi`). La
  cible est de le remplacer par un **domaine** (`EMAIL_BULK_DOMAIN=send.qoe.fi`)
  et une règle de construction d'adresse : `<slug>@send.qoe.fi`, avec
  `EMAIL_BULK_FROM` conservé comme adresse de repli pour les flux non liés à une
  publication (campagnes staff, imports). Ne pas casser la valeur existante :
  les deux peuvent cohabiter le temps de la bascule.
- `EMAIL_BOUNCE_FROM` : reste l'enveloppe globale de repli. Le VERP par message
  prime quand il est calculé (`bounce+<token>@send.qoe.fi`).
- `EMAIL_REPLY_TO` : reste le défaut (`support@qoe.fi`). Nouvelle variable
  possible `EMAIL_EDITORIAL_REPLY_DOMAIN=qoe.fi` pour construire
  `reply+<slug>@qoe.fi` si l'on choisit cette route.
- Nouvelle variable `EMAIL_CLICK_DOMAIN` (optionnel) si le suivi de clics migre
  vers un domaine dédié (§2.7).
- `QOE_INTERNAL_SECRET` : **à définir** dans `/var/www/qoe.fi/.env.docker` (le
  compose le transmet déjà à l'API). Sans elle, le webhook Stalwart reçoit 403.
- `NEWSLETTER_RATE_PER_MINUTE` : reste global. Un plafond par publication demande
  une configuration en base ou une nouvelle variable.

### 2.3 Sélection de l'expéditeur par publication

**État au 2026-12-30 (implémenté)** : `composeNewsletterEmail` et
`buildArticleReleaseEmail` utilisent l'identité fixe de la publication
(`EmailSenderIdentity.localPart`, ex. `p-a0b4a706@send.qoe.fi`) si elle existe,
avec repli sur `n.from` (`EMAIL_BULK_FROM`, `news@send.qoe.fi`). Le pseudo ne
dérive pas du nom ni du slug : il est tiré une fois, unique, et passe en
`retired` si la publication est supprimée (jamais réattribué). Le display name
reste le nom de la publication. Les flux imports, campagnes staff et rappels
d'inactivité prennent encore `cfg.EmailBulkFrom`.

Ci-dessous, la conception initiale (conservée pour mémoire) : une fonction pure
unique, par exemple
`SenderAddressForPublisher(publisher, cfg)` :

1. si la publication a un domaine d'envoi vérifié dans `emailSettings`
   (ex. `senderDomain`), utiliser son `slug` comme local-part ;
2. sinon utiliser `EMAIL_BULK_DOMAIN` (défaut `send.qoe.fi`) + slug ;
3. si le slug contient des caractères interdits ou dépasse 64 octets, utiliser
   un repli stable (`news` ou `p-<id court>`), jamais improviser une adresse
   invalide ;
4. retourner aussi le domaine d'envoi (pour `List-Id`, `Message-ID`).

Sites à câbler : `workers/newsletter.go`, `workers/import_send.go`,
`workers/staff_campaign*.go`, `workers/inactivity.go`,
`modules/articles/email.go` et `modules/articles/distribution.go`,
`modules/settings/email_send.go` (e-mail de test du studio). Coût indicatif :
une fonction + réponse DB (`GetNewsletterIssueWithPublisherRow`,
`GetArticleReleaseInfoRow` doivent exposer `slug` et `emailSettings`) + tests
ciblés. C'est le lot le plus structurant (mais pas le plus long).

### 2.4 Slug → adresse : règles à poser

- `Publisher.slug` est unique en base (`Publisher_slug_key`).
- Un local-part RFC 5321 accepte `[a-z0-9._-]`, 64 octets max, et ne commence ni
  ne finit par un point. `slug.Slugify` produit déjà du kebab-case ASCII.
- **Réserver** les local-parts qui ont un sens SMTP ou que l'on veut garder :
  `abuse`, `admin`, `bounce`, `dmarc`, `mailer-daemon`, `noreply`, `no-reply`,
  `postmaster`, `reply`, `support`, `unsubscribe`, `news`, `relay`. La denylist
  `identifier.IsReserved` couvre déjà une partie ; il faut la recouper avec une
  liste e-mail dédiée.
- **Collision de slugs qui ne diffèrent que par `-` / `.`** : deux publications
  `le-media` et   `lemedia` donnent deux local-parts distincts (`le-media` et `lemedia`), mais une future normalisation par point les confondrait. Garder le
  slug tel quel, sans normalisation. L'adresse d'expédition est un **identifiant
  fixe** (voir §2.10) : elle ne change pas au renommage. **Décision ouverte,
  recommandation : identifiant fixe, jamais réattribué.**
- Plus-addressing : `bounce+<token>...` exige un local-part `bounce` réservé sur
  `send.qoe.fi` ; ne jamais laisser une publication prendre ce slug.

### 2.5 Reply-To par publication

- La cible fonctionnelle : une réponse tombe dans une boîte tenue par la
  rédaction. Trois options, par ordre de simplicité :
  1. **`reply+<slug>@qoe.fi`** routée vers `support@qoe.fi` (alias Stalwart ou
     catch-all) : le `slug` est dans l'adresse, le tri est possible côté
     rédaction, aucune boîte supplémentaire. Coût : minime (poser `ReplyTo` dans
     `composeNewsletterEmail` / `buildArticleReleaseEmail`, `List-Id` aligné).
  2. **Adresse Pro `emailSettings.replyTo`** si elle est renseignée : le
     mécanisme et l'écran existent déjà ; il faut juste l'utiliser dans la
     newsletter (ajouter `ReplyTo: prefs.ReplyTo` au message) et vérifier quand
     même qu'elle appartient au créateur.
  3. **Boîte `redaction@<domaine de la publication>`** : propre, mais demande un
     MX par domaine personnalisé — hors périmètre maintenant.
- Recommandation : option 2 quand Pro, sinon option 1. Ne jamais mettre
  `noreply@send.qoe.fi` en Reply-To (déjà interdit par construction, mais à
  tester).
- Le Reply-To n'est **pas** le Return-Path. Le Reply-To reçoit les humains, le
  Return-Path reçoit les bounces (§2.6). Ne pas les mutualiser.

### 2.6 Return-Path et VERP (`bounce+<token>@send.qoe.fi`)

Aujourd'hui : `resolveSenderAddresses` force l'enveloppe à `cfg.BounceFrom`
(`bounce@qoe.fi`) pour tous les messages ; `EmailMessage` n'a pas de champ
enveloppe. Pour un comptage par publication et par envoi :

1. Ajouter `EnvelopeFrom string` à `comms.EmailMessage` ; dans
   `resolveSenderAddresses`, cette valeur passe avant `cfg.BounceFrom`.
2. Calculer un jeton court signé ou opaque par message (ex. `bounce+<pubShort>.<msgShort>@send.qoe.fi`)
   avec une table de correspondance (ou le jeton dans `NewsletterDelivery`).
   Sans jeton aléatoire, un tiers pourrait deviner l'adresse, mais le pire est
   un bounce compté à tort ; un HMAC court suffit.
3. **Côté Stalwart** : `send.qoe.fi` doit accepter le courrier vers
   `bounce+...@send.qoe.fi` (MX vers `mail.qoe.fi` + alias/catch-all sur le
   domaine) et le relais lit le destinataire d'enveloppe pour remonter
   `publisherId` dans le webhook. C'est ce qui permet à `/internal/events/mail-events`
   de rattacher un rebond à une publication même quand le format Stalwart ne
   porte pas notre identifiant.
4. Le `From` reste `<slug>@send.qoe.fi` ; l'enveloppe est sur le même domaine
   (`send.qoe.fi`) : SPF aligné, DMARC aligné (relaxed ou strict).

Coût : petit champ + un helper + tests sur l'enveloppe ; le vrai travail est
côté Stalwart (routage de `bounce+...` et lecture du `RCPT TO`). Alternative
minimale si on ne veut pas de VERP tout de suite : garder `bounce@send.qoe.fi`
global et rattacher le rebond à la publication via
`NewsletterDelivery.expediteur` (l'adresse destinataire suffit dans 99 % des
cas) — mais on perd la distinction multi-envois quand un même lecteur reçoit
plusieurs publications. C'est un choix à trancher (§5).

### 2.7 Suivi de clics

- Existant : `TrackHTMLText` réécrit tous les liens du corps vers
  `publicurl.Base()/v1/email/click/{token}` ; `publicurl.Base()` vaut
  `api.qoe.fi` par défaut (configurable par `QOE_PUBLIC_URL`). Le pied de page
  (désinscription, support) n'est pas suivi. `EmailTrackedLink` et `EmailClick`
  sont déjà par `publisherId`.
- **Risque** : tous les domaines/utilisateurs passent par `api.qoe.fi`, donc
  un lien cliqué relie la réputation « clic » de toutes les publications au
  même hôte. Ce n'est pas un risque de spam (le clic n'est pas un signal de
  filtre), mais c'est un couplage : un certificat ou une indisponibilité de
  `api.qoe.fi` touche le suivi de tout le monde, et le domaine d'envoi et le
  domaine de clic sont identiques.
- Recommandation : garder `api.qoe.fi` maintenant (c'est déjà en place, testé,
  et isoler un domaine de clics est un confort, pas une nécessité) ; prévoir
  `clk.qoe.fi` plus tard si l'on veut séparer, via une variable
  `EMAIL_CLICK_BASE` lue par `publicurl` (une ligne) + un enregistrement DNS
  vers le même serveur. Ne pas utiliser `send.qoe.fi` pour les liens
  (mélanger clic et envoi rend l'analyse des rebonds moins lisible).

### 2.8 Labels de publication

- `listIDFor(pubName)` (dans `email_content.go`) bâtit `slug-du-nom.qoe.fi` en
  dur : à passer sur le domaine d'envoi de la publication
  (`<slug>.<domaine>`, ex. `le-media-clair.send.qoe.fi`), ce qui donne des
  filtres par publication dans les clients. Le `List-Id` doit être un nom de
  domaine valide et stable ; utiliser le slug plutôt que le nom (qui peut
  contenir des accents, déjà gérés, et changer).
- `X-Qoefi-Message-Type`, `X-Entity-Ref-ID`, `Precedence: bulk`,
  `Auto-Submitted: auto-generated` existent déjà et sont corrects.

### 2.9 Données à ajouter en base

Proposition minimale (une migration goose, `Publisher.emailSettings` reste la
source) :

| Donnée | Où | Pourquoi |
| --- | --- | --- |
| `senderDomain` / `senderSlug` (verrouillés à la première newsletter) | `Publisher.emailSettings` JSONB ou colonnes `Publisher` | Adresse From stable, même si le slug change |
| `bulkEnabled` (coupe-feu par publication) | `Publisher.emailSettings` ou `Publisher` | Stopper une newsletter sans bloquer les autres |
| `replyToEditorial` (adresse de réponse newsletter) | `Publisher.emailSettings` | Réponses vers la rédaction, distinct du `replyTo` transactionnel |
| Plafond de débit / quota journalier par publication | table ou JSONB | Empêcher une publication de saturer la file |
| Statut de préchauffage (palier de volume) | table ou JSONB | Monter en volume par publication/domaine |
| Preuve de consentement (`source`, `ipHash`, `userAgent`, `consentTextVersion`) | `Subscriber` (nouvelles colonnes) | RGPD : jusqu'ici seuls `confirmedAt` et `createdAt` existent |
| Attribution du rebond (VERP token → publisherId) | `NewsletterDelivery` / `EmailDeliverabilityEvent` | Rattacher un rebond à la publication |

Coût : une migration, des requêtes sqlc à ajouter, et un écran studio pour
`bulkEnabled` / `replyTo`. Aucune table nouvelle n'est obligatoire si l'on
accepte `emailSettings` JSONB ; le journal de preuve mérite des colonnes.
Le registre des identités d'expédition (§2.10) est, lui, une table nouvelle.

### 2.10 Identité d'expédition d'une publication : pseudo fixe, jamais réattribué

**Recommandation forte** (réponse à la crainte de Mehmoud : une adresse
`lemediaclair@send.qoe.fi` gênante si la publication est renommée, ou pire si
le nom est repris par quelqu'un d'autre). L'adresse d'envoi est un **pseudo
choisi une fois**, comme un nom d'utilisateur : elle identifie l'émetteur pour
la vie, pas le nom marketing du moment.

**Règles exactes proposées**

1. **Unicité** : le pseudo est unique, insensible à la casse, normalisé en
   minuscules. Un index unique sur le pseudo normalisé, dans un registre
   dédié — pas seulement sur `Publisher.slug` (voir « ce qu'il faut en base »).
2. **Choisi une fois** : à la création de la publication (ou à la première
   activation des e-mails de masse), le créateur choisit ou reçoit un pseudo
   (proposition par défaut : le slug puis un suffixe court si occupé). Le
   créateur ne peut plus le modifier ensuite ; seul un administrateur peut le
   corriger exceptionnellement, et cette correction est journalisée (qui,
   quand, ancien, nouveau, motif) et **inverse l'ancien pseudo** (banni, jamais
   réutilisable).
3. **Adresse technique** : `From = <pseudo>@send.qoe.fi`, `List-Id` sur le même
   domaine, `Message-ID` sur ce domaine. Le **nom affiché** dans le client
   lecteur reste le nom de la publication : il **suit les renommages**,
   librement, sans changer l'adresse.
4. **Renommage de la publication** : le nom affiché et le contenu changent ; le
   pseudo et donc l'adresse restent identiques. Les filtres, la réputation
   locale-part et les règles de boîte des lecteurs survivent au renommage.
5. **Réponse (Reply-To)** : elle suit la publication et peut changer (adresse
   de la rédaction, adresse Pro, ou `reply+<pseudo>@qoe.fi`). Elle est lue sur
   l'état courant de la publication, jamais figée dans l'historique d'envoi.
6. **Suppression de la publication** : le pseudo est **réservé à vie**
   (tombstone). La publication supprimée ne peut plus envoyer (l'identité est
   désactivée), mais le pseudo reste bloqué : plus aucune autre publication ne
   peut l'obtenir, ni maintenant ni après. Même règle en cas de fermeture du
   compte d'un créateur.
7. **Réservation à vie / réutilisation interdite** : un pseudo libéré (même
   par décision admin, même après des années) reste dans le registre avec un
   statut `retired` et un motif. Aucune réattribution automatique ; une
   réattribution manuelle exceptionnelle est possible seulement si le
   propriétaire d'origine est d'accord et est tracée comme un transfert
   (hors cas normal). Par défaut : **jamais**.
8. **Mots réservés** : liste e-mail dédiée (`abuse`, `admin`, `bounce`,
   `dmarc`, `mailer-daemon`, `noreply`, `no-reply`, `postmaster`, `reply`,
   `support`, `unsubscribe`, `news`, `relay`, `help`, `security`) interdite à la
   création, insensible à la casse. Un pseudo qui entre en collision avec un
   futur site `<pseudo>.send.qoe.fi` est déjà unique par construction.
9. **Format** : `[a-z0-9]([a-z0-9.-]*[a-z0-9])?`, 1 à 64 octets (limite RFC 5321
   du local-part), pas de double point, pas de point ou tiret en début/fin. Le
   pseudo peut différer du `Publisher.slug` (liberté pour le créateur, stabilité
   pour l'e-mail).
10. **Pas de réutilisation du pseudo par un renommage de slug** : changer le
    slug public d'une publication (URL, sous-domaine web) ne change ni le pseudo
    e-mail ni l'adresse d'envoi. Le lien entre les deux est stocké une fois.

**Ce qu'il faut en base**

Table nouvelle `EmailSenderIdentity` (ou `PublisherEmailIdentity`), hors
`Publisher` pour survivre à la suppression :

| Colonne | Rôle |
| --- | --- |
| `publisherId` | Publication propriétaire (nullable après suppression, ou conservé comme référence historique). |
| `addressLocal` | Pseudo normalisé (ex. `lemediaclair`). Unique global, `LOWER(addressLocal)` unique. |
| `domain` | `send.qoe.fi` (constant lié à la config, pas en dur dans le code). |
| `status` | `active`, `retired`, `reserved` (transféré/exceptionnel). |
| `retiredAt`, `retiredReason` | Tombstone : date et motif de la mise au rebut. |
| `createdAt`, `createdBy` | Traçabilité. |
| `adminLocked` / `adminNote` | Correction exceptionnelle tracée. |
| `replyTo` (ou lecture directe de la publication) | **Ne pas stocker la réponse ici** : elle suit la publication (règle 5). |

Ajouts sur `Publisher` (ou `emailSettings`) : `senderIdentityId` (lien vers le
registre), `displayName` (déjà `name`, modifiable), `bulkEnabled`, `replyTo`
éditorial, plafonds. Une contrainte applicative interdit de supprimer la ligne
`EmailSenderIdentity` quand la publication disparaît (soft-delete / statut
`retired`). Le contrat de suppression RGPD doit prévoir : la publication et
ses abonnés sont purgés, le **pseudo reste comme empreinte anti-réutilisation**
(ou est anonymisé en `retired-<hash>` si l'on veut effacer toute donnée
personnelle ; il reste alors non réattribuable).

### 2.11 Code modulable : une seule porte d'entrée, zéro adresse en dur

Recommandation d'architecture pour éviter un code rigide qui recopie
`EMAIL_BULK_FROM` partout :

- **Un seul résolveur** : une fonction pure (ex.
  `emailidentity.ResolveSender(ctx, cfg, publisher)` ou un service dédié) qui
  rend un `SenderPlan{HeaderFrom, EnvelopeFrom, Domain, ListID, ReplyTo}`. Tous
  les workers (newsletter, parutions, imports, campagnes, inactivité, e-mail de
  test studio, `email-sim`, `email-preview`) l'appellent ; aucun ne compose
  `From`/`List-Id`/`Reply-To` à la main. `composeNewsletterEmail`,
  `buildArticleReleaseEmail`, `import_send.go`, `staff_campaign*.go`,
  `inactivity.go` deviennent des consommateurs du plan.
- **Tous les réglages par publication en base** : domaine d'envoi, pseudo
  (registre), nom affiché, Reply-To éditorial, `bulkEnabled`, plafonds,
  palier de préchauffage, statut du premier envoi. Les variables
  d'environnement ne portent que l'infrastructure (`EMAIL_PROVIDER`,
  `EMAIL_BULK_DOMAIN=send.qoe.fi`, `EMAIL_FALLBACK_FROM`, secrets).
- **Aucune adresse en dur** : supprimer les littéraux `noreply@qoe.fi`,
  `support@qoe.fi` (repli `DefaultReplyTo`), le `.qoe.fi` de `listIDFor`, le
  `default._domainkey` ou tout domaine d'envoi du code. Un garde de test peut
  interdire ces littéraux hors configuration/tests.
- **Tests à ajouter** (ciblés, dans les paquets concernés) :
  1. `ResolveSender` par publication : slug → adresse, nom affiché correct,
     domaine configuré, `List-Id`, `Message-ID` alignés ;
  2. pseudo réservé refusé, format invalide refusé, casse normalisée ;
  3. pseudo `retired` jamais réutilisable (même après suppression de la
     publication) ; renommage de la publication → même adresse, nouveau nom ;
  4. repli sans identité active : adresse de repli configurée, jamais un
     littéral ;
  5. `Reply-To` : adresse Pro si renseignée, sinon réponse éditoriale, sinon
     `EMAIL_REPLY_TO` ; jamais vide, jamais l'adresse d'envoi par défaut ;
  6. enveloppe : VERP si activé, sinon `EMAIL_BOUNCE_FROM`, jamais un From en
     dur ;
  7. non-régression transactionnel : `qoe.fi` / `noreply@qoe.fi` inchangé ;
  8. coupe-feu par publication et plafond : un envoi bloqué ne touche pas les
     autres publications ;
  9. le garde « aucune adresse qoe.fi en dur » sur les paquets d'envoi.

---

## 3. DNS de `send.qoe.fi`

### 3.1 État réel relevé (2026-12-26)

| Enregistrement | Valeur réelle | Statut |
| --- | --- | --- |
| `A send.qoe.fi` | `159.195.110.239` | ✅ **existe déjà** (même IP que `mail.qoe.fi`) |
| `MX qoe.fi` | `10 mail.qoe.fi` | ✅ publié |
| `TXT qoe.fi` | `v=spf1 mx a:mail.qoe.fi ~all` | ✅ publié |
| `TXT _dmarc.qoe.fi` | `v=DMARC1; p=quarantine; rua=mailto:admin@qoe.fi` | ✅ publié |
| `TXT v1-rsa-20260831._domainkey.qoe.fi` | `v=DKIM1; k=rsa; h=sha256; p=…IDAQAB` | ✅ publié (clé Stalwart) |
| `TXT v1-ed25519-20260831._domainkey.qoe.fi` | `v=DKIM1; k=ed25519; h=sha256; p=OQFISSHTUori5sA6LBGcrJvyJVe2GxyKHI9hsvCPbAg=` | ✅ publié (clé Stalwart) |
| `MX send.qoe.fi` | absent | ❌ à créer |
| `TXT send.qoe.fi` (SPF) | absent | ❌ à créer |
| `TXT _dmarc.send.qoe.fi` | absent | ❌ à créer |
| `TXT <selecteur>._domainkey.send.qoe.fi` | absent | ❌ à créer (clés à générer dans Stalwart) |
| `TXT _mta-sts.qoe.fi`, `_smtp._tls.qoe.fi` | absents | ⚪ optionnel, plus tard |
| `NS qoe.fi` | `oxygen/hydrogen.ns.hetzner.com`, `helium.ns.hetzner.de` | Zone chez Hetzner |

Point important : `A send.qoe.fi` existe déjà. Avant de publier le TXT/MX,
vérifier à quoi il sert (navigateur, autre service ?). Un enregistrement `A`
n'empêche pas de créer TXT/MX au même nom ; il n'est pas dangereux mais il rend
l'existence du sous-domaine visible publiquement.

### 3.2 Tableau exact à ajouter pour `send.qoe.fi`

| Type | Nom | Valeur recommandée | Justification |
| --- | --- | --- | --- |
| `MX` | `send.qoe.fi` | `10 mail.qoe.fi.` | Recevoir les rebonds (VERP `bounce+...@send.qoe.fi`) et les retours ; sans MX, un rebond vers l'enveloppe rebondit à son tour. |
| `TXT` | `send.qoe.fi` | `v=spf1 a:mail.qoe.fi -all` | Une seule ligne SPF. `a:mail.qoe.fi` autorise exactement l'IP d'envoi (`159.195.110.239`) sans dépendre du MX ; `-all` est acceptable car la liste des sources est connue et unique (passer à `~all` les premières semaines si l'on préfère). Ne pas mettre `mx` : ce serait une recherche DNS en plus pour un résultat identique. |
| `TXT` | `<selecteur>._domainkey.send.qoe.fi` | `v=DKIM1; k=rsa; h=sha256; p=<clé publique lue dans Stalwart>` | **Clés séparées de `qoe.fi`** (voir §3.3). Le sélecteur exact et la clé se lisent dans Stalwart, jamais inventés. |
| `TXT` | `_dmarc.send.qoe.fi` | `v=DMARC1; p=quarantine; rua=mailto:admin@qoe.fi; adkim=r; aspf=r` | Politique explicite du sous-domaine. Sans elle, `send.qoe.fi` retombe sur `_dmarc.qoe.fi` (quarantine) ; l'expliciter protège et permet d'ajuster `p=reject` sur le seul domaine de masse sans risquer le transactionnel. |
| `TXT` | `_mta-sts.qoe.fi` | `v=STSv1; id=<date>` | **Plus tard** : ne concerne que la réception TLS (clients → MX). Pas nécessaire pour la délivrabilité sortante. |
| `TXT` | `_smtp._tls.qoe.fi` | `v=TLSRPTv1; rua=mailto:admin@qoe.fi` | **Plus tard**, même raison. |

Rien à ajouter pour le PTR : il reste `mail.qoe.fi` (un seul PTR par IP).
`send.qoe.fi` ne doit **pas** porter de `A`/`AAAA` nouveau ni de CNAME.

### 3.3 Clés DKIM : mêmes clés ou clés séparées ?

**Clés séparées pour `send.qoe.fi`.** Raisons :

1. Stalwart signe par domaine : pour que `From: ...@send.qoe.fi` passe DMARC,
   la signature doit avoir `d=send.qoe.fi` (ou un alignement relaxed, mais dans
   la pratique on signe le domaine d'envoi). Cela demande une entrée de domaine
   `send.qoe.fi` dans Stalwart et ses propres clés DKIM.
2. Séparer les clés isole la responsabilité : une fuite ou une rotation sur le
   domaine de masse ne touche pas les signatures transactionnelles (et
   inversement). Le `d=` reflète alors exactement ce que voit le filtre.
3. La rotation devient indépendante : on peut changer les clés de masse sans
   toucher au `qoe.fi` déjà publié et testé.

Procédure : dans Stalwart, ajouter le domaine `send.qoe.fi` (même serveur, même
compte de relais), générer une paire RSA (2048) et une paire Ed25519 si la
version le permet (comme pour `qoe.fi` : deux sélecteurs datés, `stage=active`),
puis publier les deux TXT exacts affichés. Ne jamais copier les TXT de
`qoe.fi` sous `send.qoe.fi`.

### 3.4 Wildcard pour les futurs `<slug>.send.qoe.fi`

**Ne pas publier de wildcard maintenant.** Un wildcard DNS (`*.send.qoe.fi`)
pose deux problèmes :

- **DKIM** : une clé DKIM est publiée sous `<_domainkey>.<domaine>.` ; un TXT
  wildcard ne fonctionne pas de façon fiable pour la clé (le nom contient le
  sélecteur, et il faudrait `*._domainkey.send.qoe.fi` ; certains résolveurs et
  vérificateurs refusent le wildcard DKIM, et Stalwart signe par domaine — il
  faudrait quand même déclarer chaque domaine dans Stalwart).
- **SPF** : `*.send.qoe.fi TXT "v=spf1 ..."` fonctionnerait pour le SPF des
  sous-domaines, mais uniquement s'il n'existe aucun enregistrement exact au même
  nom ; c'est fragile et rend le diagnostic DMARC confus.

Le bon modèle : rester sur `<slug>@send.qoe.fi` aujourd'hui (un seul domaine
signé), et le jour où une publication grandit, ajouter **au cas par cas**
`<slug>.send.qoe.fi` : domaine dans Stalwart, clés DKIM propres, TXT
`<selecteur>._domainkey.<slug>.send.qoe.fi`, SPF sur `<slug>.send.qoe.fi` (et
MX si rebonds), DMARC héritée de `_dmarc.send.qoe.fi` (ou explicite). C'est le
modèle « délégué » qui isole la réputation d'une grosse publication sans
casser les autres.

### 3.5 DMARC et stratégie de montée

- `_dmarc.qoe.fi` reste `p=quarantine; rua=mailto:admin@qoe.fi`.
- `_dmarc.send.qoe.fi` démarre `p=quarantine; rua=mailto:admin@qoe.fi; adkim=r; aspf=r`.
- Après 2 à 4 semaines de rapports `rua` montrant SPF et DKIM alignés à 100 %
  sur les deux domaines, passer `_dmarc.send.qoe.fi` à
  `p=reject; rua=mailto:admin@qoe.fi; adkim=r; aspf=r; fo=1` **avant** de passer
  `qoe.fi` en `reject` (le domaine de masse est le plus exposé au spoofing).
- Ne jamais passer à `reject` tant que le DKIM `send.qoe.fi` n'est pas vérifié
  par un vrai message (Gmail → « Afficher l'original » : `DKIM: PASS`,
  `d=send.qoe.fi`, `SPF: PASS`, `DMARC: PASS`).
- `rua` : des rapports XML arriveront dans `admin@qoe.fi` ; rien dans le dépôt
  ne les analyse. Prévoir `dmarc@qoe.fi` (alias) et, si le volume est réel, un
  outil type parsedmarc (hors dépôt).

### 3.6 Sous-domaines : empêcher l'usurpation, que mettre pour ceux qui n'envoient jamais

Question de Mehmoud : faut-il bloquer l'envoi depuis les autres sous-domaines ?
Réponse précise :

1. **Politique DMARC pour les sous-domaines** : `_dmarc.qoe.fi` s'applique à
   `qoe.fi` et, par défaut, à **tous ses sous-domaines** qui n'ont pas leur
   propre `_dmarc`. Aujourd'hui `v=DMARC1; p=quarantine; rua=mailto:admin@qoe.fi`
   sans `sp=` : un sous-domaine usurpé tombe donc en `quarantine`, pas en
   rejet. Ajouter **`sp=reject`** sur `_dmarc.qoe.fi` (ex.
   `v=DMARC1; p=quarantine; sp=reject; rua=mailto:admin@qoe.fi`) dit aux
   récepteurs : « le domaine `qoe.fi` reste en quarantaine, mais un sous-domaine
   sans politique propre est rejeté ». C'est la bonne réponse pour `www`, `api`,
   `studio`, `admin`, `tenants`, etc.
   - `send.qoe.fi` possède son propre `_dmarc.send.qoe.fi` : il n'est **pas**
     concerné par `sp=reject` de `qoe.fi` (une politique propre gagne).
   - **Précaution avant d'activer `sp=reject`** : recenser tous les flux qui
     envoient depuis un sous-domaine de `qoe.fi` (GoTrue/Supabase, alertes,
     outils, CI, `mail.admin.qoe.fi`…). Tant qu'un flux légitime part d'un
     sous-domaine sans DKIM/SPF alignés, `sp=reject` le ferait rejeter. On peut
     d'abord poser `sp=quarantine`, vérifier 2–3 semaines via `rua`, puis
     `sp=reject`.
2. **SPF explicite sur les sous-domaines qui n'envoient jamais** : `TXT`
   `v=spf1 -all` sur chaque sous-domaine technique connu (`www`, `api`,
   `studio`, `admin`, `tenants`…). Ce n'est pas obligatoire (l'absence de SPF
   n'autorise personne à envoyer pour ce nom au sens DMARC), mais c'est un
   signal clair et une preuve en audit. **Ne pas** mettre de wildcard TXT
   `*.qoe.fi v=spf1 -all` : il s'appliquerait aussi à `mail.qoe.fi` (HELO du
   serveur) et à tout futur sous-domaine, avec un risque de faux échec SPF sur
   le HELO. Préférer des lignes nommées, documentées.
3. **Sous-domaines qui ne reçoivent pas de courrier** : absence de MX ne suffit
   pas — un serveur retombe sur l'enregistrement `A` (port 25). Pour `www`,
   `api`, `studio`, `admin`, `tenants` (qui ont un `A`/`CNAME`), ajouter un
   **null MX** `0 .` (RFC 7505) pour dire explicitement « aucun courrier ici ».
   Ne pas en mettre sur `qoe.fi`, `mail.qoe.fi`, `send.qoe.fi`.
4. **Sous-domaines qui envoient** : `qoe.fi` (transactionnel, DKIM existant),
   `send.qoe.fi` (masse, DKIM dédié à créer), et plus tard
   `<slug>.send.qoe.fi` au cas par cas avec ses propres clés. Rien d'autre ne
   doit envoyer avec un From `@qoe.fi` ou `@send.qoe.fi`.
5. **Rappel** : DMARC ne bloque pas l'envoi à la source ; il dit au
   **destinataire** quoi faire d'un message non authentifié. La vraie blocage
   est de ne pas laisser un tiers utiliser nos clés, et de retirer/rotationner
   toute clé compromise.

**Cas de l'entrée `A send.qoe.fi` → `159.195.110.239` (déjà présente)**

- Elle n'est **pas nécessaire** pour recevoir ou envoyer du courrier : la
  réception dépend du `MX` (à créer vers `mail.qoe.fi`), l'envoi dépend de
  l'IP sortante du serveur et du SPF. Un `A` sur un domaine d'envoi n'est utile
  que si un service web ou un vérificateur DNS l'interroge.
- Elle est **inoffensive** si elle reste : elle n'empêche ni TXT ni MX au même
  nom. Mais elle rend `send.qoe.fi` résolvable, et si aucun MX n'est ajouté, un
  tiers qui écrit à `quelqu'un@send.qoe.fi` tentera la livraison sur le port 25
  de l'IP.
- **À faire avant de décider** : vérifier l'historique DNS chez Hetzner / la
  raison de sa création (ancien test, autre outil ?). Si elle est inutilisée,
  la **supprimer** après création du MX (garder le MX `10 mail.qoe.fi` est ce
  qui compte). Si un outil s'en sert, la **garder**. Ne pas la supprimer à
  l'aveugle ; ce document ne modifie rien.

### 3.7 MTA-STS / TLS-RPT

Optionnels et **indépendants de l'envoi** : MTA-STS et TLS-RPT protègent la
réception du courrier entrant (un serveur distant qui livre à `qoe.fi`/`send.qoe.fi`
vérifie TLS). À faire quand la boîte et le MX seront stables :

- `TXT _mta-sts.qoe.fi` = `v=STSv1; id=20261226` ;
- héberger `https://mta-sts.qoe.fi/.well-known/mta-sts.txt` (A/CNAME vers le
  serveur web, certificat valide) avec `mode: enforce` ou `testing` ;
- `TXT _smtp._tls.qoe.fi` = `v=TLSRPTv1; rua=mailto:admin@qoe.fi` ;
- refaire les mêmes noms pour `send.qoe.fi` si ce sous-domaine reçoit du
  courrier (MX + VERP).

Aucun mécanisme du dépôt ne les gère aujourd'hui.

---

## 4. Autres points à prendre en compte

### 4.1 Réputation par publication et pollution croisée

- Le code envoie aujourd'hui **toutes** les newsletters depuis la même adresse
  (`EMAIL_BULK_FROM`) sur `qoe.fi`. Avec `send.qoe.fi` + `<slug>@send.qoe.fi`,
  la réputation est isolée **par domaine** (et dans une moindre mesure par
  local-part).
- **Limite à dire clairement** : une seule IP `159.195.110.239` et un seul
  serveur Stalwart. La réputation **IP** est partagée entre toutes les
  publications et le transactionnel. Une grosse publication avec beaucoup de
  plaintes ou de rebonds dégrade l'IP pour tout le monde, même avec des
  sous-domaines distincts. `send.qoe.fi` protège le domaine (DMARC, liste de
  blocage de domaine, filtres Gmail par domaine) mais **pas l'IP**.
- Mitigations réalistes avant d'avoir une IP dédiée :
  - coupe-feu **par publication** (`bulkEnabled=false`) ;
  - plafond de débit **par publication** et file séparée ;
  - seuils d'alerte par publication (rebonds > 2 %, plaintes > 0,1 %) avec
    arrêt automatique ;
  - déclencher le préchauffage sur chaque nouveau domaine local-part.
- Si une publication devient réellement grosse (et polluante), la vraie
  isolation est une **IP dédiée** ou `<slug>.send.qoe.fi` + IP dédiée dans
  Stalwart. À décider plus tard ; à documenter comme limite connue.

### 4.2 Préchauffage par domaine

- `send.qoe.fi` n'a aucune réputation **domaine**, même si l'IP est déjà
  utilisée par `qoe.fi`. Prévoir une montée progressive des envois de masse
  (§5 du playbook : 50–100/j les 3 premiers jours, `NEWSLETTER_RATE_PER_MINUTE=5`,
  puis paliers).
- Ne pas basculer d'un coup toutes les newsletters le même jour : commencer par
  une ou deux publications, surveiller `/admin/email-health`, puis élargir.
- Le transactionnel `qoe.fi` n'a pas à être bridé par le préchauffage de
  `send.qoe.fi`, mais il partage l'IP : ne pas lancer de rafale de masse pendant
  un pic transactionnel.

### 4.3 Plafonds de débit

- Global existant : `NEWSLETTER_RATE_PER_MINUTE` (défaut 30), lot max 200,
  temporisation entre messages, cooldown 2 h par publication, dédup par
  destinataire, coupe-feu `workers-newsletter-dispatch`, arrêt d'urgence
  `workers-email-kill`.
- Manquant : plafond **par publication** (aujourd'hui une seule publication peut
  consommer tout le débit global), quota journalier par publication, et arrêt
  automatique sur seuil de rebonds/plaintes par publication. Ces règles sont
  à ajouter quand le multi-publications démarre réellement.

### 4.4 Consentement et double opt-in par publication

- Existant : `Subscriber` est unique par `(email, publicationId)` ; double
  opt-in (`confirmedAt`, `confirmationToken`) ; les envois ne partent que vers
  les abonnés confirmés et non supprimés ; imports passés par une quarantaine
  et une reconfirmation ; désinscription 1 clic immédiate (lien HMAC + RFC
  8058) avec écriture `EmailSuppression` (scope publication).
- Manquant pour le RGPD : la **preuve** du consentement (date de confirmation
  oui, mais pas la source, ni l'IP/hash, ni le user-agent, ni la version du
  texte accepté). Si une autorité ou un lecteur conteste, on ne peut montrer
  que `confirmedAt`. Ajouter ces colonnes à `Subscriber` (et les exposer dans
  la portabilité/export des données).
- RGPD des listes : base légale = consentement (newsletter) ou exécution du
  contrat (transactionnel, confirmations). Ouvrir le registre des traitements
  aux prestataires : Stalwart est auto-hébergé (pas de sous-traitant mail), mais
  Resend l'est si l'option est activée. Vérifier le DPA et la localisation des
  données.
- « Double opt-in par publication » est déjà le cas pour l'inscription directe ;
  le point à trancher est le **transfert de consentement** d'une publication à
  l'autre (jamais automatique) et l'import (déjà encadré).

### 4.5 Gestion des désinscriptions, bounces et plaintes

- Désinscription : existante et solide (GET + POST RFC 8058, lien pied de page,
  suppression scope publication). Vérifier que le lien de l'e-mail pointe
  toujours vers `api.qoe.fi` (pas `send.qoe.fi`) et que le `List-Unsubscribe`
  n'est pas suivi par le tracker de clics.
- Rebonds durs : détectés en SMTP synchrone (codes 5xx) par `comms.Gateway` et
  inscrits globalement `hard_bounce`. Rebonds asynchrones : nécessitent le
  webhook Stalwart (non fait).
- Rebonds mous : suppression globale au 5e sur 14 jours sans livraison.
- Plaintes : acceptées par `mail-events` (`complaint`/`fbl`) avec suppression
  globale immédiate, mais **aucune alimentation** aujourd'hui : pas de parseur
  ARF dans le dépôt, et Stalwart n'émet pas d'événement FBL natif. Les plaintes
  Gmail arrivent via Postmaster Tools / boucle FBL à configurer séparément.
- Suppression globale vs publication : un rebond dur / une plainte supprime
  l'adresse **partout** (volontairement, bonne pratique de réputation) ; une
  désinscription ne supprime que la publication concernée. À ne pas confondre.

### 4.6 Webhook Stalwart → `mail-events`

- **À déclarer côté VPS** (aucune configuration Stalwart n'est versionnée dans
  le dépôt). Côté code, `POST /internal/events/mail-events` accepte désormais
  le lot natif Stalwart `{"events":[{type:"delivery.*",data:{...}}]}` en plus
  de l'objet plat historique : plus de relais nécessaire.
- Marche à suivre exacte (UI, CLI `stalwart-cli`, JMAP, vérification et alias
  `unsubscribe@qoe.fi`) : `docs/EMAIL-INFRA-PLAYBOOK.md` §11.
- Sans ce webhook, `/admin/email-health` affiche des taux à zéro : c'est
  trompeur, pas rassurant.

### 4.7 `QOE_INTERNAL_SECRET`

- À définir dans `/var/www/qoe.fi/.env.docker` (le compose le transmet déjà).
- Doit être la **même valeur** que l'en-tête `x-qoe-internal-secret` du webhook
  Stalwart (ou du relais). Absent ou divergent = 403 sur `mail-events` et
  `/metrics`.

### 4.8 `/admin/email-health`

- Existant : vue globale 30 jours (envois, rebonds durs/mous, plaintes,
  suppressions, clics), seuils codés, SLO `email_deliverability`, alertes
  tableau de bord.
- Manquant : **ventilation par publication** (rebonds, plaintes, clics,
  suppressions, volume) — indispensable pour repérer la publication qui pollue ;
  aucun filtre `publisherId` aujourd'hui dans `service_email_health.go`.
  À ajouter dans le même lot que les plafonds par publication.

### 4.9 Pièges classiques multi-publications

- **Reply-To d'une publication qui tombe dans la mauvaise boîte** : sans
  `reply+<slug>`, toutes les réponses arrivent dans `support@qoe.fi` et la
  rédaction ne peut pas trier.
- **Slug renommé → adresse From changée** : le filtre du lecteur voit un nouvel
  expéditeur, la réputation locale-part et les règles d'inbox se cassent. Figer
  l'adresse à la première newsletter.
- **Collision slug / mot réservé** : une publication nommée « Bounce » ou
  « Admin » ne doit pas obtenir `bounce@send.qoe.fi` ou `admin@send.qoe.fi`.
- **Un même destinataire dans plusieurs publications** : le lien de
  désinscription signé est par publication (bon), mais un clic « spam » sur l'une
  supprime globalement (bon pour la réputation, à expliquer au créateur).
- **DKIM copié** : publier les TXT de `qoe.fi` sous `send.qoe.fi` ne vérifie
  rien ; il faut les clés de `send.qoe.fi` lues dans Stalwart.
- **Deux TXT SPF** sur `send.qoe.fi` : échec SPF garanti. Une seule ligne.
- **`A send.qoe.fi` déjà présent** : ne pas ajouter de MX/TXT sans vérifier
  l'usage actuel de cet A, et ne pas le supprimer à l'aveugle.
- **Mixer suivi de clics et envoi** : ne pas faire pointer `List-Unsubscribe` ni
  les liens de désinscription via le redirecteur de clics.
- **Message-ID** : il suit le domaine du `From` (`send.qoe.fi`), bon ; vérifier
  après bascule qu'il ne reste pas `@qoe.fi`.
- **File unique** : un gros envoi de masse peut retarder les confirmations et
  mots de passe. Prévoir une séparation de file ou une priorité pour le
  transactionnel (ou au minimum un plafond de masse).
- **`QOE_PUBLIC_URL`** : doit pointer sur `qoe.fi` (lecteur) et
  `QOE_CONFIRM_BASE_URL` sur `api.qoe.fi` ; un mauvais réglage casse tous les
  liens de confirmation et de désinscription.
- **Environnement de test** : un test avec `SMTP_HOST=mail.qoe.fi` écrit sur
  Internet et engage l'IP. Les outils locaux refusent le distant sans
  `ALLOW_REMOTE=1` ; lire avant de confirmer.

### 4.10 Supervision et modération dans l'admin mail

Mehmoud veut « tout superviser et tout arrêter ». État réel au 2026-12-26 :

**Ce qui existe déjà**

- **Arrêt d'urgence global** : deux interrupteurs (feature flags, console
  `/admin/config`) — `workers-email-kill` (coupe tous les e-mails) et
  `workers-newsletter-dispatch` (coupe les newsletters et parutions, remet les
  brouillons en DRAFT). Ils ne visent **pas** une publication précise.
- **Campagnes staff** (`/admin/campaigns`) : cycle de vie brouillon → soumis →
  approuvé → lancé → **suspendu** / annulé, avec preuve forte (N2) et audit.
  Ce mécanisme ne s'applique **qu'aux campagnes staff**, pas aux newsletters
  des créateurs.
- **File d'abus** (`/admin/reports`, `RiskDecision`) : le verdict
  `pause_sending` ou `suspend` existe et trace la décision, mais il ne coupe
  **pas** les envois : il ne change que le palier de confiance et l'accès des
  clés API (`trust`, `middleware/apikey.go`). Le faire évoluer pour couper aussi
  l'e-mail serait un plus.
- **Suspension de compte** (`User.isSuspended` via `/admin/users`) : bloque le
  compte, mais aucun coupe-feu explicite côté workers d'envoi pour une newsletter
  déjà programmée.
- **Quarantaine API d'une publication** (`POST /v1/admin/publishers/{id}/api-quarantine`) :
  ne concerne que l'API.
- **`/admin/email-health`** : synthèse **globale** sur 30 jours (envois,
  livrés, rebonds durs/mous, plaintes, taux + seuils, abonnés en pause, adresses
  supprimées, clics, liens les plus cliqués), **liste de suppression** filtrable
  par adresse (la portée est affichée : globale ou publication), retrait motivé
  tracé dans `AdminAuditLog` ; capacités `admin.deliveries.read` et
  `admin.subscriptions.write` (N2).
- **`/admin/subscriptions`** : octrois, paiements, litiges, abonnés en pause
  pour inactivité (liste + réactivation), export signé des abonnés.
- **`AdminAuditLog`** : journal générique (qui, quoi, quand, avant/après) déjà
  utilisé par les actions admin.
- **Section suppression** : la liste globale et par publication **existe** dans
  `EmailSuppression` (scope `global` ou `publisher`), mais l'admin ne peut
  qu'afficher et retirer, pas **ajouter** une exclusion pour une publication.

**Ce qui manque (à construire)**

| Besoin | État | À faire |
| --- | --- | --- |
| Bouton **stop** par publication | Absent | Champ `publisherEmailPolicy.enabled/stoppedAt/stoppedReason` ; le résolveur et les workers vérifient ce drapeau **avant** chaque envoi de masse (newsletter, parution, import, campagne liée). Le transactionnel `qoe.fi` n'est pas coupé. |
| **Mise en attente de la première newsletter** | Absent | Pour une publication qui n'a jamais envoyé de masse, la première newsletter passe en `pending_review` au lieu de `SENDING`. Un admin approuve (ou refuse avec motif) ; l'approbation débloque les suivantes (état `firstIssueApprovedAt`). |
| **Plafond par publication** (quotidien et par campagne) | Absent (seulement débit global `NEWSLETTER_RATE_PER_MINUTE`, lot max 200, cooldown 2 h par publication) | `dailyCap` (par jour) et `campaignCap` (par envoi) lus par le worker ; le surplus n'est pas perdu, il est retardé/remis en file, ou marqué `DEFERRED` avec explication. |
| **Plaintes et rebonds par publication** | Absent : la vue est globale | `GET /v1/admin/email-health?publisherId=` + tableau par publication (volume, rebonds durs/mous, plaintes, taux, clics, suppression). Les événements `EmailDeliverabilityEvent` doivent porter `publisherId` (aujourd'hui via le payload `mail-events` ou l'adresse VERP). |
| **Liste d'exclusion globale et par publication** | Lecture + retrait oui ; ajout non | `POST /v1/admin/email-health/suppressions` (email, scope `global`/`publisher`, `publisherId`, motif obligatoire, N2, audit). |
| **Suspendre une publication** (e-mail) | Absent au niveau publication (seule la suspension de compte existe) | Un état `suspended` par publication pour l'e-mail : coupe tous les envois de masse, les brouillons restent, réactivable. Distinct de la suppression et de la quarantaine API. |
| **Journal des décisions** | Audit générique existe | Actions nommées et consultables par publication : `email.publisher.stop`, `.resume`, `.suspend`, `.limits.update`, `email.first_issue.approve/reject`, `email.suppression.add/remove`. Avant/après, acteur, motif, horodatage. |

**Proposition de modèle** (une table ou des colonnes `Publisher` + JSONB, à
trancher au lot) :

```text
PublisherEmailPolicy
  publisherId (PK, FK Publisher)
  enabled            bool      -- false = stop immédiat (bouton stop)
  suspended          bool      -- suspension lourde (distincte du stop)
  stoppedAt, stoppedReason, suspendedAt, suspendedReason
  dailyCap           int       -- 0 = défaut plateforme
  campaignCap        int       -- 0 = défaut plateforme (ex. 10 000)
  firstIssueApprovedAt timestamptz
  prewarmStage       text      -- ex. 'stage1'..'stage4'
  updatedAt, updatedBy
```

Routes admin (capacité dédiée `admin.deliveries.write` ou réutilisation de
`admin.subscriptions.write`, preuve forte N2 pour stop/suspend/approbation) :

- `POST /v1/admin/publishers/{id}/email/stop` / `resume` ;
- `POST /v1/admin/publishers/{id}/email/suspend` / `unsuspend` ;
- `PATCH /v1/admin/publishers/{id}/email/policy` (plafonds, préchauffage) ;
- `GET /v1/admin/email-health?publisherId=…` et
  `GET /v1/admin/email-health/publishers` (classement par taux) ;
- `GET /v1/admin/email-health/events?publisherId=…&type=hard_bounce|complaint` ;
- `POST /v1/admin/email-health/suppressions` ;
- `POST /v1/admin/newsletters/{issueId}/approve` / `reject` (première
  newsletter) ;
- journal : `GET /v1/admin/publishers/{id}/email/audit` (ou filtre du journal
  d'audit existant).

UI : `/admin/email-health` gagne un sélecteur de publication, un bouton stop et
un tableau par publication ; la revue de première newsletter et la suspension
peuvent vivre dans une page « E-mails de la publication » ou dans
`/admin/publishers/{id}`. Chaque action dangereuse demande un motif et affiche
le résultat réel (jamais un « ok » sans relecture).

Coût : le plus gros morceau admin (1 migration, 2–3 handlers, workers à
garder, UI + tests). À faire **après** le cœur d'envoi (§5, étape 4).

### 4.11 Support : où arrivent les réponses des lecteurs

**Aujourd'hui, ce qui se passe réellement** :

- `support@qoe.fi` est un **alias sur `admin@qoe.fi`** dans Stalwart. Les
  réponses aux newsletters (Reply-To par défaut `support@qoe.fi`) arrivent donc
  dans la même boîte que l'administration, les rebonds (`bounce@qoe.fi`, même
  alias) et les rapports DMARC (`rua=mailto:admin@qoe.fi`). Tout se mélange.
- Le champ Pro `emailSettings.replyTo` existe mais n'est posé que sur les
  e-mails d'abonnés (confirmation, bienvenue), **pas sur les newsletters**.
- Pour le support lecteur (compte, paiement, signalement), le lien est déjà
  `support@qoe.fi` dans les pieds de page ; côté site, `/support` est une page
  d'aide et un formulaire (hors e-mail).

**Solution simple recommandée** (deux tuyaux séparés, pas de nouvelle usine) :

1. **Réponses éditoriales** : `Reply-To: reply+<pseudo>@qoe.fi` (avec le nom
   de la publication en nom affiché si le client l'accepte). Dans Stalwart,
   créer l'alias `reply@qoe.fi` (ou un catch-all du local-part `reply+…`) qui
   verse dans une boîte dédiée `reponses@qoe.fi` (ou un alias vers une boîte
   partagée de la rédaction). Le `+<pseudo>` permet de trier automatiquement
   par publication (filtre sur le destinataire ou `X-Original-To`). Si la
   publication a une adresse de réponse propre (option Pro, ou fut un champ
   `contactEmail`), elle prend le pas.
2. **Support plateforme** : `support@qoe.fi` reste pour les comptes et le
   support ; le sortir de `admin@qoe.fi` (boîte dédiée ou transfert vers une
   adresse d'équipe) dès que le volume le justifie. `bounce@` et `dmarc@` ne
   doivent **pas** être lus à la main dans la même boîte : `dmarc@qoe.fi`
   (alias/boîte à part) reçoit les rapports, `bounce@` alimente l'automate.
3. **Ne pas perdre les réponses** : le tri se fait par dossier/étiquette
   (destinataire `reply+…`, publication connue par le pseudo), pas par une
   boîte par publication dans un premier temps. Une boîte par publication
   (ou un transfert vers l'adresse du créateur) est l'étape suivante, pas le
   point de départ.
4. **Ce que le lecteur voit** : dans un client mail, « Répondre » écrit à
   `reply+lemediaclair@qoe.fi` ; personne ne voit `mail.qoe.fi`, `bounce` ni
   l'anti-usurpation. Le pied de page garde `support@qoe.fi` pour les problèmes
   de compte.

Coût : très faible côté code (poser `ReplyTo` sur les newsletters, calculer
l'adresse à partir du pseudo) + deux alias/boîte dans Stalwart. À faire avec le
lot « identité d'expédition ».

### 4.12 Logo dans le mail et BIMI

**Logo dans le corps du mail**

- **Déjà possible** : `Publisher.emailSettings.logoUrl` (offre gratuite, non
  retiré par `ApplyTier`), affiché dans l'en-tête de la coquille ; format
  http(s) validé (`safeEmailURL`), il faut le servir en HTTPS public, avec
  largeur raisonnable (≈ 160–200 px, 2× pour l'écran), `alt` = nom de la
  publication, sans pixel de suivi. Héberger sur l'infra média/CDN existante
  (règle de portabilité : pas d'hôte en dur). Limite : certains clients
  bloquent les images par défaut (Gmail/Outlook) ; l'e-mail reste lisible sans.
- **BIMI** (logo à côté de l'adresse dans Gmail/Apple Mail) : c'est une autre
  chose, par **domaine**, pas par publication.
  - Conditions : DMARC en **rejet strict** (Gmail exige `p=quarantine` avec
    `pct=100` ou `p=reject` ; viser `p=reject` sur le domaine qui affiche le
    logo) ; SPF **ou** DKIM aligné qui passe ; un logo SVG **Tiny P/S** carré
    (sans texte fin, fond plein) hébergé en HTTPS ; un **certificat payant**
    (VMC = logo déposé, ou CMC = logo non déposé exigé par Gmail) délivré par
    un autorité accréditée (Entrust, DigiCert…), renouvelé chaque année ; le
    prix dépend du certificat et du prestataire (ordre de grandeur : plusieurs
    centaines d'euros à ~1 000 €/an — **à chiffrer chez le fournisseur**, ce
    document n'invente pas de tarif).
  - DNS : `default._bimi.send.qoe.fi TXT "v=BIMI1; l=https://…/logo.svg; a=https://…/certificat.pem"`
    (et un enregistrement équivalent sur `_bimi.qoe.fi` si le transactionnel
    affiche aussi un logo ; le sélecteur `default` est le plus courant).
  - **Conséquence multi-publications** : BIMI s'affiche pour le **domaine de
    l'expéditeur**. Avec `pseudo@send.qoe.fi`, toutes les newsletters
    montreraient le même logo (celui de `send.qoe.fi`), pas celui de chaque
    publication. Un logo BIMI par publication exigerait `<pseudo>.send.qoe.fi`
    + un certificat par domaine → coût élevé, à ne pas prévoir maintenant.
  - **Ordre recommandé** : (1) logo dans le corps du mail (déjà là, gratuit) ;
    (2) DMARC `p=reject` sur `send.qoe.fi` après plusieurs semaines propres ;
    (3) BIMI plus tard, quand le domaine est stable, pour l'image de marque
    (BIMI ne rend pas les mails plus délivrables ; il améliore la visibilité et
    la confiance).

### 4.13 File d'attente, priorité et limites

- Aujourd'hui : une file Redis/asynq avec des workers séparés (notifications,
  newsletter, imports, campagnes) mais une **IP et un relais uniques**. Une
  grosse newsletter consomme du temps de worker et du débit SMTP ; le
  transactionnel (mot de passe, confirmation) doit passer devant.
- Recommandations : (a) séparer les files ou donner une **priorité** aux
  e-mails transactionnels ; (b) plafond par publication (quotidien et par
  campagne, §4.10) en plus du débit global ; (c) préchauffage par domaine
  (`send.qoe.fi`) et non plus par IP seule ; (d) surveiller la profondeur de
  file et le retard des confirmations ; (e) en cas de saturation, différer les
  nouvelles tâches de masse plutôt que de les perdre.
- Rappel : l'IP est partagée entre `qoe.fi` et `send.qoe.fi` (§4.1). Un pic de
  masse mal maîtrisé dégrade aussi la délivrabilité transactionnelle.

### 4.14 Consentement, RGPD, plaintes, réputation : compléments

- **Preuves RGPD** : ajouter à `Subscriber` la preuve de consentement (source,
  IP hachée, user-agent, version du texte, date de confirmation déjà présente),
  l'exporter dans la portabilité et prévoir la durée de conservation.
- **Pseudo « à vie » et RGPD** : à la suppression d'une publication, les
  données personnelles et abonnés partent ; le pseudo peut rester sous forme
  d'empreinte anonyme non réattribuable (`retired-<hash>`) afin d'empêcher la
  réutilisation sans conserver de donnée personnelle. À valider juridiquement.
- **Plaintes (FBL)** : `mail-events` accepte `complaint`, mais rien n'alimente
  aujourd'hui (pas de parseur ARF, Stalwart n'émet pas de FBL natif). Prévoir
  une boîte FBL + parseur ou une source externe ; sans cela les plaintes
  restent invisibles et seul le signal de désinscription est disponible.
- **Réputation par publication sur une seule IP** : un domaine par publication
  ne suffit pas à isoler l'IP ; plafonds, coupe-feu, arrêt automatique sur
  seuil, préchauffage et, plus tard, IP dédiée pour la masse.
- **Bounces** : le webhook Stalwart (§4.6) reste à faire ; sans lui, les
  rebonds asynchrones ne remontent pas et `/admin/email-health` affiche des
  zéros trompeurs.
- **Suivi des clics** : garder `api.qoe.fi` au départ ; ne jamais passer
  `List-Unsubscribe` ni les liens de désinscription par le redirecteur.

### 4.15 Vérifications Stalwart spécifiques à ces compléments

- Le domaine `send.qoe.fi` doit être créé dans Stalwart (il ne l'est pas) avec
  ses clés DKIM : vérifier `x:Signature/get` avant de publier les TXT.
- Le local-part `reply+…` et le local-part `bounce+…` demandent un alias ou un
  catch-all sur `qoe.fi`/`send.qoe.fi` dans Stalwart. À défaut de support du
  sous-adressage par Stalwart, créer un alias exact `reply@qoe.fi` et router
  `reply+…@qoe.fi` par une règle de destination (à vérifier dans la version
  0.16.22 avant de s'engager sur le `+`).
- `admin@qoe.fi` est déjà à la fois superadmin, support, bounce et DMARC : à
  mesure que le volume monte, séparer `reponses@qoe.fi`, `support@qoe.fi` et
  `dmarc@qoe.fi` dans Stalwart (aliases/boîtes) sans changer les adresses
  publiques.

---

## 5. Mini-plan par étapes

Ordre retenu : **code → DNS → VPS → admin**, puis mise en service et
préchauffage. Les décisions de Mehmoud restent ouvertes ; à chaque point, la
recommandation est indiquée.

> **Mise à jour après le red-team (`docs/EMAIL-REDTEAM.md`).** Plusieurs
garde-fous sont désormais **bloquants avant lancement** et ne peuvent pas
attendre l'étape 4 : revue de la première newsletter (contenu, nom, pseudo),
assainissement du HTML côté serveur, plafonds par publication + bouton stop
accessible avant le moindre envoi de masse, file/priorité du transactionnel,
reprise des erreurs transitoires (ne pas marquer `FAILED` sur une panne
Stalwart), désinscription disponible même si l'API est dégradée, rétention
étendue aux tables e-mail, et ajout manuel à la liste d'exclusion. Concrètement :
- l'étape 1 (code) intègre en plus : assainissement HTML, garde de revue du
  premier envoi, plafonds et coupe-feu par publication, reprise des échecs
  transitoires, priorité transactionnelle, rétention e-mail, preuves RGPD ;
- l'étape 4 (admin) complète l'existant avec les écrans et routes de ces
  garde-fous ; le fonctionnement minimal (coupe-feu via drapeau/base) doit être
  prêt dès l'étape 1 ;
- l'étape 5 (mise en service) ne commence qu'après validation des « 10
garde-fous minimum » du red-team, et nos propres publications servent de banc
d'essai avant l'ouverture aux créateurs tiers.

### Étape 0 — Décisions à prendre (ouvertes)

1. **Adresse d'envoi fixe** : identifiant (pseudo) choisi une fois, jamais
   réattribué, nom affiché modifiable. **Recommandation : oui, fortement**
   (§2.10).
2. **Adresse de réponse des newsletters** : `reply+<pseudo>@qoe.fi` routé vers
   une boîte éditoriale dédiée, ou adresse Pro du créateur, ou les deux (Pro
   prioritaire sinon `reply+<pseudo>`). **Recommandation : les deux** ; par
   défaut `reply+<pseudo>@qoe.fi` vers une boîte « réponses » séparée de
   `admin@qoe.fi` (§4.11).
3. **VERP** : `bounce+<token>@send.qoe.fi` (précis, plus de travail Stalwart)
   ou `bounce@send.qoe.fi` global (simple, suffisant au début).
   **Recommandation : commencer par `bounce@send.qoe.fi`, prévoir le VERP dans
   le code (champ enveloppe) pour l'activer sans refonte.**
4. **Clés DKIM séparées pour `send.qoe.fi`** : **recommandation oui** (§3.3).
5. **`<pseudo>.send.qoe.fi` par publication** : plus tard, au cas par cas ;
   **ne rien publier en wildcard maintenant** (§3.4).
6. **Modération** : faut-il approuver la première newsletter de **toute**
   publication, ou seulement au démarrage (décision produit) ?
   **Recommandation : première newsletter en attente, puis automatique.**
7. **BIMI** : plus tard, après `p=reject` et chiffrage du certificat (§4.12).
8. **`A send.qoe.fi`** : vérifier l'usage avant de décider de le garder ou
   de le retirer (§3.6).

### Étape 1 — Code (cœur d'envoi et identité)

1. Table `EmailSenderIdentity` (pseudo unique, réservé à vie, tombstones,
   statut actif/suspendu/retiré) + lien depuis `Publisher` + migration
   `PublisherEmailPolicy` (réglages/plafonds, même si l'UI admin vient plus
   tard).
2. **Porte d'entrée unique** `ResolveSender` (From, domaine, List-Id,
   Message-ID, Reply-To, enveloppe) et branchement de tous les workers ;
   suppression des adresses en dur (`noreply@qoe.fi`, `.qoe.fi` de `listIDFor`,
   `DefaultReplyTo` utilisé comme littéral non configurable).
3. Champ `EnvelopeFrom` dans `comms.EmailMessage` (VERP prêt, activable par
   configuration) ; adresse de repli configurable.
4. `Reply-To` par publication (Pro prioritaire, sinon réponse éditoriale,
   sinon `EMAIL_REPLY_TO`).
5. Preuve de consentement RGPD sur `Subscriber` (source, IP hachée,
   user-agent, version du texte) + export.
6. Coupe-feu et plafonds par publication lus par les workers (même sans UI
   admin) ; première newsletter en attente si la décision 6 est validée.
7. Tests listés au §2.11 (identité fixe, mots réservés, repli, non-régression
   transactionnel, plafonds, garde « aucune adresse en dur »).

### Étape 2 — DNS

1. Vérifier l'usage de `A send.qoe.fi`.
2. Créer chez Hetzner DNS : MX `send.qoe.fi → 10 mail.qoe.fi`,
   `TXT send.qoe.fi = v=spf1 a:mail.qoe.fi -all`,
   `TXT _dmarc.send.qoe.fi = v=DMARC1; p=quarantine; rua=mailto:admin@qoe.fi; adkim=r; aspf=r`.
   (Les TXT DKIM viennent de l'étape 3, après génération des clés dans
   Stalwart : ne jamais inventer une clé.)
3. Politique sous-domaines : ajouter `sp=quarantine` puis `sp=reject` à
   `_dmarc.qoe.fi` après recensement des flux ; TXT `v=spf1 -all` sur les
   sous-domaines techniques connus ; null MX `0 .` sur ceux qui ne reçoivent
   pas de courrier (§3.6).
4. Créer les alias/boîtes : `reply@qoe.fi` → boîte « réponses »,
   `support@qoe.fi` séparé de l'admin, `dmarc@qoe.fi` pour les rapports.
5. MTA-STS / TLS-RPT : plus tard, sans effet sur l'envoi (§3.7).

### Étape 3 — VPS / Stalwart

1. Ajouter le domaine `send.qoe.fi` dans Stalwart ; générer RSA + Ed25519,
   noter les sélecteurs et clés publiques ; publier les TXT DKIM exacts puis
   vérifier avec `dig` et un message de test.
2. Créer les alias/catch-all de rebond (`bounce@send.qoe.fi`, et `bounce+…`
   si le VERP est activé) ; vérifier le sous-adressage `reply+…` en 0.16.22.
3. Configurer le webhook `mail-events` (ou le relais de format §4.6) et
   **`QOE_INTERNAL_SECRET`** dans `/var/www/qoe.fi/.env.docker` ; aligner
   l'en-tête secret.
4. Mettre à jour l'environnement de production : `EMAIL_PROVIDER=smtp`,
   `SMTP_HOST=mail.qoe.fi`, `EMAIL_FROM=noreply@qoe.fi`,
   `EMAIL_BULK_DOMAIN=send.qoe.fi`, `EMAIL_REPLY_TO=support@qoe.fi`,
   `EMAIL_BOUNCE_FROM=bounce@send.qoe.fi`,
   `NEWSLETTER_RATE_PER_MINUTE=5` pour le préchauffage.
5. Vérifier logs SMTP, TLS, port 25 sortant, sauvegarde de la config Stalwart
   avant modification.

### Étape 4 — Admin (supervision et arrêt)

1. `GET /v1/admin/email-health?publisherId=` + tableau par publication
   (volume, rebonds, plaintes, taux, clics) ; filtre du journal des
   événements par publication.
2. Bouton **stop** par publication (`POST …/email/stop` + `resume`) et
   suspension lourde ; plafonds quotidien/campagne éditables
   (`PATCH …/email/policy`) ; décision sur la première newsletter
   (`approve`/`reject`).
3. Liste d'exclusion : ajout manuel global ou par publication
   (`POST …/suppressions`), en plus du retrait existant ; filtre par
   publication.
4. Journal des décisions par publication (acteur, motif, avant/après,
   horodatage) via `AdminAuditLog` ; preuve forte N2 sur stop/suspend/approbation.
5. Tests d'interface et d'API : un stop ne coupe que la publication visée ;
   le transactionnel continue ; une publication suspendue ne peut plus envoyer ;
   les plaintes/rebonds sont bien attribués à la bonne publication.

### Étape 5 — Mise en service et préchauffage

1. `pnpm email:sim` vers des boîtes témoins, puis une vraie newsletter à un
   petit lot d'abonnés volontaires ; vérifier Gmail « Afficher l'original » :
   `SPF: PASS`, `DKIM: PASS` `d=send.qoe.fi`, `DMARC: PASS`, `Reply-To`
   correct, `List-Unsubscribe` + `List-Unsubscribe-Post`, `Precedence: bulk`,
   partie texte.
2. Monter le volume par paliers (`NEWSLETTER_RATE_PER_MINUTE` 5 → 10 →
   15–20 → 30), surveiller `/admin/email-health` par publication.
3. Après 2–4 semaines propres : `_dmarc.send.qoe.fi` en `p=reject`, puis
   `sp=reject` sur `qoe.fi` ; ensuite seulement, étudier BIMI.

### Ce qui reste hors périmètre

- IP dédiée ou sous-domaine par publication : plus tard, sur décision.
- MTA-STS / TLS-RPT : plus tard, sans effet sur l'envoi.
- Analyse automatique des rapports DMARC : outil externe ou lot dédié.
- BIMI (certificat payant, par domaine) : après DMARC en rejet et stabilité.
- FBL/plaintes automatiques : parseur ARF ou source externe, plus tard.

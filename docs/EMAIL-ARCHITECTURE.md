# Architecture e-mail qoefi — audit de référence

Document de référence pour l'architecture d'envoi multi-publications
(`qoe.fi` transactionnel + `send.qoe.fi` newsletters). Il complète
[`docs/EMAIL-DELIVERABILITY.md`](EMAIL-DELIVERABILITY.md) (ce qui existe dans le
code), [`docs/EMAIL-INFRA-PLAYBOOK.md`](EMAIL-INFRA-PLAYBOOK.md) (exploitation
Stalwart) et [`docs/EMAIL-TRACKING.md`](EMAIL-TRACKING.md) (suivi).

Dernière mise à jour : 2026-12-26. **Aucune modification de DNS, de Stalwart ni
du code de production n'a été faite pour ce document.** Les constats DNS sont
issus de `dig` réels (résolveurs publics et NS Hetzner) ; les constats code
sont issus du dépôt, branche `dev`.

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

### 1.3 Boîtes et alias existants (Stalwart, état 2026-12-26)

| Adresse | État | Usage |
| --- | --- | --- |
| `admin@qoe.fi` | Compte `admin`, rôle Admin | Superadmin applicatif (seed), destinataire `rua` du DMARC. |
| `support@qoe.fi` | Alias sur `admin@qoe.fi` | `EMAIL_REPLY_TO` par défaut ; reçoit aujourd'hui toutes les réponses lecteurs. |
| `bounce@qoe.fi` | Alias sur `admin@qoe.fi` | Enveloppe `EMAIL_BOUNCE_FROM` actuelle ; commande `RCPT TO` acceptée (250). |
| `relay@qoe.fi` | Compte `relay` (alias `noreply@qoe.fi`) | Compte de soumission applicatif. |
| `send.qoe.fi` | **Absent de Stalwart** | À créer comme domaine (et boîte/alias de rebond) avant tout envoi de masse. |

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
| Sélection de l'expéditeur par publication (`slug@send.qoe.fi`) | **Manque** : la newsletter met le nom de la publication en display name mais une adresse fixe | `apps/api/internal/workers/newsletter.go` (`composeNewsletterEmail`, `buildArticleReleaseEmail`), `import_send.go`, `staff_campaign*.go`, `inactivity.go` |
| Calcul du slug / domaine d'envoi | **Manque** : `Publisher.slug` existe et est unique (`Publisher_slug_key`), mais aucune règle « slug → local-part e-mail » (RFC 5321, mots réservés, longueur 64) | `apps/api/internal/shared/identifier/identifier.go` (denylist existante, réutilisable) |
| Reply-To par publication pour les newsletters | **Partiel** : le champ Pro `emailSettings.replyTo` existe et sert aux e-mails d'abonnés (confirmation, bienvenue), mais il n'est **pas** posé sur les newsletters ni les parutions | `apps/api/internal/workers/email_content.go` (`EmailPrefs.ReplyTo`), `newsletter.go` |
| Adresse de réponse par défaut | Existe : `EMAIL_REPLY_TO`, défaut `support@qoe.fi` | `config.go`, `email_provider.go` (`DefaultReplyTo`) |
| En-tête `List-Id` | Existe mais **codé en dur sur `.qoe.fi`** (`listIDFor`) | `email_content.go` (`listIDFor`) — à passer sur le domaine d'envoi de la publication |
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

Aujourd'hui : `composeNewsletterEmail` et `buildArticleReleaseEmail` prennent
`n.from` (la valeur unique `EMAIL_BULK_FROM`) ; les flux imports, campagnes
staff et rappels d'inactivité prennent aussi `cfg.EmailBulkFrom`. Le display
name est déjà le nom de la publication, ce qui est correct.

Cible : une fonction pure unique, par exemple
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
  `le-media` et `lemedia` donnent deux local-parts distincts (`le-media` et
  `lemedia`), mais une future normalisation par point les confondrait. Garder le
  slug tel quel, sans normalisation, et ne pas casser les renommages : un
  changement de slug change l'adresse d'expédition. **Décision produit à
  prendre** : figer l'adresse à la première newsletter (`senderSlug`), ou la
  laisser suivre le slug.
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

### 3.6 MTA-STS / TLS-RPT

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

- Toujours **à faire**. Aucune configuration Stalwart n'est versionnée dans le
  dépôt.
- Écart de format : Stalwart poste `{"events":[{type:"delivery.*",data:{...}}]}`
  en lot, l'API attend un objet plat `{"event":"hard_bounce","email":"...",...}`
  et répond 400 au format Stalwart.
- Deux options : (a) un petit relais sur le VPS qui traduit chaque événement en
  POST plat vers `https://api.qoe.fi/internal/events/mail-events` avec
  `x-qoe-internal-secret`, et déduit `publisherId` de l'adresse VERP ; ou
  (b) adapter l'API pour accepter le format Stalwart (lot + `delivery.*`) dans
  un lot dédié. L'option (a) est plus rapide à mettre en place et ne touche pas
  au code de production ; l'option (b) est plus propre à long terme (moins de
  pièces mobiles).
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

---

## 5. Mini-plan par étapes

### Étape 0 — Décisions à prendre par Mehmoud

1. **Adresse de réponse des newsletters** : `reply+<slug>@qoe.fi` routé vers
   la boîte rédaction (simple), ou adresse Pro `emailSettings.replyTo`
   (déjà existante, réservée aux créateurs Pro), ou les deux (Pro prioritaire,
   sinon `reply+<slug>`).
2. **VERP** : `bounce+<token>@send.qoe.fi` (comptage par envoi et par
   publication, plus de travail Stalwart) ou `bounce@send.qoe.fi` global avec
   attribution par destinataire (plus simple, suffisant au début).
3. **Stabilité de l'adresse From** : figer le slug d'envoi à la première
   newsletter, ou suivre les renommages de slug.
4. **Clés DKIM séparées pour `send.qoe.fi`** : recommandé (oui/non).
5. **Sous-domaines par publication** (`<slug>.send.qoe.fi`) : confirmer que
   c'est pour plus tard, au cas par cas.
6. **Usage actuel de `A send.qoe.fi`** : à vérifier avant de toucher la zone.

### Étape 1 — DNS et Stalwart (sans code)

1. Vérifier l'usage de `A send.qoe.fi`.
2. Dans Stalwart : ajouter le domaine `send.qoe.fi`, générer RSA + Ed25519,
   noter sélecteurs et clés publiques ; créer l'alias/catch-all de rebond si
   VERP retenu.
3. Chez Hetzner DNS : créer MX `send.qoe.fi → 10 mail.qoe.fi`, TXT SPF
   `v=spf1 a:mail.qoe.fi -all`, TXT `_dmarc.send.qoe.fi`, les deux TXT DKIM
   exacts. Vérifier avec `dig` et un test d'envoi vers une boîte Gmail témoin.
4. Configurer le webhook `mail-events` (ou le relais) et `QOE_INTERNAL_SECRET`.
5. Mettre à jour `.env.docker` : `EMAIL_BULK_FROM=news@send.qoe.fi` (ou
   `EMAIL_BULK_DOMAIN=send.qoe.fi` après l'étape 2), `EMAIL_BOUNCE_FROM`,
   `NEWSLETTER_RATE_PER_MINUTE=5` pour le préchauffage.

### Étape 2 — Code (un lot dédié, testé)

1. Champ `EnvelopeFrom` dans `comms.EmailMessage` + résolution (VERP ou global).
2. Fonction unique `SenderAddressForPublisher` (slug → adresse, mots réservés,
   longueur) + câblage newsletter, parutions, imports, campagnes, inactivité,
   e-mail de test studio.
3. `List-Id` sur le domaine d'envoi ; `Reply-To` éditorial par publication
   (Pro ou `reply+<slug>@qoe.fi`).
4. Migration : `senderSlug`/`senderDomain`, `bulkEnabled`, `replyToEditorial`,
   preuve de consentement (`source`, `ipHash`, `userAgent`, `consentVersion`).
5. Plafond par publication + coupe-feu par publication.
6. `/admin/email-health` : ventilation par publication.
7. Tests : adresse par publication, mots réservés, enveloppe, Reply-To,
   `List-Id`, non-régression transactionnel (`qoe.fi`).

### Étape 3 — Bascule et préchauffage

1. Envoyer avec `email:sim` vers des boîtes témoins, puis une vraie newsletter
   à un petit lot d'abonnés volontaires.
2. Vérifier Gmail « Afficher l'original » : `SPF: PASS`, `DKIM: PASS`
   `d=send.qoe.fi`, `DMARC: PASS`, `Reply-To` correct, `List-Unsubscribe` +
   `List-Unsubscribe-Post`, `Precedence: bulk`, partie texte.
3. Monter le volume par paliers (`NEWSLETTER_RATE_PER_MINUTE` 5 → 10 → 15-20
   → 30), surveiller rebonds/plaintes sur `/admin/email-health`.
4. Après 2–4 semaines propres : `_dmarc.send.qoe.fi` en `p=reject`.

### Ce qui reste hors périmètre

- IP dédiée ou sous-domaine par publication : plus tard, sur décision.
- MTA-STS / TLS-RPT : plus tard, sans effet sur l'envoi.
- Analyse automatique des rapports DMARC : outil externe ou lot dédié.

# Playbook infra e-mail — exploiternotre serveur Stalwart (qoe.fi)

Document de référence pour exploiter le serveur mail auto-hébergé **Stalwart**
de qoe.fi (`mail.qoe.fi`, IP `159.195.110.239`), suivre la réputation et
lancer les envois depuis zéro utilisateur. Il complète
[`docs/EMAIL-DELIVERABILITY.md`](EMAIL-DELIVERABILITY.md) (ce qui existe dans le
code) et [`docs/EMAIL-TEMPLATES.md`](EMAIL-TEMPLATES.md) (inventaire des
modèles).

Règle de rédaction : **on ne documente que ce qui existe réellement dans le
dépôt** ; tout ce qui manque est nommé dans la section « Ce qui manque » plutôt
que supposé en place.

Dernière mise à jour : 2026-12-30 (état réel : `send.qoe.fi` publié, catch-all
et webhook Stalwart en place, adresse d'envoi fixe par publication livrée).
Aucune action DNS ou serveur de production n'est faite par ce document.

---

## 1. État des lieux (ce qui est déjà là / ce qui n'y est pas)

### Déjà en place dans le code

- **Transport SMTP** : `EMAIL_PROVIDER=smtp`, `SMTP_HOST`, `SMTP_PORT`,
  `SMTP_USER`, `SMTP_PASS`, `SMTP_SECURE` (`apps/api/internal/workers/email_provider.go`).
  STARTTLS opportuniste/mandatoire selon l'hôte, TLS implicite sur 465,
  `go-mail` avec repli RFC 2047 et multipart/alternative texte+HTML.
- **Enveloppe et en-têtes** : `EMAIL_FROM` (transactionnel), `EMAIL_BULK_FROM`
  (masse), `EMAIL_REPLY_TO` (défaut `support@qoe.fi`), `EMAIL_BOUNCE_FROM`
  (`Return-Path` / `MAIL FROM`, ex. `bounce@send.qoe.fi`), `Message-ID` aligné
  sur le domaine expéditeur, `Auto-Submitted: auto-generated`,
  `List-Unsubscribe` + `List-Unsubscribe-Post: List-Unsubscribe=One-Click`
  (RFC 8058), `List-Id`, `Precedence: bulk`, `X-Qoefi-Message-Type`.
- **Passerelle d'envoi** (`apps/api/internal/comms/gateway.go`) : contrôle
  `EmailSuppression`, disjoncteur sur pannes transitoires, détection des
  rebonds SMTP 5xx définitifs (`550`, `551`, `552`, `553`, `554`, `5.1.1`,
  « user unknown »…) qui inscrit l'adresse en suppression globale
  `hard_bounce`.
- **File et débit** : `NewsletterWorker` avec lots bornés, dédup par
  destinataire, coupe-feu `workers-newsletter-dispatch`, arrêt d'urgence
  `workers-email-kill`, cooldown 2 h par publication,
  `NEWSLETTER_RATE_PER_MINUTE` (défaut 30).
- **Retours entrants** : `POST /internal/events/mail-events`, protégé par
  `x-qoe-internal-secret` (`QOE_INTERNAL_SECRET`). Événements acceptés :
  `hard_bounce` / `bounce` / `permanent_bounce`, `complaint` /
  `spam_complaint` / `fbl`, `unsubscribe`, `soft_bounce`, `delivered`,
  `deferred`. Les rebonds mous sont journalisés ; le 5e sur 14 jours sans
  livraison supprime globalement l'adresse.
- **Santé e-mail** : `GET /v1/admin/email-health` et console
  `/admin/email-health` (envois, rebonds, plaintes, suppressions, clics,
  seuils) ; rapport SLO `email_deliverability` avec alertes
  `alert-email-bounce-rate` / `-critical` et `alert-email-complaints` /
  `-critical`.
- **Sans pixel d'ouverture** : aucun pixel n'est inséré. Seuls les liens du
  corps des newsletters et parutions passent par `/v1/email/click/{token}`
  (jeton opaque, sans IP ni user-agent).
- **Outils locaux** : `pnpm mail:dev` (puits SMTP `127.0.0.1:1025`),
  `pnpm email:preview`, `pnpm email:test`, et désormais `pnpm email:sim`
  (simulation complète des 8 parcours, voir §8).

### État réel relevé le 2026-12-26 (détail : `docs/EMAIL-DELIVERABILITY.md` §4)

- **Publiés** : `PTR` → `mail.qoe.fi`, `MX 10 mail.qoe.fi`, SPF
  `v=spf1 mx a:mail.qoe.fi ~all`, DMARC
  `v=DMARC1; p=quarantine; rua=mailto:admin@qoe.fi`.
- **DKIM** : Stalwart (0.16.22) signe `qoe.fi` et `send.qoe.fi` avec deux clés
  actives, sélecteurs `v1-rsa-20260831` et `v1-ed25519-20260831`. Leurs TXT sont
  publiés et vérifiés (`default._domainkey.qoe.fi` n'existe pas).
- **`send.qoe.fi` (publié le 2026-12-30)** : `MX 10 mail.qoe.fi`, SPF
  `v=spf1 a:mail.qoe.fi ~all`, DMARC
  `v=DMARC1; p=quarantine; rua=mailto:admin@qoe.fi; adkim=r; aspf=r`, TXT DKIM
  des deux sélecteurs. Dans Stalwart, le domaine `send.qoe.fi` a pour
  `catchAllAddress` `relay@qoe.fi` : le compte de soumission `relay@qoe.fi` peut
  envoyer depuis n'importe quelle adresse `@send.qoe.fi` (les publications,
  `news@`, `bounce@`) sans créer d'alias par publication.
- **Adresses d'envoi par publication** : table `EmailSenderIdentity` (migration
  `00126`), pseudo opaque `p-<8 hex>` généré une fois par publication, jamais
  réattribué (statut `retired` à la suppression), nom affiché = nom de la
  publication. Le worker envoie `From: <nom> <p-xxxx@send.qoe.fi>`.
- **Hors dépôt** : aucune configuration Stalwart versionnée. Stalwart tourne sur
  l'hôte du VPS (`/etc/stalwart/stalwart.env`, UI admin proxée par Caddy sur
  `mail.admin.qoe.fi`). Sélecteur et clé DKIM se lisent dans Stalwart
  (Domaines → `qoe.fi` → signatures DKIM, ou `x:Signature/get`).
- **Webhook** : déclaré dans Stalwart (`x:WebHook` id `jv9jpemuacaa`) vers
  `https://api.qoe.fi/internal/events/mail-events`, activé, événements
  `delivery.delivered`, `delivery.failed`, `delivery.dsn-perm-fail`.
  `POST /internal/events/mail-events` accepte le lot natif Stalwart
  `{"events":[{"type":"delivery.*","data":{...}}]}` en plus de l'objet plat
  historique : aucun relais n'est nécessaire.

---

## 2. Ce qu'il faut vérifier dans Stalwart

À passer en revue sur le VPS mail (interface admin ou CLI Stalwart) avant
chaque période d'envoi importante. Les libellés exacts dépendent de la version
installée ; on note l'intention et la preuve à obtenir.

### Identité et réseau

- [ ] **Hostname** du serveur = `mail.qoe.fi` (utilisé pour EHLO/HELO).
  Preuve : journal SMTP sortant ou `telnet mail.qoe.fi 25` → bannière
  `220 mail.qoe.fi …`.
- [ ] **PTR / reverse DNS** de `159.195.110.239` → `mail.qoe.fi`, et `A` de
  `mail.qoe.fi` → `159.195.110.239` (si IPv6 active : `AAAA` + `PTR` IPv6
  cohérents). Preuve : `dig -x 159.195.110.239` et `dig +short mail.qoe.fi`.
- [ ] **Ports** : 25 sortant autorisé (souvent bloqué par défaut chez un
  hébergeur — à demander au fournisseur), 25 entrant pour recevoir MX, 465/587
  pour la soumission authentifiée. Preuve : test SMTP sortant réel vers Gmail.
- [ ] **TLS** : certificat valide pour `mail.qoe.fi` sur 465/587/25 (ACME ou
  fourni), renouvellement automatique vérifié. Preuve : `openssl s_client
  -connect mail.qoe.fi:465 -servername mail.qoe.fi` → date d'expiration.
- [ ] **Pas de relais ouvert** : la soumission exige une authentification
  (465/587) ; le port 25 entrant n'accepte que les domaines hébergés.
  Preuve : tentative `RCPT TO` externe sans auth → refus.
- [ ] **Mise à jour** de Stalwart et sauvegarde de sa configuration avant toute
  modification.

### Expédition et signature

- [ ] **DKIM** : clés générées dans Stalwart pour `qoe.fi` et, si les envois
  de masse partent de `send.qoe.fi` (`EMAIL_BULK_FROM`), pour `send.qoe.fi`.
  Noter pour chaque clé le **sélecteur** et la **clé publique** — ils doivent
  correspondre exactement aux TXT DNS `<_selecteur>._domainkey.*`. Preuve :
  e-mail reçu avec `DKIM-Signature` et `d=` attendu, validation DKIM PASS.
- [ ] **Alignement de l'enveloppe** : si `EMAIL_BOUNCE_FROM=bounce@send.qoe.fi`,
  l'enveloppe SPF passe sur `send.qoe.fi` et le DKIM doit être aligné avec le
  domaine `From` (relaxed). Sinon vérifier que le `MAIL FROM` appartient bien à
  un domaine couvert par le SPF.
- [ ] **Politique de file** : limite de retry et durée de vie des messages,
  quotas par expéditeur, limitation de débit sortant. Objectif : un pic de
  newsletter ne sature pas la file transactionnelle.
- [ ] **Séparation transactionnel / masse** : soit deux domaines d'envoi
  (`qoe.fi` / `send.qoe.fi`), soit au minimum deux expéditeurs et un suivi
  distinct. Vérifier que Stalwart signe et gère le batching sans réécrire les
  en-têtes `List-Unsubscribe`.
- [ ] **Webhook retours** : déclarer le webhook Stalwart vers
  `POST https://api.qoe.fi/internal/events/mail-events` avec l'en-tête
  `x-qoe-internal-secret: $QOE_INTERNAL_SECRET` (procédure exacte §11.1). Les
  événements `delivered`, `delivery.failed` et `delivery.dsn-perm-fail` sont
  émis si on les liste explicitement. En l'absence de hook configuré, la
  détection SMTP 5xx de `comms.Gateway` couvre les rebonds durs synchrones,
  mais **pas** les plaintes ni les rebonds asynchrones.
- [ ] **Journalisation** : conserver les journaux SMTP sortants (expéditeur,
  destinataire, code SMTP, Message-ID) assez longtemps pour diagnostiquer un
  rebond ou une plainte. Vérifier qu'ils ne contiennent pas de contenu
  sensible inutile.

---

## 3. DNS de référence

Valeurs **à vérifier et poser chez le gestionnaire DNS** ; ne jamais inventer
de clé DKIM. Une seule ligne SPF par nom (10 recherches DNS maximum).

| Type | Nom | Valeur attendue / à confirmer |
| --- | --- | --- |
| `A` | `mail.qoe.fi` | `159.195.110.239` (vérifier l'IP egress réelle du VPS mail) |
| `AAAA` | `mail.qoe.fi` | seulement si IPv6 active et PTR IPv6 posé |
| `PTR` | `159.195.110.239` | `mail.qoe.fi` (chez l'hébergeur du VPS) |
| `MX` | `qoe.fi` | priorité `10` → `mail.qoe.fi` |
| `TXT` | `qoe.fi` | un seul SPF, ex. `v=spf1 mx a:mail.qoe.fi ~all` (état actuel annoncé). Passer à `-all` seulement après validation complète des flux. |
| `TXT` | `send.qoe.fi` | si `EMAIL_BULK_FROM` utilise ce domaine : `v=spf1 a:mail.qoe.fi ip4:159.195.110.239 -all` (une seule ligne SPF), sinon pas de SPF orphelin. |
| `TXT` | `<selecteur>._domainkey.qoe.fi` | `v=DKIM1; k=rsa; p=<clé publique lue dans Stalwart>` |
| `TXT` | `<selecteur>._domainkey.send.qoe.fi` | idem si le sous-domaine d'envoi de masse est utilisé |
| `TXT` | `_dmarc.qoe.fi` | **état actuel publié** : `v=DMARC1; p=quarantine; rua=mailto:admin@qoe.fi` |
| `TXT` | `_dmarc.send.qoe.fi` | optionnel mais recommandé si `send.qoe.fi` existe : même politique ou `p=quarantine; rua=mailto:admin@qoe.fi` |

Adresse de secours `unsubscribe@qoe.fi` : ce n'est **pas** un nouvel
enregistrement DNS — le MX de `qoe.fi` (`10 mail.qoe.fi`) couvre déjà le domaine.
C'est soit un alias sur la boîte `admin@qoe.fi` dans Stalwart, soit une boîte
dédiée lue par le support. Procédure exacte : §11.2. Aucun changement DNS n'est
nécessaire (ni pour `unsubscribe@`, ni pour `support@` / `bounce@`).

État réel au 2026-12-30 : PTR, MX de `qoe.fi` et `send.qoe.fi`, SPF des deux
domaines, DMARC des deux domaines et les deux TXT DKIM
(`v1-rsa-20260831`, `v1-ed25519-20260831`) sur `qoe.fi` et `send.qoe.fi` sont
publiés et vérifiés. `EMAIL_BULK_FROM=news@send.qoe.fi` et
`EMAIL_BOUNCE_FROM=bounce@send.qoe.fi` sont actifs.

Manquent encore (optionnels) : SPF sur le nom d'hôte `mail.qoe.fi` (le HELO
n'annonce pas de SPF : `SPF_HELO_NONE`, 0,001 point SpamAssassin), MTA-STS /
TLS-RPT (`_mta-sts.qoe.fi`, `_smtp._tls.qoe.fi`).

Recommandations :

- **`rua=mailto:admin@qoe.fi` doit être relevé** : sans lecture des rapports
  DMARC, `p=quarantine` vous aveugle sur les flux légitimes cassés. Une boîte
  dédiée (`dmarc@qoe.fi`) ou un alias vers `admin@qoe.fi` est plus simple à
  suivre. Aujourd'hui, rien dans le dépôt ne collecte ni n'analyse ces
  rapports.
- **Progression DMARC** : rester en `p=quarantine` (ou revenir à `p=none` +
  `pct=25` en phase d'observation) tant que SPF et DKIM alignés ne sont pas
  proches de 100 % sur plusieurs semaines. Ne pas passer à `p=reject` avant
  d'avoir vérifié tous les flux (transactionnel, masse, e-mails GoTrue/Supabase
  s'ils sortent par un autre chemin).
- **MTA-STS / TLS-RPT** (optionnel) : utiles une fois le flux TLS stable, mais
  aucun mécanisme du dépôt ne les gère aujourd'hui.
- **Cohérence d'alias** : `EMAIL_REPLY_TO` (défaut `support@qoe.fi`) doit
  pointer vers une boîte lue. Un `Reply-To` mort dégrade la confiance et perd
  les réponses.

Vérifications :

```bash
dig +short A mail.qoe.fi
dig -x 159.195.110.239
dig +short MX qoe.fi
dig +short TXT qoe.fi
dig +short TXT _dmarc.qoe.fi
dig +short TXT <selecteur>._domainkey.qoe.fi
```

---

## 4. Variables d'environnement de production (Stalwart)

| Variable | Rôle | Remarque |
| --- | --- | --- |
| `EMAIL_PROVIDER` | `smtp` | Sans cette valeur, le drain et les workers e-mail sont inactifs. |
| `SMTP_HOST` / `SMTP_PORT` | `mail.qoe.fi` / `465` ou `587` | 465 → `SMTP_SECURE=true`, 587 → STARTTLS. |
| `SMTP_USER` / `SMTP_PASS` | identifiants de soumission Stalwart | Compte dédié à l'application ; ne pas réutiliser une boîte personnelle. |
| `EMAIL_FROM` | `noreply@qoe.fi` | Transactionnel. |
| `EMAIL_BULK_FROM` | `news@send.qoe.fi` | Envois de masse ; doit exister et avoir SPF/DKIM si utilisé. |
| `EMAIL_REPLY_TO` | `support@qoe.fi` | Boîte réellement lue. |
| `EMAIL_BOUNCE_FROM` | `bounce@send.qoe.fi` | Optionnel, enveloppe `Return-Path`. Créer l'alias/catch-all. |
| `NEWSLETTER_UNSUB_SECRET` | secret ≥ 32 caractères | Exigé au démarrage si l'e-mail est activé ; signe confirm/unsub/keep. |
| `QOE_INTERNAL_SECRET` | secret aléatoire | Protège `/internal/events/mail-events`. |
| `NOTIFICATION_DELIVERY_ENABLED` | `true` | Drain des notifications. |
| `NEWSLETTER_RATE_PER_MINUTE` | `5`→`30` selon préchauffage | Voir §6. |
| `QOE_PUBLIC_URL` / `QOE_CONFIRM_BASE_URL` / `QOE_STUDIO_URL` | origines publiques | Liens des e-mails. |
| `QOE_EMAIL_LOCALES` | `fr,en` (défaut) | Langues des modèles. |

---

## 5. Suivre la réputation et la délivrabilité

### Indicateurs déjà outils dans le produit

- `/admin/email-health` (fenêtre 30 jours) : envois enregistrés, événements
  `delivered` / `hard_bounce` / `soft_bounce` / `complaint`, taux de rebond et
  de plainte, suppressions, clics (sans pixel).
- Seuils codés : **rebond > 2 % vigilance, > 5 % critique** ; **plainte
  > 0,1 % vigilance, > 0,3 % critique**. Alertes dashboard et SLO
  `email_deliverability`.
- **Limite à connaître** : les taux ne valent que si les événements arrivent.
  Sans webhook Stalwart configuré, `delivered`, `complaint` et les rebonds
  asynchrones restent à zéro. Vérifier la configuration du hook avant de se
  fier aux chiffres.

### À suivre manuellement (non automatisé dans le dépôt)

- **Rapports DMARC (`rua`)** : les collecter dans la boîte `admin@qoe.fi` (ou
  `dmarc@qoe.fi`) et les analyser (outil externe type parsedmarc, dmarcian,
  ou relevé périodique). Surveiller : SPF/DKIM alignés, sources inconnues,
  échecs sur les flux transactionnels.
- **Plaintes (FBL)** : surveiller les plaintes Gmail/Outlook ; le circuit
  `mail-events` accepte `complaint`/`fbl` et supprime globalement l'adresse.
  Aucun parseur ARF n'est présent dans le dépôt : la remontée dépend de la
  configuration Stalwart ou d'un outil externe.
- **Boîtes de postmaster** : inscrire `qoe.fi` et `send.qoe.fi` dans Google
  Postmaster Tools et Microsoft SNDS (réputation, taux de plaintes, erreurs
  d'authentification). Aucun connecteur automatique n'existe : consultation
  manuelle.
- **Listes noires** : vérifier l'IP `159.195.110.239` (et le domaine) chez
  Spamhaus ZEN, Barracuda, SpamCop, Sorbs avant le lancement puis
  régulièrement. Utiliser la vérification DNSBL de MXToolbox ou `dig` sur
  `zen.spamhaus.org`. Aucune surveillance périodique automatique n'est en
  place.
- **Tests de livraison externes** : mail-tester.com, plus envoi vers des
  boîtes témoins maîtrisées (Gmail, Outlook, Yahoo, Proton, iCloud, OVH).
  Vérifier dans « Afficher l'original » : `SPF: PASS`, `DKIM: PASS` (avec le
  bon `d=`), `DMARC: PASS`, `List-Unsubscribe` + `List-Unsubscribe-Post`,
  `Precedence: bulk` sur la masse, `Reply-To`, partie `text/plain`.
  Attention : un test mail-tester ou vers une boîte externe compte dans la
  réputation de l'IP et nécessite `EMAIL_SIM_ALLOW_REMOTE=1` pour l'outil de
  simulation.

---

## 6. Pré lacunes : préchauffage quand on part de 0 utilisateur

Le code applique déjà : lots bornés, dédup, cooldown 2 h par publication,
temporisation entre messages, `NEWSLETTER_RATE_PER_MINUTE`.

| Période | Volume indicatif de masse | `NEWSLETTER_RATE_PER_MINUTE` |
| --- | --- | --- |
| Jours 1–3 | 50–100 / jour au total | `5` |
| Jours 4–7 | 200–500 / jour | `10` |
| Semaine 2 | 1 000–2 000 / jour | `15–20` |
| Semaine 3 | doubler progressivement jusqu'au volume réel | `30` (défaut) |

Règles pratiques pour Stalwart (IP dédiée) :

- Vérifier que l'IP n'est sur aucune liste noire avant le premier envoi réel.
- Commencer par des volumes faibles et réguliers vers les boîtes témoins
  (Gmail, Outlook, Yahoo, Proton, iCloud, OVH), puis élargir.
- Isoler autant que possible le transactionnel (`qoe.fi`) de la masse
  (`send.qoe.fi`) ; ne pas envoyer de rafale de masse pendant la montée en
  charge du transactionnel.
- Surveiller chaque jour : rebonds < 2 % (viser < 1 %), plaintes < 0,1 %
  (viser < 0,05 %), DMARC aligné. Au moindre dépassement : baisser
  `NEWSLETTER_RATE_PER_MINUTE`, purger les inactifs, ne pas augmenter le
  volume.
- Ne jamais importer de liste achetée : seuls les abonnés confirmés
  (`confirmedAt` non nul) et non supprimés partent.
- Les tests et simulations internes ne doivent pas partir en masse vers des
  adresses publiques : utiliser `pnpm email:sim` vers vos propres boîtes.

---

## 7. Pièges classiques

- **Deux TXT SPF sur le même nom** : échec SPF garanti. Fusionner en une ligne
  (≤ 10 recherches DNS).
- **PTR absent ou différent du hostname** : pénalité immédiate chez Gmail et
  Outlook. `PTR` = `mail.qoe.fi` = nom EHLO.
- **DKIM non aligné** : clé Stalwart avec un sélecteur, DNS avec un autre ;
  ou `From` sur `send.qoe.fi`, signature sur `qoe.fi` sans alignement relaxed.
  Après toute rotation de clé Stalwart, mettre à jour le TXT DNS.
- **`EMAIL_BULK_FROM` sur un domaine non configuré** : `news@send.qoe.fi`
  sans SPF/DKIM/MX ni boîte → rebonds et DMARC en échec. Vérifier l'existence
  de `send.qoe.fi` avant de l'activer.
- **Webhook mail-events non configuré** : le tableau `/admin/email-health`
  affiche des zéros trompeurs ; les plaintes ne suppriment personne.
- **`QOE_INTERNAL_SECRET` absent ou divergent** : le webhook renvoie `403`.
- **Relais ouvert ou port 25 entrant mal filtré** : spam incoming, blacklist
  rapide. Désactiver le relais non authentifié.
- **Boîte `rua` / `support@qoe.fi` inexistante ou non lue** : perte des
  rapports DMARC et des réponses lecteurs.
- **DMARC `p=reject` trop tôt** : rejet d'e-mails légitimes encore mal signés.
- **Volume soudain** : passer de 0 à des milliers d'envois le même jour
  déclenche filtrage et blocage temporaire. Suivre §6.
- **Adresse de publication inconnue du destinataire** : chaque nouvelle
  publication a une adresse neuve (`p-xxxx@send.qoe.fi`). Le filtre du
  destinataire ne connaît ni l'adresse ni son historique ; un premier message
  au contenu de test, envoyé en double à quelques secondes d'intervalle, part
  souvent en indésirable même avec SPF/DKIM/DMARC PASS. Ce n'est pas un défaut
  d'authentification : envoyer un seul message réel (HTML + texte, lien de
  désinscription, `List-Unsubscribe`), espacer les essais, et demander au
  destinataire de classer l'expéditeur comme légitime (ou l'ajouter à ses
  contacts) pour apprendre au filtre que l'adresse est légitime. Ne pas
  contourner par des sujets « test » ni par des envois identiques répétés.
- **En-tête `X-Mailer` banal** : SpamAssassin note `XM_RANDOM` (+2,5) sur une
  valeur peu connue (ex. `qoe-worker`). Le transport n'émet plus de `X-Mailer`
  (mesuré le 2026-12-30 sur mail-tester : 8,7/10 avec, 10/10 sans).
- **`List-Id` sans chevrons** : RFC 2919 attend un msg-id entre `<…>`
  (`<p-xxxx.send.qoe.fi>`). Corrigé dans le transport (SMTP et Resend).
- **Confondre les environnements** : un test avec `SMTP_HOST=mail.qoe.fi`
  écrit vers Internet et engage la réputation de l'IP. L'outil `email:sim`
  refuse le distant sans `EMAIL_SIM_ALLOW_REMOTE=1`, et `email:test` exige
  `EMAIL_TEST_ALLOW_REMOTE=1` ; lire la sortie avant de confirmer.
- **SMS/notifications sans `NEWSLETTER_UNSUB_SECRET`** : aucun lien signé
  (fail-closed), donc pas de désinscription en un clic dans les e-mails.
- **Attendre un pixel d'ouverture** : il n'y en a pas (décision produit). Le
  suivi repose sur les clics, les retours et les désinscriptions.

---

## 8. Outil de simulation complet (`pnpm email:sim`)

Rejoue les 8 parcours du produit vers **vos propres boîtes de test**, sans
base ni écriture applicative :

1. `signup-welcome` — e-mail de bienvenue (`subscriber.welcome`) ;
2. `newsletter-confirm` — double opt-in avec lien signé ;
3. `password-reset` — modèle GoTrue `recovery` (`docker/gotrue-templates/`) ;
4. `notification` — notification « j'aime » ;
5. `article-release` — parution d'article (`newsletter.article_published`) ;
6. `newsletter` — newsletter complète (`creator.newsletter`) ;
7. `unsubscribe-one-click` — lien + en-têtes RFC 8058 ;
8. `hard-bounce-simulated` — rapport de rebond dur envoyé à votre boîte,
   avec le payload webhook simulé ; **aucune écriture en `EmailSuppression`**.

### Lancer en local (puits SMTP, aucun envoi Internet)

```bash
pnpm mail:dev                                        # terminal 1
EMAIL_SIM_TO="moi@exemple.test" pnpm email:sim       # terminal 2
```

Les messages sont capturés dans `.mail-outbox/*.eml` et le rapport est écrit
dans `.mail-sim/report.json`.

### Lancer vers le vrai Stalwart (envoi réel vers vos boîtes)

```bash
EMAIL_SIM_TO="moi@gmail.com,moi@proton.me" \
EMAIL_SIM_ALLOW_REMOTE=1 \
EMAIL_PROVIDER=smtp SMTP_HOST=mail.qoe.fi SMTP_PORT=465 SMTP_SECURE=true \
SMTP_USER=... SMTP_PASS=... \
EMAIL_FROM=noreply@qoe.fi EMAIL_BULK_FROM=news@send.qoe.fi \
pnpm email:sim
```

### Garde-fous

- Destinataires : **uniquement** la liste `EMAIL_SIM_TO` (1 à 3 adresses) ;
  aucune autre adresse n'est jamais utilisée.
- Volume : `EMAIL_SIM_MAX` (défaut 24, plafond dur 50) ; 8 scénarios par
  adresse, donc prévoir au moins 8 par adresse.
- Envoi distant (Stalwart ou Resend) refusé sans `EMAIL_SIM_ALLOW_REMOTE=1`.
- `--dry-run` construit et liste tout sans envoyer ; `--only=id,id` limite les
  scénarios ; `--list` liste les identifiants ; `--report=chemin` change le
  fichier de rapport.

---

## 9. Checklist du jour du lancement

1. [ ] `dig` : `A`, `PTR`, `MX`, un seul TXT SPF, DKIM `p=` non vide, DMARC
   `_dmarc.qoe.fi` lisible. Vérifier l'IP egress réelle du VPS mail.
2. [ ] Stalwart : certificat valide, ports 25/465/587, auth obligatoire,
   pas de relais ouvert, clé DKIM pour chaque domaine d'envoi.
3. [ ] `support@qoe.fi` (et `admin@qoe.fi` ou `dmarc@qoe.fi` pour `rua`)
   joignables et relevées.
4. [ ] Variables de production relues : `EMAIL_PROVIDER=smtp`, identifiants,
   `EMAIL_FROM`, `EMAIL_BULK_FROM`, `EMAIL_BOUNCE_FROM`, `EMAIL_REPLY_TO`,
   `NEWSLETTER_UNSUB_SECRET`, `QOE_INTERNAL_SECRET`,
   `NOTIFICATION_DELIVERY_ENABLED=true`, `NEWSLETTER_RATE_PER_MINUTE=5`.
5. [ ] Webhook Stalwart pointé vers `/internal/events/mail-events` avec le bon
   secret (§11.1) ; test contrôlé avec une adresse de test (ou sur staging) :
   réponse `200` et entrée dans `EmailSuppression` attendue. Alias
   `unsubscribe@qoe.fi` créé sur `admin@qoe.fi` (§11.2).
6. [ ] `pnpm email:preview` : relire les modèles (liens, textes, pieds de
   page).
6 bis. [ ] DKIM publié et vérifié (aujourd'hui absent) ; si `EMAIL_BULK_FROM`
   utilise `send.qoe.fi`, ce sous-domaine existe avec SPF/DKIM, sinon rester sur
   `@qoe.fi`.
6 ter. [ ] Relais (ou adaptation) du webhook Stalwart en place et testé, pour
   que rebonds/plaintes arrivent réellement dans `EmailSuppression`.
7. [ ] `EMAIL_SIM_TO=... EMAIL_SIM_ALLOW_REMOTE=1 … pnpm email:sim` : recevoir
   les 8 parcours dans vos boîtes ; contrôler SPF/DKIM/DMARC, désinscription
   en un clic, absence de pixel, version texte.
8. [ ] Test mail-tester (une seule fois, adresse temporaire) et envoi vers une
   boîte Gmail/Outlook témoin : score et authentification PASS.
9. [ ] Vérifier l'IP sur les listes noires (Spamhaus, Barracuda, SpamCop).
10. [ ] Activer Google Postmaster Tools / Microsoft SNDS pour `qoe.fi` (et
    `send.qoe.fi` si utilisé).
11. [ ] Ouvrir `/admin/email-health` : vérifier que les événements arrivent et
    que les seuils sont à zéro.
12. [ ] Premier envoi de masse réel à volume réduit (≤ 100/jour,
    `NEWSLETTER_RATE_PER_MINUTE=5`), puis augmenter selon §6 en surveillant
    rebonds et plaintes chaque jour.
13. [ ] Documenter les sélecteurs DKIM et l'IP egress retenus dans ce
    playbook (section 3) pour la prochaine rotation.

---

## 11. Webhook `mail-events` et adresse `unsubscribe@qoe.fi` — marche à suivre

Cette section est la procédure **côté VPS** (non jouée par le dépôt ; à
exécuter par l'ops avec les droits Stalwart). Version de Stalwart visée :
0.16.x (celle installée, 0.16.22).

### 11.1 Déclarer le webhook Stalwart vers `mail-events`

Côté API (déjà dans le dépôt) :

- route : `POST /internal/events/mail-events`, publique sur
  `https://api.qoe.fi/internal/events/mail-events` (le proxy Caddy transmet
  `/internal/*` au service `api`) ;
- en-tête obligatoire : `x-qoe-internal-secret: <valeur de QOE_INTERNAL_SECRET>`
  (même valeur dans `/var/www/qoe.fi/.env.docker` et dans Stalwart) ;
- corps accepté : lot Stalwart
  `{"events":[{"id":"…","createdAt":"…","type":"delivery.failed","data":{"to":["…"],"details":"…"}}]}`
  (lu sans relais). Traduction interne : `delivery.delivered` → `delivered`,
  `delivery.dsn-perm-fail` / `delivery.failed` avec code 5xx ou
  `permanent` → `hard_bounce` (suppression globale), `delivery.failed`
  transitoire → `soft_bounce`, `complain*`/`spam*`/`fbl*` → `complaint`,
  `unsubscrib*` → `unsubscribe`. Un événement non reconnu est ignoré sans faire
  échouer le lot (réponse `200`).

Dans l'UI admin Stalwart (`https://mail.admin.qoe.fi`) :

1. **Settings › Telemetry › Webhooks**, puis créer un webhook.
2. `url` = `https://api.qoe.fi/internal/events/mail-events`.
3. `httpHeaders` = `{"x-qoe-internal-secret": "<valeur de QOE_INTERNAL_SECRET>"}`
   (en-tête personnalisé, pas d'authentification Basic/Bearer).
4. `events` = liste explicite (les jokers ne sont pas acceptés) :
   `delivery.delivered`, `delivery.failed`, `delivery.dsn-perm-fail` ;
   `eventsPolicy` = `include`.
5. `level` = `info` (défaut), `enable` = vrai. Laisser `signatureKey` à
   `None` (l'API vérifie le secret partagé, pas une signature HMAC).

Équivalent CLI (`stalwart-cli`) — adapter l'id du domaine et la secret :

```bash
stalwart-cli create WebHook \
  --field url=https://api.qoe.fi/internal/events/mail-events \
  --field 'events={"delivery.delivered":true,"delivery.failed":true,"delivery.dsn-perm-fail":true}' \
  --field eventsPolicy=include \
  --field 'httpHeaders={"x-qoe-internal-secret":"<valeur de QOE_INTERNAL_SECRET>"}' \
  --field 'httpAuth={"@type":"Unauthenticated"}' \
  --field 'signatureKey={"@type":"None"}'
stalwart-cli query WebHook
```

Équivalent JMAP : `x:WebHook/set` avec les mêmes champs (`create`).

Vérification :

```bash
# Depuis le VPS : envoi d'un lot simulé (remplace <secret> et une adresse de test)
curl -sS -o /dev/null -w '%{http_code}\n' \
  -H 'content-type: application/json' \
  -H "x-qoe-internal-secret: <secret>" \
  -d '{"events":[{"type":"delivery.dsn-perm-fail","data":{"to":["test@example.test"],"details":"550 test"}}]}' \
  https://api.qoe.fi/internal/events/mail-events
```

Attendu : `200` avec `"accepted":true`. Attention : un `delivery.dsn-perm-fail`
réel sur une adresse de test crée une ligne `EmailSuppression` (rebond dur
`hard_bounce`) — utiliser une adresse jetable ou retirer la ligne ensuite depuis
`/admin/email-health`. Vérifier aussi que `/admin/email-health` remonte un
`lastEventAt` récent (alerte `eventsStale` sinon).

Pour les plaintes (FBL) et désinscriptions : elles n'ont pas d'événement natif
Stalwart. Les désinscriptions en un clic passent par la route signée
`/v1/newsletters/unsubscribe` ; les plaintes restent à brancher (pas de parseur
ARF dans le dépôt) ou à envoyer en lot `{"event":"complaint",...}`.

### 11.2 Adresse `unsubscribe@qoe.fi` (lien `List-Unsubscribe` de secours)

L'en-tête `List-Unsubscribe` des newsletters porte l'URL signée **et** une
adresse de secours `mailto:unsubscribe@qoe.fi` (`internal/workers/email_provider.go`).
Elle sert si l'API ou le lien signé est indisponible. Aucun changement DNS
n'est requis (`qoe.fi` a déjà `MX 10 mail.qoe.fi`). Préparer la réception dans
Stalwart :

- **Recommandé (même modèle que `support@` et `bounce@`)** : ajouter l'alias
  `unsubscribe@qoe.fi` sur le compte `admin@qoe.fi`. UI : **Management ›
  Directory › Accounts**, ouvrir `admin@qoe.fi`, ajouter dans `aliases` une
  entrée `unsubscribe` sur le domaine `qoe.fi` (`enabled` = vrai en 0.16).
- **Équivalent JMAP** (remplacer `<account-id>` et `<domain-id>` lus par
  `x:Account/get` / `x:Domain/get`) :

  ```json
  {"using":["urn:ietf:params:jmap:core","urn:stalwart:jmap"],
   "methodCalls":[["x:Account/set",{"update":{"<account-id>":{
     "aliases/1":{"name":"unsubscribe","domainId":"<domain-id>","enabled":true}}}},"c1"]]}
  ```

- **Ou boîte dédiée** : créer `unsubscribe@qoe.fi` comme compte et la faire lire
  par le support.

Traitement côté support : une demande reçue sur `unsubscribe@qoe.fi` doit être
ajoutée à la liste d'exclusion ou désinscrite manuellement (écran
`/admin/email-moderation` → liste d'exclusion, ou `/admin/email-health`). Aucun
parseur automatique de cette boîte n'existe dans le dépôt.

---

## 10. Ce qui manque (à faire plus tard, nommé)

- **Configuration Stalwart non versionnée** : aucun fichier d'infra dans le
  dépôt (install, sauvegarde, sélecteurs DKIM, hook webhook). Tout est manuel
  sur le VPS (`/etc/stalwart/stalwart.env`, UI `mail.admin.qoe.fi`).
- **DKIM manquant et `send.qoe.fi` non publié** : action prioritaire avant tout
  envoi réel (voir §2, §3 et `docs/EMAIL-DELIVERABILITY.md` §4.2).
- **Collecte et analyse des rapports DMARC** : aucune ingestion de `rua` ;
  `admin@qoe.fi` reçoit les rapports sans outil de synthèse.
- **Surveillance blacklist / Postmaster / SNDS** : aucune automatisation ni
  alerte.
- **FBL / ARF** : le circuit `mail-events` accepte `complaint`/`fbl`, mais
  aucun parseur ARF ni intégration de boucle de plainte n'est dans le dépôt.
- **Webhook Stalwart encore à déclarer côté VPS** : l'API accepte le lot
  `{"events":[...]}` (plus de relais nécessaire), mais la configuration Stalwart
  elle-même reste à faire sur l'hôte (§11.1).
- **Signature du webhook Stalwart** : authentification par secret partagé
  (`x-qoe-internal-secret`), pas de signature par requête (contrairement au
  webhook Resend signé Svix).
- **Événement `delivered`** : accepté par `mail-events`, mais Stalwart ne
  l'émet que si configuré explicitement ; sinon les taux de rebond/plainte
  n'ont pas de dénominateur fiable.
- **MTA-STS / TLS-RPT / BIMI** : non gérés.
- **Simulation** : elle couvre les 8 parcours sans base ni écriture, mais ne
  teste pas les files asynq, les préférences utilisateur, ni le webhook réel
  (le rebond dur est un rapport, pas un aller-retour HTTP). Les tests de bout
  en bout avec base restent du ressort des tests Go/DB existants.

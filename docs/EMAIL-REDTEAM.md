# Red-team de l'architecture e-mail qoefi

Revue adverse de l'architecture décrite dans
[`docs/EMAIL-ARCHITECTURE.md`](EMAIL-ARCHITECTURE.md), aux côtés de
[`docs/EMAIL-DELIVERABILITY.md`](EMAIL-DELIVERABILITY.md),
[`docs/EMAIL-INFRA-PLAYBOOK.md`](EMAIL-INFRA-PLAYBOOK.md) et
[`docs/EMAIL-TRACKING.md`](EMAIL-TRACKING.md).

Objectif : trouver ce qui manque, ce qui casse, ce qui coûtera cher plus tard.
Règle : on ne décrit comme « existant » que ce qui est réellement dans le dépôt
(branche `dev`, état 2026-12-26) ; le reste est signalé « manque ». Aucune
implémentation n'est faite dans ce tour ; aucuns DNS, Stalwart ou code de
production ne sont modifiés.

Chaque point suit le même format : **Déjà couvert** / **Manque** / **Risque
concret** (une phrase, effet réel) / **Contre-mesure** / **Quand** (bloquant
avant lancement, important, plus tard).

---

## 1. BLOQUANT AVANT LANCEMENT

Ce qui doit être réglé avant d'ouvrir les newsletters à des publications autres
que les vôtres (ou avant tout envoi de masse réel).

### B1 — Aucun contrôle du contenu d'une newsletter au moment de l'envoi

- **Déjà couvert** : sujet et `previewText` passent par
  `antispam.SanitizeAndValidateText` (longueur, pas de retour ligne, contrôle
  XSS) ; le HTML est borné en taille (`MaxArticleBodyBytes`) et débarrassé des
  espaces de début/fin. Le rendu échappe le nom de publication, les URLs et les
  libellés de coquille. Un écran de modération existe pour les posts/articles
  (`moderation.ScreenAsync`).
- **Manque** : le HTML de la newsletter (`NewsletterIssue.html`, saisi par le
  créateur) est stocké et envoyé **sans assainissement serveur**. Aucune
  analyse de liens, de mots-clés, d'images ou de balises au moment de créer ou
  d'envoyer une newsletter. Aucune validation humaine avant envoi.
- **Risque concret** : un créateur peut envoyer à toute sa liste un mail signé
  `send.qoe.fi` contenant des liens de phishing, des images de suivi
  publicitaire, un formulaire ou du contenu illégal, et la plateforme en porte
  la réputation et la responsabilité.
- **Contre-mesure** : assainir le HTML côté Go au moment de l'envoi (liste
  blanche : `p`, `h1-h3`, `a`, `img` vers http(s), `ul/ol/li`, `blockquote`,
  `strong/em`, attributs `href/src/alt/style` limités ; retirer `script`,
  `iframe`, `form`, `object`, `embed`, `style` global, gestionnaires
  d'événements) ; extraire et journaliser la liste des domaines de liens ;
  bloquer les liens vers des schémas non http(s) ; analyse anti-phishing /
  liste noire de domaines ; pour la première newsletter : revue humaine
  (voir B2) ; journaliser le résultat de l'assainissement.
- **Quand** : bloquant.

### B2 — Aucun garde-fou avant la première newsletter d'une publication

- **Déjà couvert** : double opt-in, confirmation des abonnés, cooldown de 2 h
  par publication, dédup par destinataire, coupe-feu globaux
  (`workers-newsletter-dispatch`, `workers-email-kill`), garde d'action
  `bulk_campaign_send` sur `send`/`schedule` (avec le drapeau `authz-enforce`,
  à vérifier en production), limitation de débit sur l'envoi si le limiteur est
  branché.
- **Manque** : n'importe quel compte peut créer une publication, importer ou
  collecter des abonnés et envoyer une newsletter sans revue. L'approbation
  `draft → soumis → approuvé` existe **uniquement** pour les campagnes staff
  (`/admin/campaigns`), pas pour les newsletters des créateurs. Aucune
  condition d'ancienneté, de nombre d'abonnés, de domaine vérifié ou de
  réputation avant le premier envoi de masse.
- **Risque concret** : un compte créé pour l'occasion envoie du spam à 5 000
  adresses depuis `send.qoe.fi` en une soirée, avant que quiconque l'ait vu.
- **Contre-mesure** : première newsletter obligatoirement en
  `pending_review` (approbation ou refus motivé par un administrateur) ;
  plafond par publication dès le premier envoi (voir B3) ; contrôle du nom
  affiché et du pseudo (voir B4) ; interdiction d'import tant que la publication
  n'a pas envoyé une première newsletter conforme ; journal d'audit des
  décisions.
- **Quand** : bloquant.

### B3 — Aucun plafond par publication : un compte peut consommer tout le débit

- **Déjà couvert** : `NEWSLETTER_RATE_PER_MINUTE` (défaut 30/min, soit environ
  43 000 mails par jour maximum pour **toute** la plateforme), lots bornés
  (~une minute d'envoi), temporisation entre messages, cooldown 2 h par
  publication (vérifié à l'envoi des newsletters et parutions), file asynq.
- **Manque** : pas de plafond quotidien ni par campagne par publication, pas de
  quota d'abonnés, pas de contrôle « 50 000 destinataires » à la création. Le
  seul frein à un compte qui veut envoyer 50 000 mails en une nuit est le débit
  global, qui bloque alors **tout le monde** pendant des heures.
- **Risque concret** : une seule publication programme une grosse campagne et
  sature la file et l'IP ; le transactionnel (mots de passe, confirmations)
  prend du retard et les autres publications attendent.
- **Contre-mesure** : `dailyCap` et `campaignCap` par publication lus par le
  worker (le surplus est différé, pas perdu) ; plafond global de destinataires
  par envoi ; taille maximale de liste par palier de préchauffage ; refus
  explicite à la création si la cible dépasse le plafond ; priorité ou file
  séparée pour le transactionnel.
- **Quand** : bloquant.

### B4 — Usurpation de nom et de pseudo d'une publication

- **Déjà couvert** : `Publisher.slug` unique ; `Publisher.isCertified` existe ;
  liste de mots réservés pour les sous-domaines/usernames
  (`identifier.IsReserved`) ; le nom affiché de l'expéditeur est échappé dans
  l'e-mail ; `SanitizeHeaderValue` empêche l'injection d'en-têtes.
- **Manque** : aucune vérification d'identité ou de marque sur le nom affiché
  (`Publisher.name` n'est pas unique et peut imiter un média connu) ; aucune
  liste de noms/marques protégés pour les pseudo d'envoi ; le badge
  `isCertified` n'apparaît pas dans les mails ; pas de revue du nom avant le
  premier envoi.
- **Risque concret** : une publication s'appelle « Le Monde » ou
  `lemonde@send.qoe.fi`, envoie un mail signé par notre domaine, et des
  lecteurs comme des filtres accusent qoefi d'avoir laissé passer une
  contrefaçon.
- **Contre-mesure** : revue du nom et du pseudo à la première newsletter
  (B2) ; liste de marques/mots sensibles refusés (éviter la promesse
  d'exhaustivité : commencer par les grands médias et marques français) ;
  afficher la mention « certifié qoe.fi » dans le pied de page pour les
  publications certifiées ; signalement « ce nom m'usurpe » côté support ;
  règle de renommage : le nom affiché peut changer mais l'adresse d'envoi est
  un identifiant fixe (§2.10 de l'architecture).
- **Quand** : bloquant.

### B5 — Une panne de Stalwart marque les livraisons en échec définitif

- **Déjà couvert** : matérialisation idempotente des livraisons
  (`ON CONFLICT DO NOTHING`), reprise des livraisons `QUEUED` au lot suivant,
  `ResetFailedNewsletterDeliveries` dans le chemin programmé, disjoncteur dans
  `comms.Gateway` sur pannes transitoires, `FAILED` si le fournisseur est
  absent.
- **Manque** : dans `sendBatch`, un échec d'envoi marque immédiatement la
  livraison `FAILED` et passe à la suivante ; il n'y a **pas de nouvelle
  tentative par destinataire** en cas de panne transitoire (Stalwart
  indisponible, circuit ouvert, timeout). Le disjoncteur évite de marteler le
  serveur, mais les destinataires de ce lot sont quand même inscrits
  `FAILED`.
- **Risque concret** : si Stalwart redémarre pendant l'envoi, une partie de la
  campagne passe en échec définitif ; l'issue se termine `SENT` avec des
  centaines de `FAILED` silencieux, et une relance manuelle n'est pas
  automatique.
- **Contre-mesure** : distinguer erreurs permanentes (5xx : `FAILED`) et
  transitoires (timeout, connexion refusée, circuit ouvert : garder `QUEUED`
  avec un compteur d'essais et un délai) ; si le disjoncteur est ouvert,
  **arrêter le lot** et remettre la tâche en file sans marquer les livraisons ;
  alerte quand le taux d'échec d'un lot dépasse un seuil ; bouton « relancer
  les échecs transitoires » clair côté admin/studio.
- **Quand** : bloquant pour les newsletters réelles.

### B6 — Doublons possibles entre envoi et marquage (au moins une fois)

- **Déjà couvert** : dédup par destinataire à la matérialisation
  (`(issueId, email)` unique), rejeu de tâche asynq sans nouvelle
  matérialisation, les `SENT` ne sont jamais renvoyés, issue reprise en
  `SENDING`.
- **Manque** : le worker envoie le message **puis** marque la livraison
  `SENT`. Si le processus meurt entre les deux (redémarrage, timeout de tâche
  asynq après 10 min, OOM), la livraison reste `QUEUED` et sera renvoyée au
  prochain passage. Il n'y a pas de clé d'idempotence au niveau SMTP
  (`Message-ID` régénéré à chaque envoi).
- **Risque concret** : un redémarrage au mauvais moment envoie deux fois la
  même newsletter à une partie des lecteurs ; pour une newsletter, cela se
  voit et se paie en plaintes.
- **Contre-mesure** : marquer une livraison « en cours » avant l'envoi (état
  `SENDING` avec date et id), puis `SENT` après ; ne reprendre les
  `SENDING` expirées qu'après un délai de grâce et une vérification ; ou
  conserver un `Message-ID` stable par livraison et vérifier côté relais les
  doublons ; au minimum, limiter le risque en réduisant la fenêtre (marquage
  immédiat, lots plus petits) et le documenter. Le vrai idéal est côté
  serveur (idempotence par Message-ID) — à décider.
- **Quand** : bloquant si les volumes sont importants ; sinon important.

### B7 — La désinscription et la confirmation dépendent entièrement de l'API

- **Déjà couvert** : lien signé HMAC infalsifiable (fail-closed sans secret),
  routes publiques GET et POST, en-tête `List-Unsubscribe` +
  `List-Unsubscribe-Post: One-Click` (RFC 8058), écriture `EmailSuppression`
  scope publication + `receiveArticles=false`, page de confirmation lisible.
- **Manque** : le lien pointe sur `api.qoe.fi`. Si l'API est en panne ou en
  cours de redéploiement, le bouton « Se désinscrire » de Gmail et le lien du
  pied de page renvoient une erreur. Aucun repli `mailto:` dans
  `List-Unsubscribe`, aucune page statique de secours, aucun suivi de
  disponibilité spécifique de ces routes.
- **Risque concret** : pendant une panne, un lecteur qui veut se désinscrire
  n'y arrive pas et clique sur « Signaler comme spam » ; la plainte coûte plus
  cher que la désinscription.
- **Contre-mesure** : ajouter un second moyen dans `List-Unsubscribe`
  (`<mailto:unsubscribe@…>` traité par Stalwart ou par un automate) ; rendre
  les routes `unsubscribe`, `confirm`, `keep` les plus indépendantes possible
  du reste de l'API (pas de garde d'auth, pas de rate-limit bloquant, cache
  court) ; page de secours statique sur `qoe.fi` qui explique et propose
  l'adresse de repli ; alerte si la route répond en erreur ; tester la
  désinscription pendant un redéploiement.
- **Quand** : bloquant.

### B8 — Le HTML du créateur peut contenir des pixels et des images de suivi

- **Déjà couvert** : aucun pixel d'ouverture côté plateforme ; le suivi des
  clics passe par un jeton opaque sans IP ni user-agent ; les liens de
  désinscription/confirmation ne sont jamais réécrits.
- **Manque** : comme le HTML n'est pas assaini (B1), un créateur peut mettre
  `<img src="https://son-site/1x1.gif?email=…">` ou charger des polices/scripts
  externes ; la promesse « pas de pixel d'ouverture » ne vaut que pour la
  plateforme. Le HTML n'est pas filtré pour retirer les images distantes ou les
  attributs suspects.
- **Risque concret** : une publication suit l'ouverture des mails sans le dire
  aux lecteurs, et la plateforme est accusée de le faire.
- **Contre-mesure** : dans l'assainissement (B1), limiter les images aux
  sources autorisées (logos/CDN qoe.fi ou domaines déclarés) ou les remplacer
  par un proxy d'images ; interdire les URL de tracking connues ; mention
  claire dans la politique de confidentialité ; contrôle de la politique de
  chaque publication.
- **Quand** : bloquant.

### B9 — Données de suivi et d'envoi conservées sans limite déclarée

- **Déjà couvert** : registre de rétention admin (`/admin/compliance/retention`)
  avec purge par lots, et purge `NotificationDelivery` à 90 jours.
- **Manque** : `NewsletterDelivery`, `ArticleReleaseDelivery`,
  `EmailDeliverabilityEvent`, `EmailTrackedLink`, `EmailClick`,
  `EmailSuppression`, `StaffCampaignDelivery`, `SubscriberImportReconfirmRequest`
  et les livraisons légales **ne figurent pas** dans le registre de rétention
  (seule `NotificationDelivery` y est). `EmailDeliverabilityEvent` contient
  l'adresse e-mail et l'événement ; `EmailTrackedLink` crée une ligne par
  lien × e-mail × message ; `EmailClick` aussi. Rien ne les purge.
- **Risque concret** : la base grossit sans plafond (une seule newsletter de
  100 000 abonnés avec 20 liens produit 2 millions de lignes de liens suivis)
  et les traces personnelles restent indéfiniment, ce qui contredit la
  politique de conservation affichée.
- **Contre-mesure** : ajouter ces tables au registre avec une durée et une
  requête de purge (par exemple `EmailTrackedLink`/`EmailClick` 12 mois,
  `EmailDeliverabilityEvent` 12–24 mois ou anonymisation, `EmailSuppression`
  conservée tant que l'opposition est nécessaire avec justification) ; purge
  par lots indexée sur la date ; surveiller la taille ; vérifier que le DSAR
  (effacement d'un lecteur) couvre ces tables.
- **Quand** : bloquant.

### B10 — Reply-To Pro libre : un créateur peut détourner les réponses

- **Déjà couvert** : `emailSettings.replyTo` (offre Pro) est validé
  syntaxiquement (`safeEmailReplyTo`, adresse nue, sans CRLF) ; le Reply-To
  par défaut (`EMAIL_REPLY_TO`) est une boîte réelle ; les réponses ne sont pas
  stockées dans l'application.
- **Manque** : aucune vérification que l'adresse `replyTo` appartient au
  créateur ou à sa publication ; aucune limite de domaine ; elle n'est posée
  aujourd'hui que sur les e-mails d'abonnés, mais le plan est de l'utiliser
  aussi sur les newsletters.
- **Risque concret** : un créateur met `replyTo = service-client@banque-x.fr`
  ou l'adresse d'un concurrent ; les lecteurs répondent à une adresse tierce à
  partir d'un mail authentifié `qoe.fi`, ce qui ressemble à de l'usurpation
  facilitée par la plateforme.
- **Contre-mesure** : soit réserver le Reply-To Pro au domaine de la
  publication ou à un domaine vérifié par lien de confirmation, soit passer
  par `reply+<pseudo>@qoe.fi` et laisser le créateur configurer un transfert
  (adresse de destination confirmée par clic) ; journaliser qui a configuré
  quelle adresse ; permettre à l'admin de couper le Reply-To d'une publication.
- **Quand** : bloquant pour l'ouverture Pro ; sinon important.

### B11 — Mots de passe et confirmations noyés dans la masse

- **Déjà couvert** : domaines séparés en cible (`qoe.fi` transactionnel,
  `send.qoe.fi` masse), workers distincts, files asynq, priorité non garantie
  ; le transactionnel n'est pas bridé par `NEWSLETTER_RATE_PER_MINUTE`.
- **Manque** : même IP, même relais Stalwart, même horloge ; un lot de
  newsletter occupe un worker pendant jusqu'à 10 minutes ; aucun mécanisme de
  priorité ou de file dédiée visible pour les e-mails de compte, et la panne
  Stalwart touche les deux.
- **Risque concret** : pendant une grosse campagne, une confirmation
  d'inscription ou un lien de réinitialisation part avec 20 minutes de retard,
  ou pas du tout ; le lecteur croit que le site est cassé.
- **Contre-mesure** : file séparée ou priorité haute pour le transactionnel
  (asynq: queues et poids) ; limite de concurrence pour la masse ; métrique
  d'âge du plus ancien message transactionnel en attente ; alerte si délai >
  2 min ; test de charge avec une campagne simulée.
- **Quand** : bloquant avant les gros envois ; important au début.

### B12 — Signalement et abus : rien entre un compte créé et l'envoi

- **Déjà couvert** : file d'abus et `RiskDecision` (dont `pause_sending`,
  `suspend`) sont tracés et changent le palier de confiance et l'accès API ;
  `Antispam`/`secguard` protègent les contenus publics ; le verdict humain est
  réservé au superadmin ; modération des posts/articles.
- **Manque** : les verdicts `pause_sending`/`suspend` de la file d'abus ne
  coupent **pas** les envois d'e-mail ; la suspension de compte ne stoppe pas
  explicitement un envoi déjà programmé ; la « quarantaine API » ne touche pas
  l'e-mail ; pas de coupe-feu par publication (voir architecture §4.10) ; pas
  de corrélation automatique entre plaintes/rebonds d'une publication et son
  arrêt.
- **Risque concret** : un compte signalé pour spam continue d'envoyer pendant
  des heures parce que le verdict n'est qu'une trace ; personne ne s'en rend
  compte avant les plaintes.
- **Contre-mesure** : un verdict `pause_sending` ou `suspend` doit poser le
  coupe-feu e-mail de la publication (ou du propriétaire) ; arrêt automatique
  sur seuils de rebonds/plaintes par publication ; alerte immédiate au support
  dès qu'une publication dépasse un seuil ; bouton stop dans l'admin ; journal
  des décisions.
- **Quand** : bloquant.

---

## 2. IMPORTANT (rapidement après, ou avant si volume)

### I1 — Listes achetées et import : la quarantaine existe, mais l'approbation directe reste possible

- **Déjà couvert** : import passe par une quarantaine, une revue staff, et une
  reconfirmation par vagues pour les lots importés (`SubscriberImportBatch`,
  `SubscriberImportDecision`, `SubscriberImportReconfirmRequest`,
  `ImportSendWave`) ; les adresses en suppression sont filtrées ; les tests
  montrent qu'un import approuvé « direct » n'écrit jamais `confirmedAt`.
- **Manque** : le chemin d'approbation directe existe pour les adresses
  « éligibles » ; si un staff l'accepte sans lire, une liste achetée peut
  passer en envoi direct. Aucune détection d'adresses pièges ou d'adresses
  jetables.
- **Risque concret** : un import douteux approuvé « direct » déclenche des
  plaintes en masse et fait blacklister l'IP ; les pièges à spam sont touchés.
- **Contre-mesure** : documenter la règle « jamais d'approbation directe sans
  opt-in prouvé » ; journaliser le staff qui approuve et le taux de plaintes
  du lot après envoi ; détecter les domaines jetables/les adresses pièges
  connues (listes fournies ou détection basique) ; limiter la taille d'un lot
  importé.
- **Quand** : important.

### I2 — Le suivi des clics fait confiance aux préchargeurs de liens

- **Déjà couvert** : jeton opaque de 24 octets aléatoires, destination stockée
  en base, pas d'open redirect, pas d'IP ni de user-agent enregistrés, liens
  sensibles exclus, compteur par lien × e-mail.
- **Manque** : un `GET` incrémente le compteur ; les scanners de sécurité des
  messageries (Gmail, Outlook) préchargent les liens et gonflent les
  statistiques ; pas de limitation de débit sur la route publique ; le jeton
  passe dans l'URL de redirection et peut fuiter par le `Referer` vers le site
  de destination.
- **Risque concret** : une publication croit que 30 % des lecteurs ont cliqué
  alors que ce sont des robots ; un lien partagé depuis le mail vers un site
  tiers révèle le jeton de clic (donc l'adresse e-mail, si le token est lié au
  destinataire en base).
- **Contre-mesure** : `Referrer-Policy: no-referrer` sur la redirection ;
  marquer les clics par lot ou exiger un délai minimal après l'envoi ;
  compter séparément les clics des robots de prévisualisation (user-agent ou
  délai) ; limiter le débit par jeton/IP ; ne pas exposer le lien suivi dans
  le texte brut (déjà le cas ? à vérifier) ; information claire dans la
  politique de confidentialité.
- **Quand** : important.

### I3 — Désinscription GET immédiate : un scanner ou un transfert peut désinscrire

- **Déjà couvert** : signature HMAC par publication et adresse, vérification en
  temps constant, fail-closed sans secret, POST RFC 8058.
- **Manque** : le `GET` du lien du pied de page désinscrit immédiatement, sans
  page de confirmation ; les scanners anti-spam qui visitent les liens et les
  lecteurs à qui l'on transfère un mail peuvent ainsi déclencher la
  désinscription de quelqu'un d'autre.
- **Risque concret** : des lecteurs sont désinscrits à leur insu par un
  scanner ou un transfert, ce qui baisse les listes et surprend le créateur.
- **Contre-mesure** : garder le POST one-click pour RFC 8058 (le client mail
  est le seul à l'appeler) ; pour le `GET` humain, afficher une page « se
  désinscrire ? » avec bouton POST (ou demander une confirmation unique) ;
  c'est un arbitrage entre simplicité et résistance aux scanners.
- **Quand** : important.

### I4 — Événements dans le désordre et attribution incertaine

- **Déjà couvert** : déduplication des événements Resend par identifiant Svix,
  `delivered` remet les rebonds mous à zéro, suppression idempotente,
  compteur 5 rebonds mous/14 jours, `mail-events` accepte `publisherId`.
- **Manque** : Stalwart n'envoie pas les événements au bon format (relais à
  faire), les plaintes FBL n'ont pas de source réelle, et sans VERP, un
  événement ne porte pas `publisherId` ; un `soft_bounce` arrivé après un
  `delivered` ou un `hard_bounce` rejoué peut fausser les compteurs si le
  relais n'est pas idempotent.
- **Risque concret** : `/admin/email-health` affiche des taux faux et l'on ne
  sait pas quelle publication a causé un rebond ou une plainte.
- **Contre-mesure** : relais idempotent (clé d'événement), horodatage
  fournisseur conservé, attribution par jeton VERP ou table de correspondance,
  journal des événements brute ; alimenter les plaintes (FBL) ; tester des
  séquences d'événements désordonnés.
- **Quand** : important (bloquant pour se fier aux chiffres).

### I5 — Un créateur part avec sa liste : export et propriété des données

- **Déjà couvert** : export signé des abonnés côté admin, portabilité par
  export/DSAR, `Subscriber` par `(email, publicationId)`.
- **Manque** : aucune règle produit sur qui possède une liste (le créateur ou
  la plateforme), ni sur ce qui se passe à la suppression d'une publication
  (les abonnés partent-ils avec l'export ? le pseudo reste-t-il ? les
  suppressions globales restent-elles ?). L'export signé est un outil admin,
  pas une page créateur décrite ici.
- **Risque concret** : un créateur part, emporte sa liste, envoie depuis
  ailleurs, et les plaintes qui suivent reviennent au domaine qoe.fi ; ou
  inversement, ses abonnés sont pris en otage sans possibilité d'export.
- **Contre-mesure** : écrire la règle (recommandation : le créateur peut
  exporter sa liste avec preuve de consentement, mais l'identité d'envoi ne
  lui est jamais transférée ; les adresses supprimées globalement restent
  supprimées ; la suppression de publication purge les abonnés après export) ;
  mettre la page d'export côté studio ; consigner l'export dans le journal.
- **Quand** : important (avant ouverture à des créateurs tiers).

### I6 — Absence de revue humaine et de cellule d'incident

- **Déjà couvert** : playbook Stalwart, checklist du jour du lancement, SLO
  `email_deliverability`, alertes de seuils dans le tableau de bord admin,
  journal d'audit.
- **Manque** : pas de procédure écrite « Stalwart tombe », « IP blacklistée »,
  « API en panne », « plainte massive », « fuite de liste » ; pas d'astreinte ni
  de personne qui décide quoi couper ; pas de tableau de bord unique par
  publication ; pas de revue avant lancement formalisée.
- **Risque concret** : le jour où l'IP est blacklistée un vendredi soir,
  personne ne sait qui coupe les envois, comment et en combien de temps.
- **Contre-mesure** : page de procédure d'incident (déclencheur, décideur,
  étapes, communication aux créateurs, post-mortem) ; revue avant lancement
  signée (checklist B1–B12) ; astreinte ou règle de délégation ; tableau de
  bord par publication ; test d'arrêt d'urgence en réel (coupe-feu puis
  reprise) avant les gros volumes.
- **Quand** : important.

### I7 — Reprise après arrêt de l'API ou du worker : état visible et actions claires

- **Déjà couvert** : les état de livraison sont en base (pas seulement en
  mémoire), reprise des `QUEUED`, issues programmées idempotentes, coupe-feu
  remettent les issues en `DRAFT`, arrêt d'urgence global.
- **Manque** : pas de page « où en est ma campagne ? » avec détail des échecs,
  reprise automatique des `FAILED` transitoires, bouton clair « reprendre les
  envoyés/failed », ni alerte si une issue reste `SENDING` plus que prévu.
- **Risque concret** : après une panne, le créateur ne sait pas combien de
  lecteurs n'ont pas reçu la newsletter et relance tout à la main (doublons ou
  trous).
- **Contre-mesure** : écran d'issue avec compteurs `envoyés / en attente /
  échec permanent / échec transitoire` et bouton de reprise ciblée ; alerte
  issue bloquée en `SENDING` ; journal des tentatives.
- **Quand** : important.

### I8 — Version texte ne reflète pas le HTML après réécriture des liens

- **Déjà couvert** : `comms.HTMLToText` génère une version texte si absente ;
  newsletters et parutions portent une version texte explicite ; liens
  réécrits aussi dans le texte (`TrackHTMLText` renvoie HTML et texte).
- **Manque** : à vérifier après chaque évolution de l'assainissement HTML
  (B1) que le texte brut reste lisible et que les liens suivis n'apparaissent
  pas dans le texte (ou seulement en version propre).
- **Risque concret** : un mail dont le texte brut est cassé ou illisible baisse
  la délivrabilité et l'accessibilité.
- **Contre-mesure** : test de rendu texte après assainissement ; interdire les
  URL suivies dans le texte brut.
- **Quand** : important (lié à B1).

### I9 — Journalisation et données des créateurs

- **Déjà couvert** : `AdminAuditLog`, journal d'audit de modération, exports
  signés, DSAR, suppression `EmailSuppression`.
- **Manque** : pas de journal des décisions e-mail par publication (qui a
  stoppé, approuvé, ajouté une adresse à la suppression, changé un plafond) ;
  les logs Stalwart (contenu, destinataires) ne sont pas versionnés ni
  rétentionnés par le dépôt ; pas de contrôle des accès aux boîtes
  `admin@qoe.fi` qui contient aujourd'hui support, rebonds et DMARC.
- **Risque concret** : impossible de reconstituer qui a laissé passer une
  newsletter ou qui a retiré une adresse de la liste de suppression.
- **Contre-mesure** : actions admin nommées et consultables par publication
  (voir architecture §4.10) ; séparer `reponses@`, `support@`, `dmarc@` de
  `admin@qoe.fi` ; définir la rétention des logs Stalwart ; double facteur sur
  l'admin.
- **Quand** : important.

### I10 — Alertes et supervision

- **Déjà couvert** : seuils de rebonds/plaintes dans le SLO et le tableau de
  bord, alertes `alert-email-bounce-rate` et `alert-email-complaints`, vue
  globale 30 jours.
- **Manque** : alerte si le webhook `mail-events` ne reçoit plus rien (arrêt
  silencieux des retours), si la file newsletter s'arrête, si une issue reste
  en `SENDING`, si Stalwart ou l'API de désinscription est indisponible ;
  aucune alerte par publication ; pas de surveillance de liste noire / DMARC
  automatisée.
- **Risque concret** : tout semble à zéro (donc « calme ») alors que le
  webhook est cassé ou que Stalwart ne répond plus.
- **Contre-mesure** : alerte « aucun événement depuis N heures » ; healthcheck
  de la file et du relais ; tableau par publication ; contrôle de liste noire
  et rapports DMARC périodique ; codes de sortie visibles dans l'admin.
- **Quand** : important.

### I11 — Boîtes partagées et accès au contenu des réponses

- **Déjà couvert** : `support@` et `bounce@` alias sur `admin@qoe.fi` ;
  `admin@qoe.fi` est aussi le `rua` DMARC.
- **Manque** : séparation des boîtes (support, réponses éditoriales, DMARC,
  rebonds), contrôle d'accès nominatif, politique de conservation des messages
  reçus, chiffrement/accès au serveur Stalwart. Un mail de lecteur contient
  des données personnelles.
- **Risque concret** : un accès compromis à `admin@qoe.fi` donne tout à la fois
  les réponses lecteurs, les rapports DMARC et l'administration de Stalwart.
- **Contre-mesure** : séparer les boîtes/alias (architecture §4.11) ; limiter
  les comptes qui peuvent lire ; journaliser les accès ; rétention des
  messages ; sauvegarde chiffrée.
- **Quand** : important.

---

## 3. PLUS TARD (confort / passage à l'échelle)

### P1 — VERP complet (`bounce+<token>@send.qoe.fi`)

- **Déjà couvert** : route `mail-events` accepte `publisherId` ; l'enveloppe
  globale `EMAIL_BOUNCE_FROM` existe.
- **Manque** : pas de champ d'enveloppe par message, pas de routage Stalwart
  des `bounce+…`.
- **Risque concret** : sans lui, un rebond est attribué au destinataire, pas à
  l'envoi précis ; suffisant au début, insuffisant quand un lecteur reçoit
  plusieurs publications.
- **Contre-mesure** : ajouter le champ d'enveloppe dans `EmailMessage` dès le
  lot d'identité, activer le routage plus tard.
- **Quand** : plus tard.

### P2 — Domaine de suivi de clics séparé (`clk.qoe.fi`)

- **Déjà couvert** : redirecteur interne sur `api.qoe.fi`, sans open redirect,
  sans IP.
- **Manque** : couplage suivi/API ; pas de variable dédiée.
- **Risque concret** : une indisponibilité de `api.qoe.fi` ou un changement
  d'infra touche le suivi de tous ; pas de risque de spam majeur.
- **Contre-mesure** : variable `EMAIL_CLICK_BASE` + enregistrement DNS,
  bascule sans code.
- **Quand** : plus tard.

### P3 — DMARC `p=reject` et `sp=reject` sur les sous-domaines

- **Déjà couvert** : `_dmarc.qoe.fi` `p=quarantine`, DKIM/SPF publiés et
  vérifiés.
- **Manque** : `sp=`, `p=reject` sur `send.qoe.fi`, null MX et SPF `-all` des
  sous-domaines techniques (voir architecture §3.6).
- **Risque concret** : un sous-domaine inutilisé de qoe.fi peut être usurpé
  tant que `p=quarantine` s'applique avec `sp` absent.
- **Contre-mesure** : monter progressivement après recensement des flux
  légitimes ; vérifier les rapports `rua`.
- **Quand** : plus tard, après 2–4 semaines propres (au lancement : appliquer
  `sp=quarantine` seulement si tous les flux sont recensés).

### P4 — BIMI et certificat

- **Déjà couvert** : logo dans le corps du mail (gratuit).
- **Manque** : DMARC en rejet, certificat payant (VMC/CMC), logo SVG
  spécifique, `BIMI` DNS par domaine.
- **Risque concret** : coût annuel et complexité pour un bénéfice d'image, pas
  de délivrabilité ; à ne pas faire avant stabilité.
- **Contre-mesure** : après `p=reject` sur `send.qoe.fi` et chiffrage du
  certificat ; noter que BIMI est par domaine, donc un logo par publication
  exigerait un sous-domaine et un certificat par publication.
- **Quand** : plus tard.

### P5 — FBL et plaintes automatiques

- **Déjà couvert** : `mail-events` accepte `complaint`/`fbl`, suppression
  globale immédiate.
- **Manque** : aucun parseur ARF ni boîte FBL ; Stalwart n'émet pas de FBL
  natif.
- **Risque concret** : les plaintes réelles restent invisibles ; seul le
  signal de désinscription est disponible.
- **Contre-mesure** : boîte FBL par inscription chez les fournisseurs, parseur
  ARF, appel à `mail-events` ; ou collecte via Postmaster Tools.
- **Quand** : plus tard.

### P6 — Préférences fines du lecteur

- **Déjà couvert** : `/v1/me/subscriptions` (liste, mise à jour, suppression),
  `/settings/notifications` pour les notifications applicatives,
  désinscription 1 clic, pause d'inactivité et lien « Rester abonné ».
- **Manque** : une page unique « mes abonnements e-mail » avec toutes les
  publications, fréquence, pause temporaire, préférence de langue, sans
  compte ; pour un lecteur sans compte, seul le lien de désinscription existe.
- **Risque concret** : un lecteur sans compte qui veut réduire la fréquence ne
  peut que se désinscrire.
- **Contre-mesure** : page de préférences par lien signé, plus tard.
- **Quand** : plus tard.

### P7 — Analyse automatique des rapports DMARC

- **Déjà couvert** : `rua=mailto:admin@qoe.fi`, rien dans le dépôt.
- **Manque** : outil externe ou lot dédié pour lire les XML.
- **Risque concret** : aveugle sur les sources inconnues et les flux cassés
  tant que personne ne lit la boîte.
- **Contre-mesure** : parsedmarc ou prestataire, rapport mensuel.
- **Quand** : plus tard.

### P8 — IP dédiée et sous-domaine par publication

- **Déjà couvert** : `send.qoe.fi` isole le domaine, pas l'IP.
- **Manque** : une seule IP et un seul serveur pour tout.
- **Risque concret** : une publication à problèmes dégrade la réputation IP de
  toutes les autres.
- **Contre-mesure** : plafonds, arrêt automatique, puis IP dédiée ou sous-domaine
  `<pseudo>.send.qoe.fi` avec clés DKIM et certificats dédiés.
- **Quand** : plus tard.

### P9 — Purge et archivage des logs, sauvegardes Stalwart

- **Déjà couvert** : aucune configuration Stalwart versionnée.
- **Manque** : rétention, sauvegarde et restauration testée de Stalwart, des
  files Redis/asynq et des tables e-mail.
- **Risque concret** : une restauration impossible après incident perd les
  journaux et les identifiants ; à tester avant.
- **Contre-mesure** : plan de sauvegarde/restauration documenté et testé, y
  compris la config Stalwart.
- **Quand** : important avant ouverture, confort pour le reste.

---

## 4. Les 10 garde-fous minimum

1. **Première newsletter en attente de revue** (contenu, nom, pseudo) avant
   tout envoi de masse d'une publication.
2. **Assainir le HTML** de newsletter côté serveur (scripts, formulaires,
   images de suivi, schémas dangereux) et journaliser les liens.
3. **Plafond par publication** (quotidien et par campagne) + plafond par
   envoi, avec report du surplus, pas de suppression.
4. **Bouton stop par publication** (et coupe-feu automatique sur seuils de
   rebonds/plaintes) qui ne coupe que la publication visée ; le
   transactionnel n'est pas touché.
5. **File/priorité séparée pour le transactionnel** et plafond de concurrence
   pour la masse.
6. **Panne transitoire ≠ échec définitif** : les livraisons en erreur
   transitoire restent en attente et sont reprises ; relance claire des échecs.
7. **Désinscription disponible même si l'API est dégradée** : repli `mailto:`
   dans `List-Unsubscribe`, routes publiques isolées, page de secours, alerte.
8. **Retour d'événements fiable** : webhook Stalwart + relais idempotent,
   `QOE_INTERNAL_SECRET` posé, attribution à la publication, alerte « plus
   d'événements depuis N heures ».
9. **Liste d'exclusion globale et par publication** (ajout et retrait
   motivés, N2, audit), plus preuve de consentement (date, source, IP hachée,
   version du texte) et preuve de refus conservée.
10. **Rétention et DSAR** : purger ou anonymiser les tables e-mail suivies
    (`NewsletterDelivery`, `EmailTrackedLink`, `EmailClick`,
    `EmailDeliverabilityEvent`, etc.), couvrir l'effacement d'un lecteur, et
    ne jamais mettre en ligne un envoi sans surveillance par publication.

---

## 5. Questions ouvertes pour Mehmoud

1. **Propriété d'une liste** : quand un créateur quitte qoefi, peut-il
   exporter ses abonnés ? Les adresses supprimées restent-elles supprimées
   partout ? (Recommandation : export possible avec preuve de consentement,
   identité d'envoi jamais transférée, suppression globale conservée.)
2. **Approbation de la première newsletter** : pour toutes les publications, ou
   seulement pour les nouveaux comptes jusqu'à un premier envoi conforme ?
   Qui valide (toi, une équipe, un tour de garde) ?
3. **Plafonds** : combien par jour et par campagne pour une publication
   nouvelle, une publication établie, une publication certifiée ? Quel plafond
   global par envoi ?
4. **Nom et marques** : quelle liste de noms/marques protégés au départ ? Que
   fait-on d'un faux « Le Monde » qui s'inscrit : refus, demande de preuve,
   renommage imposé ?
5. **Reply-To Pro** : accepts-tu de vérifier l'adresse de réponse du créateur
   par clic, ou veux-tu imposer `reply+pseudo@qoe.fi` et un transfert ?
6. **URL/liens dans les newsletters** : autorise-t-on n'importe quel lien, ou
   seulement vers des domaines que la publication peut faire vérifier
   (recommandation pour les nouvelles publications) ?
7. **HTML de newsletter** : acceptes-tu une liste blanche (plus sûre mais qui
   peut casser les mises en page créatives), ou une liste noire plus permissive
   avec revue humaine ?
8. **Conservation** : combien de temps garder les liens suivis et les
   événements de délivrabilité (12 mois ? 24 mois ?), et les logs Stalwart ?
9. **Qui décide en cas d'incident** : une seule personne (toi) ou une petite
   équipe ? Quel délai maximal pour couper les envois d'une publication ?
10. **Ouverture** : lance-t-on seulement avec vos publications d'abord (ce qui
    baisse le risque), ou ouvre-t-on immédiatement aux créateurs tiers ?
    (Recommandation : vos publications d'abord, pour valider les garde-fous
    en vrai.)

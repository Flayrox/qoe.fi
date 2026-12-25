# Plan CTO de lancement — modération, abus et exploitation

_Date : 2026-12-24 · branche `dev` · document de travail, à relire avant mise en production._

Ce document part de ce qui existe **vraiment** dans le dépôt. Pour chaque sujet :
ce qui est déjà là (fichiers, écrans, routes), ce qui manque, la priorité, l'effort,
et la décision attendue de Mehmoud.

**Priorités** : 🔴 bloquant avant lancement · 🟠 important dans les 30 jours · ⚪ plus tard.
**Effort** : petit (≈ 1 jour) · moyen (≈ 1 semaine) · gros (plus d'une semaine).

---

## 1. Modération : signalements, files, sanctions, recours

### Ce qui existe déjà

- **Signalement utilisateur** : bouton « Signaler » dans `apps/core/src/components/social/ModerationReportModal.tsx` → action SDK `reportTargetAction` → route Go `POST /v1/reports` (`apps/api/internal/modules/posts/handler.go` + `service.go` `Report`). La cible est validée (`reportTargetExists`), un `ModerationReport` est créé, et un signal `report.filed` est envoyé au noyau anti-abus.
- **Modération automatique** : `apps/api/internal/moderation/` (fast-path déterministe : menaces, CSAM, haine violente, arnaques crypto, homoglyphes/leetspeak, obfuscation ; puis dépistage IA asynchrone OpenAI `omni-moderation-latest` via le worker `apps/api/internal/workers/moderation.go`). Surfaces : post, article, commentaire, DM.
- **Anti-abus gradué** : `apps/api/internal/abuse/` — politique v3 (`decision.go`) : rafales d'inscriptions, raids de signalements, likes/commentaires coordonnés, anneaux de follows, démarchage DM, spam coordonné, multi-comptes sur un sous-réseau. Décisions fermées : allow, slow, challenge, needs_review, limit_distribution, pause_sending, suspend.
- **Recours** : `apps/core/src/app/(reader)/appeals/` côté utilisateur ; console `/admin/appeals` ; `apps/api/internal/modules/admin/service_abuse.go` (lister, détailler, trancher un recours). Le statut des comptes (`isSuspended`, `isShadowbanned`, `shadowbanUntil`) est déjà appliqué dans le fil (`home_feed.go`) et l'éligibilité (`eligibility/decision.go`).
- **Console admin** : `/admin/reports`, `/admin/appeals`, `/admin/abuse`, `/admin/incidents`, `/admin/security`, `/admin/work` (file agrégée avec SLA), `/admin/users` (suspension depuis la grille), `/admin/audit`. Capacités `admin.reports.read/write`, `admin.appeals.read/decide`, `admin.abuse.read/decide`, `admin.incidents.read/write`.
- **Incidents** : `apps/api/internal/abuse/incident.go` (types fermés : ferme de comptes, raid, inondation d'inscriptions, abus API, usurpation, vague de spam).
- **Texte légal** : `apps/api/internal/modules/legal/content/politique-utilisation-acceptable.fr.md` (signalement, sanctions graduées, recours 15 jours, coopération autorités) et CGU §4 (DSA, transparence).

### Ce qui manque

- **Délais opposables** : aucun SLA chiffré dans le code pour le traitement d'un signalement ni pour une réponse à un recours. Les textes disent « sans délai » et « 15 jours ouvrés », mais rien ne mesure ni n'alerte.
- **Notification à l'auteur sanctionné** : pas de parcours automatique « mesure + motif + lien de recours » envoyé à l'auteur et au signalant (obligation DSA de motivation et d'information).
- **Motifs de signalement** : la liste existe dans la modale, mais pas de correspondance documentée motif → gravité → mesure attendue. Pas de catégorie « doxxing » ni « désinformation » distincte dans les motifs ?
- **Signalement sans compte** : le signalement demande une session ; le DSA permet aussi le signalement par un tiers non inscrit (au minimum l'adresse e-mail générique du texte légal, qui est encore un marqueur `[EMAIL SIGNALEMENT]`).
- **Transparence DSA** : aucune page publique de statistiques de modération (nombre de signalements, mesures, recours, délais), alors que les CGU la promettent (§4.6).
- **Contenus graves** : pas de procédure écrite « CSAM / menace imminente → signalement autorités » (qui, quand, comment conserver les preuves), ni de canal de réquisition pour les autorités.
- **Modération communautaire** : aucune (et ce n'est pas urgent : la modération humaine + automatisée suffit au lancement).

### Décisions et actions

| Sujet | Prio | Effort | Décision / action attendue |
| --- | --- | --- | --- |
| Compléter les marqueurs légaux (`[EMAIL SIGNALEMENT]`, `[EMAIL RECOURS]`, `[RAISON SOCIALE]`, etc.) et publier les mentions légales | 🔴 | petit | Mehmoud fournit les vraies coordonnées et la société ; publier via `/admin/legal` |
| Ajouter un écran/état « délai de traitement » sur `/admin/reports` et `/admin/appeals` (heure de dépôt, échéance, retard en rouge) et des seuils d'alerte | 🔴 | petit | Choisir les seuils : ex. accusé de réception < 24 h, décision < 7 jours, recours < 15 jours ouvrés |
| Envoyer automatiquement à l'auteur une notification (motif + durée + lien `/appeals`) à chaque sanction, et au signalant la décision finale | 🔴 | moyen | Valider le modèle de messages |
| Documenter la grille motif → gravité → mesure et l'aligner sur la politique d'utilisation acceptable | 🔴 | petit | Valider la grille (spam, harcèlement, doxxing, haine, désinformation, fraude, usurpation) |
| Procédure CSAM / menace imminente : conservation des preuves, escalade, contact autorités (registre rouge) | 🔴 | petit | Nommer la personne d'astreinte et l'adresse de contact |
| Page publique de transparence (stats trimestrielles) | 🟠 | moyen | Décider qui rédige / publie ; les données existent déjà en base |
| Permettre un signalement sans compte (formulaire public ou e-mail tracé dans la même file) | 🟠 | moyen | Choisir : formulaire public ou e-mail vers la file `/admin/reports` |
| Désigner au moins 2 personnes habilitées à décider (jamais une seule : congés, biais) et la matrice rôles | 🔴 | petit | Valider les rôles dans `/admin/access` |

---

## 2. Activités suspectes et abus

### Ce qui existe déjà

- **Multi-comptes / sybil** : détection par sous-réseau (/24, /64) et follow-ring (`abuse/decision.go` v3, `secguard/guard.go`).
- **Spam et contenus en masse** : `apps/api/internal/antispam/` (SHA-256 + SimHash LSH, liens, mentions, cold DM, churn follow), gel d'écriture progressif (`IsWriteFrozen`, `ApplyStrike`), quota par palier de confiance (`trust`).
- **Coupe-feu d'inscription** : flag `abuse.signup-kill` (`abuse/killswitch.go`), basculable depuis la console.
- **Force brute / débit** : `apps/api/internal/middleware/ratelimit.go` (GCRA Redis + repli local, par IP, par utilisateur, par sous-réseau, par clé API), quotas par minute/heure/jour dans `secguard/guard.go` (pensées, articles, commentaires, DM, follows, signalements, uploads).
- **Quotas coûteux** : budgets atomiques (`abuse/budget.go`, `CapabilityBudget`) pour confirmations d'abonnements et requêtes IA.
- **Événements sécurité** : table `SecurityEvent` (`00090_security_quarantine_and_events.sql`), quarantaine de clés API, alertes Prometheus (`infra/monitoring/alerts.yml` : pic spam secguard, SSRF, rate-limit fail-open).
- **Billing** : webhooks Stripe signés et anti-rejeu (`workers/stripe.go` : `checkout.session.completed`, `customer.subscription.deleted`, `invoice.payment_failed`, `charge.dispute.created/updated/closed`, `charge.refunded`, `refund.created/updated`), index unique des octrois (migration 00093), suivi des litiges (migration `00112_stripe_disputes.sql`) avec alerte tableau de bord, dossier de preuve et marquage réglé audité, comptabilité paiements/remboursements (migration `00116_stripe_payments_refunds.sql`) et remboursements admin total/partiel avec motif obligatoire, confirmation forte, step-up N2 et audit. Voir [PAYMENTS-READY.md](PAYMENTS-READY.md).

### Ce qui manque

- **Fraude aux abonnements / remboursements / chargebacks** : les litiges Stripe sont traités (`charge.dispute.*` : coupure du Plus Stripe du compte concerné, alerte console, dossier de preuve, marquage réglé, gel des versements Connect `CreatorPayoutFreeze` avec reprise si litige gagné) et les remboursements sont reconnus (admin et `charge.refunded`/`refund.*`), journalisés (`StripePayment`/`StripeRefund`) et répercutés sur LTV, portefeuille créateur et abonnement. Le gel dépend de la permission Stripe `accounts` écriture ; un refus 403 est enregistré et affiché sans forçage.
- **Scraping** : `robots.txt` existe (`apps/core/src/app/robots.ts`), mais aucune détection comportementale (rafales de lectures anonymes, parcours d'articles à grande vitesse, user-agent suspect) ni blocage par IP au niveau du proxy.
- **Robots / CAPTCHA** : aucun CAPTCHA ni challenge (Turnstile) sur l'inscription, la connexion ou les formulaires publics ; l'inscription n'impose pas de vérification d'e-mail bloquante (la confirmation existe chez GoTrue via `email_confirm`, mais le contenu n'est pas lié à une vérification préalable).
- **Multi-comptes** : détecté mais pas bloqué automatiquement (décision `needs_review` seulement) ; pas de lien entre comptes sanctionnés et nouvelles inscriptions (empreinte / e-mail jetable : `packages/moderation` liste les domaines jetables côté UI, pas côté Go).
- **Votes / recommandations** : likes coordonnés détectés (`PolicyV2/V3`) mais pas de mécanisme de neutralisation des votes suspects.
- **Publication massive** : quotas présents, mais pas de plafond global plateforme / alerte de pic (ex. 10× la normale en 5 min).

### Décisions et actions

| Sujet | Prio | Effort | Décision / action attendue |
| --- | --- | --- | --- |
| Litiges et remboursements Stripe : handlers, journal, remboursement admin, preuve et gel des versements créateur livrés ; reste le canal d'alerte hors console et l'écran revenus créateur | 🟠 | moyen | Brancher le canal d'alerte hors console (e-mail + `/admin/incidents`) et activer la permission Accounts écriture sur la clé |
| Bloquer l'inscription d'un e-mail jetable côté Go (réutiliser la liste `packages/moderation`) et journaliser | 🟠 | petit | Décider : blocage dur ou simple drapeau de revue |
| Ajouter un challenge anti-bot léger (Cloudflare Turnstile) sur l'inscription et la connexion | 🟠 | moyen | Décider le fournisseur (Turnstile gratuit) et si le challenge est toujours actif ou seulement sur seuil |
| Détection de scraping : alerte sur rafales anonymes de lectures/API (par IP et /24) + règle de blocage temporaire | 🟠 | moyen | Choisir les seuils et l'action (ralentir puis bloquer 1 h) |
| Étendre la détection multi-comptes aux comptes déjà suspendus (ne pas laisser recréer juste après une sanction) | 🟠 | moyen | Valider la durée d'embargo (ex. 30 jours par e-mail/IP) |
| Neutraliser automatiquement les likes issus d'un essaim confirmé (masquer le compteur) | ⚪ | moyen | Décider si on masque ou si on supprime les likes |
| Alerte « pic d'activité plateforme » (inscriptions, publications, commentaires) | 🟠 | petit | Choisir les seuils et le destinataire |

---

## 3. Limites de débit et protections

### Ce qui existe déjà

- Limiteur GCRA Redis avec repli local (`middleware/ratelimit.go`) : global IP, par utilisateur, par sous-réseau, par clé API.
- Quotas par palier de confiance (`secguard/guard.go`) sur toutes les écritures.
- Budgets quotidiens/mensuels atomiques (`abuse/budget.go`) pour e-mails de confirmation et IA.
- Détection des domaines d'e-mail jetables et garde d'identité (`packages/moderation`).
- Confirmation d'e-mail GoTrue (`email_confirm: false` lors d'un changement, vérification `email_confirmed_at`).
- Robots.txt sur `core` et `hi`.

### Ce qui manque

- **Vérification d'e-mail avant publication** : aujourd'hui un compte peut publier sans avoir confirmé son adresse. À décider : autoriser la lecture sans confirmation, mais exiger la confirmation pour publier, commenter, envoyer des DM.
- **CAPTCHA / anti-bot** : rien côté serveur.
- **Blocage IP / pare-feu** : aucune liste de blocage (IP, /24, pays) au niveau Caddy ou API.
- **Limites sur les formulaires publics non authentifiés** (souscription newsletter, support, contact) : à vérifier composant par composant ; le limiteur global IP existe, mais pas de quotas métier dédiés (ex. 5 inscriptions newsletter / IP / heure).
- **Rapport de charge** : aucun test de charge documenté pour le lancement.

### Décisions et actions

| Sujet | Prio | Effort | Décision / action attendue |
| --- | --- | --- | --- |
| Exiger e-mail confirmé pour publier / commenter / DM (lecture libre) | 🔴 | petit | Valider la règle ; prévoir le message UI « confirmez votre e-mail » |
| CAPTCHA sur inscription/connexion (voir §2) | 🟠 | moyen | Même décision que §2 |
| Quotas dédiés pour les formulaires publics (support, newsletter, signalement public) | 🟠 | petit | Choisir les plafonds par IP et par heure |
| Liste de blocage IP / /24 réactive (admin ou configuration Caddy) | 🟠 | petit | Décider qui peut bloquer (capacité admin dédiée) |
| Test de charge sur les parcours clés (lecture fil, article, signalement) avant ouverture | 🟠 | moyen | Fixer la cible (ex. 200 utilisateurs simultanés) et la date du test |
| Revue de configuration des limites en production (valeurs réelles, pas défauts) | 🔴 | petit | Valider les valeurs des quotas par palier |

---

## 4. Journalisation et supervision

### Ce qui existe déjà

- Journal d'audit admin inconditionnel (`AdminAuditLog`, `admin/service_audit.go`), exports signés Ed25519 (`signed_exports.go`).
- `SecurityEvent` et signalements/journal de sanctions en base.
- Métriques Prometheus (6 métriques dans `observability/metrics.go`) et 5 règles d'alerte (`infra/monitoring/alerts.yml`), runbook `docs/RUNBOOK-SECURITY-SLO.md`.
- Console `/admin/health` (SLO, outbox, latence, erreurs) et `/admin/audit`.
- Uptime-Kuma pour l'up/down (`docker-compose.yml`).

### Ce qui manque

- **Prometheus n'est pas déployé** : les règles d'alerte existent mais rien ne les charge, donc **aucune alerte ne part réellement** aujourd'hui. Uptime-Kuma ne couvre que l'up/down.
- **Alertes métier modération/abus** : pas d'alerte sur file de signalements > N en attente, recours en retard, pic de sanctions, échec du worker de modération IA, panne de l'OpenAI moderation (fail-open actuel).
- **Tableau de bord d'astreinte** : qui regarde quoi, comment (la console admin est tailnet-only, donc hors tailnet il n'y a rien).
- **Trace des actions de modération** : elles sont dans l'audit admin, mais pas de vue « qui a sanctionné quoi, pourquoi » consolidée par utilisateur sanctionné (l'historique des mesures est partiellement dans les tables).

### Décisions et actions

| Sujet | Prio | Effort | Décision / action attendue |
| --- | --- | --- | --- |
| Déployer effectivement Prometheus + Alertmanager (ou brancher les règles sur un service existant) et recevoir les alertes par e-mail/Slack | 🔴 | moyen | Choisir le canal de réception des alertes et l'hébergement (VPS ou Grafana Cloud gratuit) |
| Alertes métier : file de signalements en retard, recours en retard, pic de sanctions, worker modération en échec | 🔴 | petit | Valider les seuils (voir §1) |
| Journal des sanctions par compte (vue consolidée sur `/admin/users`) | 🟠 | petit | Valider l'écran |
| Alerte si OpenAI moderation est indisponible (aujourd'hui fail-open silencieux) | 🟠 | petit | Décider : continuer en fail-open + alerte, ou mettre en revue humaine différée |

---

## 5. Sécurité et juridique

### Ce qui existe déjà

- Documents légaux complets (FR + EN) embarqués dans le binaire et éditables dans `/admin/legal` : CGU, politique de confidentialité, cookies, CGV, accord créateur, DPA, sous-traitants, politique d'utilisation acceptable, engagement d'accessibilité, mentions légales.
- Consentement à l'inscription tracé (`users/signup_consent.go`), acceptation des versions légales avec version et horodatage, re-notification des changements (`workers/legal_notice.go`, `legal_review.go`).
- RGPD : DSAR export/effacement (`admin/dsar.go`), rétention par table (`admin/retention.go`), pages publiques `/legal`.
- Âge minimum : **16 ans** dans les CGU et la politique de confidentialité (cohérent avec le RGPD français), mais aucun contrôle à l'inscription (simple déclaration).
- Sécurité applicative : registre `docs/CYBER-SECURITY.md` (auth, autorisation, SSRF, CSP, en-têtes, etc.), audit de sécurité complet.
- Compte : suppression et export en libre-service côté `core` (actions de compte testées).
- Sauvegardes : `scripts/backup-postgres.sh` (dump quotidien, sha256, rétention 14 jours, cron sur le VPS) et backup pré-déploiement dans `deploy-prod.sh`.

### Ce qui manque

- **Marqueurs légaux non complétés** : `[RAISON SOCIALE]`, `[ADRESSE]`, `[SIREN]`, `[EMAIL SIGNALEMENT]`, `[EMAIL RECOURS]`, `[EMAIL DPO]`, `[MÉDIATEUR]`, `[HÉBERGEUR PRINCIPAL]` etc. sont encore des placeholders dans les fichiers `.md`. **Bloquant** : mentions légales/CGU incomplètes = non-conformité (art. 6 LCEN, DSA).
- **Aucun contrôle d'âge** à l'inscription ; pas de mention claire sur le formulaire (« j'ai 16 ans ou plus »).
- **Astreinte et procédure d'incident** : pas de document disant qui appeler, en combien de temps, et comment notifier la CNIL sous 72 h (la politique de confidentialité le promet, le runbook sécurité ne couvre que les 5 alertes techniques).
- **Restauration testée** : la politique de confidentialité affirme « sauvegardes et procédures de restauration testées » ; aucun journal de restauration n'existe. `restore-top-db.sh` ne cible que la base de dev, pas la prod.
- **Suppression de compte** : elle existe côté code, mais il faut vérifier ce qu'il advient des contenus publics, des abonnements en cours et des « médias » partagés, et le documenter.
- **Journal des violations de données** (registre RGPD art. 33) : inexistant.
- **Sauvegardes hors-site** : les dumps restent sur le même VPS (`/root/migration/daily-backups`) ; une perte du VPS emporte les sauvegardes.

### Décisions et actions

| Sujet | Prio | Effort | Décision / action attendue |
| --- | --- | --- | --- |
| Remplir et publier tous les documents légaux (identité éditeur, contacts, hébergeurs, médiateur) | 🔴 | petit | Mehmoud fournit les informations ; Publier depuis `/admin/legal` |
| Ajouter une case « 16 ans ou plus » bloquante à l'inscription (avec la politique de confidentialité) | 🔴 | petit | Valider le libellé |
| Écrire une procédure d'astreinte et d'incident (contacts, délais, notification CNIL 72 h, communication utilisateurs) | 🔴 | petit | Nommer l'astreinte et le canal de notification |
| Tester une restauration réelle de la prod sur une base jetable et écrire le compte rendu | 🔴 | petit | Fixer la date du test |
| Copie hors-site des sauvegardes (S3/Backblaze chiffré) | 🟠 | petit | Choisir la destination et la fréquence |
| Documenter la suppression de compte (contenus, abonnements, médias) et vérifier le comportement réel | 🟠 | petit | Valider la règle produit (anonymiser ou supprimer les contenus publics ?) |
| Registre des incidents de données (modèle + où le ranger) | 🟠 | petit | Valider le modèle |

---

## 6. Opérations avant lancement

### Ce qui existe déjà

- Déploiement reproductible : CI GitHub → images GHCR → `scripts/deploy-prod.sh` (backup pré-déploiement, migrations goose, démarrage progressif API avant fronts, smoke tests 13 points, `.deployed-sha` pour le déploiement incrémental).
- Rollback documenté dans `docs/PROD-READINESS-PLAN.md` (restaurer le dump + remettre les images précédentes par SHA).
- Santé : `/health`, `/readyz`, `/metrics`, `/admin/health` (SLO).
- Sauvegarde quotidienne cron + rétention 14 jours ; backup avant chaque déploiement.
- Stack VPS documentée, déploiement mesuré le 2026-11-16 (goose 93, 13/13 smoke tests).
- Migrations replayables from scratch, gardes CI complets (`pnpm verify:ci`).

### Ce qui manque

- **Retour arrière testé** : la procédure existe sur le papier, elle n'a pas de journal de test récent. Un rollback de migration goose n'est pas automatique (goose up seulement) — il faut la procédure « restaurer le dump » qui est lente.
- **Tests de charge** : aucun (voir §3).
- **Plan de panne** : pas de page de statut publique (`status.qoe.fi` n'existe pas), pas de message de maintenance planifiée côté fronts, pas de procédure « base de données indisponible » (l'API a une dégradation locale pour Redis, pas de plan écrit pour Postgres).
- **Capacité de la base de dev / prod** : pas de surveillance disque/CPU sur le VPS, pas d'alerte saturation disque (les sauvegardes remplissent le disque).
- **Numéro de versionnage / changelog** de mise en ligne : pas bloquant.
- **Données de test** : vérifier que la base de prod ne contient pas de données de démonstration (`seed`) avant ouverture.

### Décisions et actions

| Sujet | Prio | Effort | Décision / action attendue |
| --- | --- | --- | --- |
| Exercer un rollback complet sur un environnement de test (restaurer dump + anciennes images) et écrire le compte rendu | 🔴 | moyen | Fixer la date et la personne |
| Surveillance VPS (disque, CPU, mémoire) + alerte | 🔴 | petit | Choisir l'outil (Uptime-Kuma + script, ou node_exporter) |
| Page de statut publique ou message de maintenance | 🟠 | petit | Choisir : page dédiée simple ou bandeau programmé |
| Procédure panne Postgres (lecture seule, mode dégradé, communication) | 🟠 | petit | Valider le mode dégradé minimal |
| Vérifier l'absence de données de démo en prod et nettoyer | 🔴 | petit | Faire la vérification avant ouverture |
| Test de charge (voir §3) et décision de capacité | 🟠 | moyen | Fixer cible et date |

---

## 7. Ce qu'il ne faut PAS faire avant le lancement

- **Pas de modération communautaire** (votes, jury, badges) : humaine + automatique suffit au lancement, et la modération communautaire ajoute du risque (manipulation).
- **Pas de refonte de la console admin** ni de nouveaux écrans : 34 écrans existent déjà, il faut les alimenter en alertes, pas en ajouter.
- **Pas de nouveau fournisseur d'IA ou de détection maison élaborée** : le fast-path + OpenAI omni-moderation couvre l'essentiel ; régler d'abord les délais et la traçabilité.
- **Pas de Stage, pas de mobile** : zones en pause (règles du dépôt).
- **Pas de traduction admin** : décision du 2026-12-04, l'équipe est francophone.
- **Pas de refactor des packages de sécurité** : ils sont audités ; on branche les manques (Prometheus, chargebacks, e-mail confirmé), on ne réécrit pas.
- **Pas de fonctionnalité anti-fraude « IA » sur les paiements** : Stripe gère déjà le risque carte ; il faut seulement écouter les litiges et geler les versements.
- **Pas de CAPTCHA partout** : uniquement inscription/connexion si nécessaire — un CAPTCHA mal placé fait perdre des inscrits.

---

## 8. Résumé en 5–8 lignes

Le socle de modération et d'anti-abus est déjà solide : signalement utilisateur, filtre automatique + IA, quotas par palier, détection multi-comptes, recours, console admin avec audit. Ce qui manque avant ouverture tient en huit points bloquants : documents légaux complets (placeholders à remplir), délais de traitement mesurés et notifiés, notification des sanctions et des recours, procédure CSAM/urgence, alerte réelle (Prometheus non déployé aujourd'hui), gestion des chargebacks, vérification d'e-mail avant publication, et preuves de restauration/rollback. Dans les 30 jours : anti-bot, détection de scraping, blocage des e-mails jetables, sauvegardes hors-site, surveillance du VPS et page de statut. Le reste (modération communautaire, anti-fraude avancée, refonte admin) attendre.

---

## 9. État d'exécution — 2026-12-24

Fait en code et testé (sans aucune décision de Mehmoud) :

- **Délais et notifications signalements/recours** : échéance posée dès la création
  (signalement 24 h, recours 72 h), affichée et mesurée dans `/admin/reports` et
  `/admin/appeals` (état SLA, retard en rouge) ; le signalant reçoit un accusé et
  la suite donnée ; l'ouverture puis la décision d'un recours sont notifiées
  (réponse staff incluse).
- **Notifications de sanctions** : suspension et shadowban notifiés à l'auteur avec
  motif, durée et lien de recours (`/appeals`) ; contenu masqué notifié avec motif.
  Envoi in-app (`SYSTEM_ALERT` + metadata) et e-mail via la boîte d'envoi existante.
- **Vérification d'e-mail avant première publication** : contrôle GoTrue
  `email_confirmed_at` avant toute publication (pensée, réponse, article, commentaire,
  API créateur), brouillons autorisés, comptes déjà vérifiés inchangés, 403
  `EMAIL_NOT_VERIFIED` avec message clair, 503 explicite si vérification indisponible.
- **Procédure CSAM / urgence** : `docs/PROCEDURE-CSAM-URGENCE.md` (circuit interne,
  conservation des preuves, contacts officiels publics, variables de contacts à
  définir) + événement `SecurityEvent` dédié `moderation.csam`.
- **Preuve restauration / retour arrière** : `scripts/test-restore-local.sh` exécuté
  localement (succès, durées mesurées) et compte rendu `docs/RESTORE-ROLLBACK.md`.

- **Protections « 30 jours » côté code** :
  - anti-robot : preuve de travail étendue aux formulaires publics
    (`/v1/home/subscribe`, `/v1/publications/*/subscribe`, `/v1/users/*/subscribe`,
    `/v1/support/public/tickets`) et refus des agents automatisés connus sur ces
    POST (`scraping.PublicFormGuard`) ;
  - détection de scraping (`internal/scraping`) : rafale de lectures anonymes
    (180/min par IP, 900/min par /24), chemins de balayage refusés tout de suite,
    agents automatisés inconnus (20/min) ; blocage 1 h (Redis + repli local),
    événements `SecurityEvent` `scraping.burst` / `scraping.path_scan` /
    `scraping.unknown_agent` ; moteurs de recherche légitimes, requêtes
    authentifiées et routes admin/santé/webhooks exemptés ;
  - e-mails jetables : `internal/emailguard` (liste de 201 domaines reprise de
    `packages/moderation`), refus à la création de compte avec 403 et événement
    `signup.disposable_email` (domaine seulement), comptes existants inchangés ;
  - cockpit admin sécurité : compteurs `scrapingBlocks24h` et
    `disposableSignupBlocks30d` (`GET /v1/admin/security/overview`) + bandeau
    d'alerte dans `SecurityCockpit.tsx`.
- **Documents légaux rédigés (non publiés)** : `docs/legal/` — CGU, politique de
  contenu et de modération, confidentialité et données personnelles, mentions
  légales, signalement et recours, âge minimum. Chaque fichier commence par la
  liste « À compléter avant publication » et conserve des emplacements visibles
  `[À COMPLÉTER — …]` pour les données que seul Mehmoud peut fournir.

Reste à Mehmoud : société/e-mails légaux, relecture juridique et publication des
six documents de `docs/legal/`, Prometheus, sauvegardes hors-site, passage réel
Stripe (clés live, webhook public, comptes Connect, vérifications légales — voir
[PAYMENTS-READY.md](PAYMENTS-READY.md)), contacts nominatifs d'astreinte et test
réel sur copie de prod.

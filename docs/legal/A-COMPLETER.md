# Documents légaux — ce qui reste à compléter

Ce fichier suit, document par document, **ce que Mehmoud doit fournir**, **ce qui dépend de l'équipe technique** et **ce qui doit passer par un juriste**, avant une mise en ligne payante.

Aucune donnée d'entreprise n'a été inventée : chaque inconnue est un jeton entre crochets dans le texte publié (`[RAISON SOCIALE]`, `[EMAIL DPO]`, …). La console d'administration (`Contenu légal`) signale ces jetons avec `findLegalPlaceholders`. **Aucun texte n'est juridiquement validé à ce jour.**

## 1. Où vivent les textes

- Source unique : `apps/api/internal/modules/legal/content/*.fr.md` et `*.en.md` (15 documents, 30 versions).
- Le seed (`apps/api/internal/modules/legal/seed.go`) les installe en base ; ils sont servis par `apps/hi/src/app/legal/[slug]` via `/v1/legal`.
- Les pages publiques et le pied de page utilisent les slugs anglais de `packages/config/src/legal.ts` (`/legal/content-moderation`, `/legal/reporting-appeals`, `/legal/data-retention`, `/legal/minimum-age`, `/legal/deletion-portability`).
- **Mise à jour d'une base existante** : le seed ne met jamais à jour un document déjà présent (il ajoute seulement les locales manquantes). Les 5 nouveaux documents seront créés au prochain seed ; les corrections des CGU, CGV, confidentialité et accord créateur doivent être publiées depuis la console admin sous forme de nouvelle version (ou par un seed sur une base vierge). Un déploiement ne suffit pas à modifier un texte déjà publié.

## 2. Jetons communs (plusieurs documents)

| Jeton (FR / EN) | À fournir | Qui le fournit |
| --- | --- | --- |
| `[RAISON SOCIALE]` · `[RAISON SOCIALE À COMPLÉTER]` / `[COMPANY NAME]` · `[COMPANY NAME TO BE COMPLETED]` | Dénomination exacte de la personne morale qui édite qoe.fi | Mehmoud |
| `[FORME JURIDIQUE — ex. SAS, SARL, association]` / `[LEGAL FORM — …]` | Forme juridique réelle | Mehmoud (+ comptable) |
| `[CAPITAL]` / `[SHARE CAPITAL]` | Capital social (ou « sans objet » pour une association) | Mehmoud (+ comptable) |
| `[ADRESSE]` · `[ADRESSE COMPLÈTE]` / `[ADDRESS]` · `[FULL ADDRESS]` | Siège social complet | Mehmoud |
| `[SIREN / SIRET]`, `[VILLE]` / `[CITY]`, `[TVA INTRACOM]` / `[VAT NUMBER]` | Immatriculation, RCS, n° de TVA (ou « non applicable ») | Mehmoud (+ comptable) |
| `[REPRÉSENTANT LÉGAL]` · `[NOM, PRÉNOM, QUALITÉ]` / `[LEGAL REPRESENTATIVE]` · `[FULL NAME, ROLE]` | Identité du représentant légal et directeur de la publication | Mehmoud |
| `[DROIT APPLICABLE — français par défaut]` / `[APPLICABLE LAW — French by default]` | Droit applicable retenu | Juriste |
| `[MÉDIATEUR]`, `[SITE DU MÉDIATEUR]` / `[MEDIATOR]`, `[MEDIATOR WEBSITE]` | Médiateur de la consommation adhérent (obligatoire pour vendre à des consommateurs) et son site | Mehmoud (choix avec juriste) |
| DPO : `[est désigné / n'est pas désigné]` (phrase entre crochets, non détectée par la regex) | Trancher si un DPO est désigné (et le déclarer le cas échéant) | Mehmoud + juriste |
| `[EMAIL CONTACT]` / `[CONTACT EMAIL]` | Adresse de contact générale, relevée | Mehmoud |
| `[EMAIL DPO]` / `[DPO EMAIL]` | Adresse protection des données, relevée | Mehmoud (ou DPO désigné) |
| `[EMAIL SIGNALEMENT]` / `[REPORT EMAIL]` | Adresse de signalement de contenu, relevée | Mehmoud |
| `[EMAIL RECOURS]` / `[APPEAL EMAIL]` | Adresse de recours, relevée | Mehmoud |
| `[EMAIL SUPPORT]` / `[SUPPORT EMAIL]` | Adresse support / facturation | Mehmoud |
| `[EMAIL CREATORS]` / `[CREATORS EMAIL]` | Adresse des créateurs | Mehmoud |
| `[EMAIL PRESSE]` / `[PRESS EMAIL]` | Adresse presse | Mehmoud |
| `[EMAIL SECURITY]` / `[SECURITY EMAIL]` | Adresse divulgation de vulnérabilités | Mehmoud ou équipe technique |
| `[EMAIL ACCESSIBILITE]` / `[ACCESSIBILITY EMAIL]` | Adresse accessibilité | Mehmoud |
| `[HÉBERGEUR PRINCIPAL]` · `[HÉBERGEUR STOCKAGE]` · `[CDN]` · `[PRESTATAIRE EMAIL]` · `[TABLEAU DE BORD ANALYTICS]` · `[MOTEUR DE RECHERCHE]` · `[MÉCANISME D'EMBEDDINGS]` / équivalents EN | Fournisseurs réels, rôles et localisations | Équipe technique / Mehmoud |
| `[SOUS-TRAITANT]`, `[LOCALISATION]` / `[SUB-PROCESSOR]`, `[LOCATION]` | Sous-traitants ultérieurs et pays | Équipe technique / Mehmoud (+ juriste pour les transferts) |
| `[PAGE RAPPORTS DE TRANSPARENCE]` / `[TRANSPARENCY REPORT PAGE]` | Page et périodicité des rapports de transparence | Mehmoud + équipe technique |
| `[TRIMESTRE]` / `[QUARTER]`, `[DATE]`, `[partiellement conforme / conforme]` (non détecté par la regex) | Échéances de correction, dates d'audit et statut de conformité réels | Équipe technique / Mehmoud (+ juriste ou expert accessibilité) |

## 3. Par document

| Document (slug public) | Jetons propres | Qui fournit | À faire valider par un juriste |
| --- | --- | --- | --- |
| Mentions légales (`/legal/legal-notice`) | Identité, emails, hébergeurs, médiateur (voir §2) | Mehmoud + technique | Mentions obligatoires LCEN, identité de l'hébergeur, désignation du médiateur |
| Conditions générales d'utilisation (`/legal/terms`) | `[RAISON SOCIALE]`, `[EMAIL SIGNALEMENT]`, `[EMAIL RECOURS]`, `[EMAIL DPO]`, `[EMAIL CONTACT]`, `[PAGE RAPPORTS DE TRANSPARENCE]`, `[MÉDIATEUR]`, `[DROIT APPLICABLE — français par défaut]` | Mehmoud | Clauses limitatives de responsabilité, compétence juridictionnelle, protection des consommateurs, rédaction DSA, âge de 16 ans, préavis de 30 jours |
| Politique de confidentialité (`/legal/privacy`) | `[RAISON SOCIALE]`, `[ADRESSE]`, `[REPRÉSENTANT LÉGAL]`, `[EMAIL DPO]`, choix `[est désigné / n'est pas désigné]` | Mehmoud | Bases légales, durées, transferts, nécessité et modalités du DPO |
| Politique de cookies (`/legal/cookies`) | `[EMAIL DPO]` | Mehmoud | Wording du régime de dispense (art. 82, II loi Informatique et Libertés), opposition et preuves |
| CGV abonnements (`/legal/sales`) | `[EMAIL SUPPORT]`, `[MÉDIATEUR]`, `[DROIT APPLICABLE — français par défaut]` | Mehmoud | Droit de rétractation et exception contenus numériques (aucun renoncement exprès recueilli à ce jour), remboursements, garanties légales, médiation obligatoire, TVA |
| Accord créateur (`/legal/creators`) | `[EMAIL CONTACT]`, `[EMAIL CREATORS]` | Mehmoud | Qualification des créateurs, mandat d'encaissement, commission 10 % / 5 % Pro, fiscalité et retenues, clause d'inactivité 90 j + 30 j |
| Accord de traitement des données (`/legal/dpa`) | `[EMAIL DPO]` | Mehmoud | Conformité article 28 RGPD, liste des traitements, sous-traitants ultérieurs |
| Sous-traitants (`/legal/subprocessors`) | `[HÉBERGEUR PRINCIPAL]`, `[HÉBERGEUR STOCKAGE]`, `[CDN]`, `[PRESTATAIRE EMAIL]`, `[TABLEAU DE BORD ANALYTICS]`, `[MOTEUR DE RECHERCHE]`, `[MÉCANISME D'EMBEDDINGS]`, `[SOUS-TRAITANT]`, `[LOCALISATION]`, `[EMAIL DPO]` | Technique + Mehmoud | Réalité des contrats art. 28, mécanismes de transfert hors UE |
| Politique d'utilisation acceptable (`/legal/acceptable-use`) | `[EMAIL SIGNALEMENT]`, `[EMAIL RECOURS]`, `[EMAIL SECURITY]` | Mehmoud | Contenus interdits, sanctions graduées, coopération avec les autorités |
| Engagement d'accessibilité (`/legal/accessibility`) | `[partiellement conforme / conforme]`, `[TRIMESTRE]`, `[DATE]`, `[EMAIL ACCESSIBILITE]` | Technique + Mehmoud | Déclaration d'accessibilité, périmètre EAA / WCAG 2.2 AA |
| Politique de contenu et de modération (`/legal/content-moderation`) | `[EMAIL SIGNALEMENT]`, `[EMAIL RECOURS]`, `[EMAIL CONTACT]`, `[PAGE RAPPORTS DE TRANSPARENCE]` | Mehmoud | Obligations DSA (motivation, recours, transparence, point de contact) |
| Signalement et recours (`/legal/reporting-appeals`) | `[EMAIL SIGNALEMENT]`, `[EMAIL RECOURS]`, `[EMAIL CONTACT]` | Mehmoud | Recevabilité des signalements, délais, modalités de recours, suites aux signalements d'ayants droit |
| Politique de conservation des données (`/legal/data-retention`) | `[EMAIL DPO]` | Mehmoud | Justification des durées, purge des comptes inactifs, sorte des sauvegardes et journaux |
| Âge minimum (`/legal/minimum-age`) | `[EMAIL CONTACT]`, `[EMAIL SIGNALEMENT]`, `[EMAIL RECOURS]` | Mehmoud | Âge de 16 ans et majorité numérique locale, autorisation parentale, traitement des comptes mineurs |
| Suppression et portabilité (`/legal/deletion-portability`) | `[EMAIL DPO]`, `[EMAIL SUPPORT]` | Mehmoud | Périmètre de l'effacement et des données conservées, étendue de la portabilité |

## 4. Écarts entre les textes et le code (à connaître avant publication)

Ces points sont rédigés dans les textes pour refléter le comportement actuel. Ils demandent une décision ou un travail si l'on veut changer de règle.

### Paiement et abonnements

- **TVA** : `CreatePrice` crée les prix en EUR sans `automatic_tax` ni `tax_behavior`. Les CGV indiquent que la TVA n'est pas calculée automatiquement par la Plateforme et relève du créateur.
- **Checkout** : Stripe Checkout est créé en `mode=subscription`, sans `consent_collection`, `terms_of_service` ni essai géré. Aucun renoncement exprès à la rétractation n'est recueilli avant l'ouverture de l'accès : les CGV en tirent la conséquence (droit de 14 jours maintenu).
- **Impayés** : aucun flux automatique ne résilie un abonnement après 30 jours d'impayé (la relance dépend de Stripe ou d'un traitement manuel). Les CGV ne promettent plus cette résiliation automatique.
- **Remboursements** : remboursements manuels depuis la console admin (`StripeClient.Refund` → `Ledger.ApplyRefund`) et webhooks (`ApplyChargeRefunded`, `ApplyDispute`). Un remboursement total ou un litige coupe l'accès (`cutAccessTx`). Un litige bascule la cadence Connect du créateur en versement manuel (`CreatorPayoutFreeze`). Aucun flux automatique de rétractation sous 14 jours.
- **Prix** : aucune notification automatique 30 jours avant un changement de prix ; la mention a été retirée des CGV.

### Créateurs et versements

- **Commission** : `CommissionPercent` = 10 % (compte gratuit), 5 % (abonnement Pro actif), appliquée aux paiements Stripe (`Ledger.ApplyPayment`). L'accord créateur est aligné ; les lignes « contenus à l'unité » et « ventes tierces » ont été retirées (non outillées).
- **Versements** : Stripe Connect Express, cadence par défaut `daily`, modifiable (`daily`/`weekly`/`monthly`/`manual`). Aucun seuil minimum dans le code : l'accord ne mentionne plus de seuil ni de versement mensuel.
- **Écran Revenus** : gains, portefeuille, soldes Stripe, prochains versements, remboursements, litiges, gel. La mention du « relevé mensuel détaillé » a été remplacée.
- **Non outillé** : identifiant fiscal et mandat d'encaissement du créateur (§4), contrôles d'inactivité 90 jours / 30 jours (§5.1). Ces clauses restent contractuelles et à appliquer manuellement ; elles sont à valider par le juriste.

### Modération, signalements, recours

- **Signalements** : bouton sur pensées, articles, commentaires et profils ; motifs `spam`, `harassment`, `hate_speech`, `misleading` (affiché « désinformation »), `other`. Délai de réponse cible `ReportResponseSLA = 24 h`, affiché dans la console admin.
- **Actions admin** : rejet, résolution, masquage/rétablissement d'une pensée ou d'un article, suspension de l'auteur ; shadowban avec motif, échéance et date de réexamen ; suspension (`isSuspended`) ; verdicts anti-abus.
- **Recours** : `Appeal` via l'espace `/appeals` de l'application lecteur (`apps/core`) et la console admin. Réservé aux **mesures de compte** (`subjectType = user`, pour soi), un seul recours ouvert à la fois, échéance `AppealDecisionSLA = 72 h`, issues `upheld` / `overturned`. Les autres décisions passent par `[EMAIL RECOURS]` (15 jours ouvrés).
- **Transparence** : aucune page de rapports de transparence n'est générée par le code ; jeton `[PAGE RAPPORTS DE TRANSPARENCE]` à remplacer et rapports à produire.

### Conservation et suppression

- **Purges automatiques outillées** : `ReadingSession` 90 j, `FeedImpression` 60 j, `FeatureSignal` 180 j, `NotificationDelivery` 90 j, `WebhookDelivery` 30 j, `AbuseSignal` 24 h à 7 j, `CapabilityBudget` 7 j, médias orphelins (`DRAFT_ORPHAN`) 7 j de grâce puis purge, `AccountDeletionRequest` traitées 365 j, `AdminAuditLog` 5 ans protégé. Abonnés newsletter : rappel à 180 j, pause automatique 30 j plus tard.
- **Durées de politique non outillées** : compte inactif 36 mois, sauvegardes 30 j, journaux 12 mois, preuves de consentement 5 ans, pièces comptables 10 ans, signalements/recours 3 ans. Elles figurent dans la politique de conservation comme engagements, pas comme purges automatiques.
- **Suppression** : demande self-service `POST /v1/me/account-deletion-request` (statut PENDING, annulable via `DELETE`), traitée par le staff via `EraseUser` (suppression en cascade du compte et de ses contenus, inscription à `EmailSuppression`, audit) ; échéance cible de 30 jours calculée dans la console admin. Les abonnements Stripe ne sont pas annulés automatiquement (les textes le disent).
- **Export self-service** (`GET /v1/me/data-export`) : `account` (id, email, nom, pseudo, onboarding, téléphone, genre, tranche d'âge, pays, langue, portefeuille, date de création), `settings`, `notificationPreferences`, `featureInterests`, `thoughts`, `articles`, `highlights`, `bookmarks`, `follows`, `securityEvents`, `exportedAt`. **Hors export self-service** : paiements/abonnements, commentaires, messages, clés API, médias, preuves de consentement, audience créateur — disponibles via l'export DSAR scellé côté staff.

### Âge et autres

- **Âge minimum** : aucune vérification d'âge n'existe à l'inscription. Le texte le dit explicitement et s'appuie sur la déclaration sur l'honneur et les signalements. La gestion des comptes de moins de 16 ans est manuelle.
- **Médiateur** : aucun médiateur n'est encore désigné dans les textes. C'est une obligation pour la vente aux consommateurs.
- **DPO** : le choix « désigné / non désigné » reste à trancher dans la politique de confidentialité.

## 5. Ordre de passage conseillé

1. Mehmoud : identité de l'entreprise, représentant légal, médiateur, décision DPO, adresses email, fournisseurs réels.
2. Équipe technique : remplacer les jetons dans les `.md` (ou dans la console admin) et publier les nouvelles versions ; produire la page de rapports de transparence ; brancher les purges des durées de politique si elles sont conservées.
3. Juriste : relecture des CGV (rétractation, remboursements), CGU, accord créateur, DPA, politique de confidentialité, pages DSA (contenu, signalement, âge, conservation, suppression), mentions légales et accessibilité. Remplacer ensuite les jetons restants et publier.
4. Après publication : vérifier dans la console admin que `findLegalPlaceholders` renvoie 0 sur chaque document publié.

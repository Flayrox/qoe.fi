# Expérience publique : bannière, « Quoi de neuf », états utiles

Plan vivant du chantier « petites choses importantes » côté visiteur et habitué.
Dernière mise à jour : décembre 2026.

## Diagnostic

| Sujet                                | Ce qui existe déjà                                                                                                                                                                | Ce qui manquait                                                                                                                                                                    |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Bannière d'annonce en haut des pages | `packages/ui/src/notifications/InvertedCurveBanner.tsx`, annonce globale servie par `apps/api/internal/modules/home` et éditée dans `apps/admin` (`BroadcastAnnouncementConsole`) | Pas de date de publication, pas de lien vers un détail, fermeture peu claire, couleurs codées en dur, absente sur `hi` et `tenants`                                                |
| Page publique « Quoi de neuf »       | Aucune                                                                                                                                                                            | Historique des versions lisible par tous, sur `hi` et `core`                                                                                                                       |
| Première visite / onboarding         | `/onboarding` dans `core`, choix des thèmes et centres d'intérêt dans les réglages                                                                                                | Pas de parcours d'accueil guidé depuis la page publique (fait : `WelcomeGate`, voir ci-dessous)                                                                                    |
| États vides et chargement            | `EmptyState` partagé, squelettes et états de chargement dans la plupart des écrans                                                                                                | Recherche, notifications et fil sans action de sortie ; textes peu utiles                                                                                                          |
| Pages d'erreur                       | `error.tsx` sur `core`, `not-found.tsx` sur `core`, `hi`, `studio`, `tenants`                                                                                                     | Pas de frontière d'erreur sur `hi` et `tenants`, pas de lien de signalement                                                                                                        |
| Maintenance / hors ligne             | `offline-store` dans `core`, pages d'erreur génériques                                                                                                                            | Pages publiques `/hors-ligne` et `/maintenance` + bandeau hors ligne (fait : voir ci-dessous)                                                                                      |
| E-mails transactionnels              | Gabarits et envois dans `apps/api/internal/comms` et `workers`                                                                                                                    | Ton et cohérence à revoir (hors périmètre de cette passe)                                                                                                                          |
| Statut public et incident            | Sonde `/healthz` de l'API                                                                                                                                                         | Page `/statut` sur `hi` et `core`, incident global relié à `/statut` (fait : voir ci-dessous)                                                                                      |
| Cookies et traceurs                  | Bannière de consentement sur `core`, `studio`, `hi` et `tenants`                                                                                                                  | Vérification des traceurs réellement chargés (hors périmètre) ; la bannière `tenants` est montée dans le layout des publications et préférences accessibles via `LegalFooterLinks` |
| SEO et partage                       | `metadata`, Open Graph sur `core`, sitemaps `core`/`hi`, `robots.txt`                                                                                                             | « Quoi de neuf » et `statut` absents des sitemaps et des liens de pied de page                                                                                                     |
| Accessibilité et performances        | Anneau de focus partagé, audit UI (`pnpm ui:audit`), `arch:audit`                                                                                                                 | Passe faite (focus global, lien d'évitement, contrastes CTA, un seul `h1`, images OG par défaut, polices dédoublonnées) ; reste détaillé en fin de document                        |
| Signaler un bug                      | `/support` sur `core`, `hi` et `tenants`                                                                                                                                          | Aucun lien direct depuis les pages d'erreur                                                                                                                                        |

## Construit

- **Bannière d'annonce** : jetons du thème au lieu de couleurs codées en dur, date de publication lisible, lien « En savoir plus » vers `/quoi-de-neuf` par défaut, fermeture mémorisée, `role="status"` et libellés traduits. Affichée dans `core` (fixe), `hi` et `tenants` (dans le flux).
- **Date d'annonce** : ajoutée au modèle Go (`GLOBAL_ANNOUNCEMENT`), au DTO admin (format `AAAA-MM-JJ`, défaut aujourd'hui UTC) et au formulaire d'administration avec aperçu et lien par défaut.
- **« Quoi de neuf »** : contenu versionné dans `packages/config/src/changelog.ts` (copie FR/EN par entrée), rendu partagé `WhatsNewView` dans `@qoe/ui`, routes publiques `/quoi-de-neuf` sur `hi` et `core`, entrées de sitemap et liens de pied de page.
- **Contenu public défensif** : `packages/config/src/announcement.ts` lit l'annonce publique sans jamais faire échouer le rendu.
- **État du service** : page publique `/statut` sur `hi`, sonde `/healthz` avec délai maximal, états « tous les services répondent », « dégradé » et « indisponible ».
- **Erreurs** : frontières `error.tsx` sur `hi` et `tenants`, lien « Signaler un problème » ajouté aux erreurs `core`, `hi` et `tenants`.
- **États vides** : recherche sans résultat avec action « Effacer la recherche », notifications vides avec action « Explorer les publications », fil et signets avec actions.
- **Cookies** : bannière de consentement partagée montée sur `hi`.
- **Traductions** : nouvelles chaînes extraites et traduites en anglais (`messages/en.po`, `messages/fr.po`).
- **Registre UI** : écrans `marketing-quoi-de-neuf` et `reader-quoi-de-neuf` ajoutés via `ui:pack --generate`.

## Deuxième passe (décembre 2026)

### 1. Accueil guidé de première visite

- Config versionnée dans `packages/config/src/welcome.ts` (6 centres d'intérêt FR/EN, 4 maximum, clé `qoe_welcome_v1`, validation tolérante aux données corrompues).
- UI partagée `WelcomeGate` / `WelcomeDialog` dans `packages/ui/src/welcome/WelcomeFlow.tsx` (dialogue react-aria : piège du focus, Échap, fermeture au clic extérieur). Trois étapes : présentation courte, choix du thème (appliqué tout de suite via `next-themes`, donc partagé par cookie), choix des centres d'intérêt, puis bouton « Ouvrir le fil ». Choix mémorisé localement (`done` ou `dismissed`), jamais envoyé avant création de compte.
- Branché sur la landing `hi` (`/`, invités et connectés) et sur le fil `core` (`/home`, uniquement sans compte connecté).
- `SkipLink` partagé (`packages/ui/src/a11y/SkipLink.tsx`) et cible `#contenu-principal` sur les coquilles `hi`, `core` et `tenants` ; l'ancien lien de `MainContentWrapper` est retiré (un seul lien d'évitement par page).

### 2. Cookies sur `tenants`

- La bannière `CookieConsentBanner` était déjà montée dans `apps/tenants/src/app/tenant/[domain]/layout.tsx` (comme `core` et `studio`), avec `AnalyticsGate` conditionné au consentement et bouton « Gérer mes cookies » dans `LegalFooterLinks`.
- Ajout d'un test de non-régression (`tenant-layout-consent.test.tsx`) et correction de la documentation.

### 3. Maintenance, hors ligne et incident public

- Helpers purs dans `packages/config/src/service-status.ts` (`parseApiStatus`, `checkApiStatus`, `isMaintenanceModeEnabled`, `parseMaintenanceConfig`, `shouldBypassMaintenance`) et `resolveAnnouncementLink` dans `announcement.ts` : alerte / urgent pointe par défaut vers `/statut` (ou `${landing}/statut` sur `tenants`), le reste vers `/quoi-de-neuf`.
- Pages publiques `/statut` sur `hi` et `core` (`ServiceStatusView` partagé : sonde `/healthz` + incident global actif de type alerte / urgent), avec `loading.tsx` sur `hi`.
- Pages `/maintenance` et `/hors-ligne` sur `hi` et `core`, `/maintenance` sur `tenants` (`MaintenanceView`, `OfflineView`), plus bandeau `OfflineNotice` branché sur les événements `online` / `offline` dans les trois layouts.
- Maintenance pilotée sans service externe : `QOE_MAINTENANCE_MODE=1` (ou `true`/`on`/`yes`), `QOE_MAINTENANCE_MESSAGE` (500 caractères max), `QOE_MAINTENANCE_UNTIL` (date ISO). Les proxies Next 16 (`hi`, `core`, `tenants`) réécrivent les pages vers `/maintenance` avec statut 503 et `Retry-After` ; restent accessibles : `/maintenance`, `/hors-ligne`, `/statut`, `/quoi-de-neuf`, `/legal`, `/support`, `/auth`, `/api`, `/_next`, `/healthz`, `robots.txt`, `sitemap.xml` et les assets.
- Console admin : le choix Alerte / Urgent bascule automatiquement le lien et le libellé par défaut vers `/statut`, sans écraser une saisie personnalisée.

### 4. Accessibilité et performance (pages publiques)

Corrigé dans cette passe :

- Focus visible global (`:focus-visible` dans `packages/theme/src/styles/base.css`) et respect de `prefers-reduced-motion` (transitions et animations ramenées à l'instant).
- Un seul `h1` par page : `h1` masqué ajouté sur la landing, titres internes de `Hero` / `ProductPreview` / `ArticlePreviewModal` repassés en `div` ou `h2` ; pied de page en `h2`.
- `/legal` et `/legal/[slug]` ont maintenant une balise `<main>`.
- Contrastes : le bandeau CTA et « Publishers récentes » de la landing passent sur les jetons `bg-brand-vivid` / `text-brand-vivid-foreground` (texte foncé sur orange, contraste AA) ; textes secondaires opacifiés remontés ; bouton principal sur `bg-paper text-foreground`.
- Cartes d'articles cliquables de la landing : `role="button"`, focusable, activation Entrée / Espace, anneau de focus visible.
- Images : image de fond de la landing chargée en `preload` (LCP), `alt=""` décoratif ; images Open Graph par défaut (`sahara-4-3.jpeg`) ajoutées à `hi` (statut, quoi-de-neuf, support, légal) et au lecteur.
- Polices : `Geist` n'est plus chargée deux fois (`--font-classical` réutilise `--font-sans` par style inline sur les layouts `hi`, `core`, `tenants`) ; le défilement fluide global est retiré de `core` et `tenants` (le CSS de base impose déjà un saut instantané).

Ce qui demande plus de travail (noté, non fait ici) :

- Landing : `Hero` et `ProductPreview` restent des composants clients lourds (framer-motion, aperçu animé) ; prévoir un rendu serveur de la partie statique et charger les animations après interaction pour améliorer les Core Web Vitals mesurés.
- `tenants` charge encore `Newsreader`, `Outfit` et `Space_Grotesk` en plus de `Inter`, `Geist` et `JetBrains Mono` ; vérifier les polices réellement utilisées par les thèmes de publication avant d'en retirer.
- Les aperçus animés décoratifs (`Hero`, `FeaturedPublishers`) ne sont pas `aria-hidden` en entier : les lecteurs d'écran parcourent encore leur contenu de démonstration.
- Pas de test automatisé des contrastes ni de Lighthouse/Core Web Vitals en CI ; à brancher sur les pages publiques.
- Pas de pages `/hors-ligne` servie par un service worker : elle existe comme route publique et via le bandeau, mais la consultation hors réseau d'une page déjà ouverte dépend du cache navigateur.
- Les images de partage des pages `core` (articles, profils) ne retombent sur l'image par défaut que si la page ne définit pas son propre `openGraph` ; homogénéiser au cas par cas.

## Troisième passe (décembre 2026) — légèreté, accessibilité, hors réseau, parcours visiteur

### 1. Accueil allégé et mesures

- `framer-motion` retiré des sections hors `Hero` : `BentoFeatures`, `ComparisonTable`, `TrustedCreators`, `CTA` sont des composants serveur ; `FormatPreview`, `CreatorHub`, `ProductPreview`, `FeaturedPublishers` sont des composants clients sans framer (animation des mots en CSS dans `apps/hi/src/app/landing.css`). `Hero` n'est plus chargé au démarrage : `HeroStatic` (serveur, image Sahara en `preload`) s'affiche d'abord ; le bouton « Voir la démonstration animée » charge `Hero` à la demande via `HeroExperience` (`next/dynamic`). `ArticlePreviewModal` passe aussi en `next/dynamic`. Sur `hi`, `Inter` et `JetBrains_Mono` passent en `preload: false` (seule Geist est préchargée).
- Mesure locale Chrome (3 runs, médiane, 1366×900, `qoe_welcome_v1` terminé), build de production, avant/après :

| Indicateur                                           | Avant                  | Après                  | Écart                                             |
| ---------------------------------------------------- | ---------------------- | ---------------------- | ------------------------------------------------- |
| LCP                                                  | 1028 ms                | 596 ms                 | -42 %                                             |
| CLS                                                  | 0                      | 0                      | stable                                            |
| TBT (long tasks)                                     | 0 ms                   | 0 ms                   | stable                                            |
| Interaction (clic onglet « Newsletters », proxy INP) | 23 ms                  | 29 ms                  | sous 200 ms                                       |
| DCL                                                  | 757 ms                 | 553 ms                 | -204 ms                                           |
| Load                                                 | 1074 ms                | 627 ms                 | -417 ms                                           |
| JS transféré                                         | 589,5 Ko (19 fichiers) | 527,2 Ko (20 fichiers) | -62,3 Ko (-10,6 %)                                |
| JS décodé                                            | 1714 Ko                | 1523,8 Ko              | -190,2 Ko                                         |
| Total transféré                                      | 933,3 Ko               | 875,4 Ko               | -57,9 Ko                                          |
| Requêtes                                             | 27                     | 29                     | +2 (service worker actif : `/sw.js` et pré-cache) |

Détail après : CSS 46,5 Ko, polices 116,1 Ko, image de héros 56,3 Ko. Le chunk `framer-motion` (environ 150 Ko) n'est plus chargé au démarrage.
Lecture Core Web Vitals (laboratoire local, pas de données terrain) : LCP bon (< 2,5 s), CLS bon (< 0,1), TBT 0 ms et interaction 29 ms compatibles avec un INP bon (< 200 ms). Pas de Lighthouse ni de RUM en CI à ce stade.

### 2. Polices de `tenants`

- `Inter` (`--font-body`) retirée du layout `tenants` : aucune référence publique ni CSS.
- Conservées car réellement utilisées : `Geist` (`font-sans`), `Newsreader` (`.article-prose`), `Outfit` et `Space_Grotesk` (choix `publisher.fontFamily`, résolu par `resolveFontFamily` / `var(--font-*)`), `JetBrains_Mono` (blocs de code).

### 3. Accessibilité des aperçus décoratifs

- Plateaux et aperçus de démonstration passés en `aria-hidden="true"` avec `data-decorative-preview` (Hero statique et animé, `FormatPreview`, `ProductPreview`, `CreatorHub`).
- Liens factices du plateau `Hero` remplacés par des `<span>` ; onglets avec `aria-pressed`/`role="group"` et libellés ; icônes décoratives en `aria-hidden` ; pistes du `Marquee` et des mots de `FeaturedPublishers` masquées ; modale d'article : bouton « Fermer » nommé ; `MacDot` décoratif non focusable.
- `pnpm ui:audit` : couches `z-*` revenues au plafond (20/20) ; seul reste un `<button>` natif dans `NotificationSettingsForm` (autre agent).

### 4. Page hors ligne et service worker

- `apps/{hi,core,tenants}/public/sw.js` identiques : cache `qoe-offline-v1`, pré-cache de `/hors-ligne` + CSS/JS/polices découverts dans le HTML/CSS, navigation réseau d'abord avec repli `/hors-ligne` uniquement sur échec réseau (aucun HTML de navigation mis en cache, aucun rechargement forcé), assets statiques cache d'abord, nettoyage des anciens caches `qoe-offline-*`, `skipWaiting` + `clients.claim`.
- Enregistrement par `ServiceWorkerRegistrar` (`packages/ui/src/pwa/`) en production ou avec `NEXT_PUBLIC_ENABLE_SW=1` (désactivé en dev pour le HMR).
- Headers `/sw.js` : `Cache-Control: no-cache, no-store, must-revalidate` et `Service-Worker-Allowed: /` sur les trois apps.
- `tenants` : route `/hors-ligne` (`OfflineView`, sans base ni API) et exclusion dans `src/proxy.ts` avant la réécriture tenant.
- Vérifié en navigateur sur les builds de production des trois apps : `/sw.js` 200 avec les bons headers, SW actif et scope `/`, cache `qoe-offline-v1` contenant `/hors-ligne` et les assets (37 entrées sur `hi`, 43 sur `tenants`, 46 sur `core`) mais pas le HTML de `/`, navigation inconnue hors réseau → page « Vous n’êtes pas connecté à Internet », retour en ligne → la route inconnue répond normalement (404 réseau, pas la page hors ligne). `core` a été testé sur `lvh.me` avec l'origine déclarée sûre par Chrome (HTTP local).

### 5. Tests e2e des parcours visiteur

- Nouveau spec `e2e/public-visitor-journeys.spec.ts` (projet Playwright `public-web`, 8 cas) : accueil guidé de première visite + persistance `qoe_welcome_v1` ; inscription (validation locale du mot de passe puis appel Supabase intercepté avec nom/pseudo) ; connexion (erreur d'identifiants puis succès et redirection) ; recherche depuis `/search` ; lecture de l'article seedé + abonnement à la newsletter de sa publication (double opt-in) ; `/quoi-de-neuf` ; `/statut` ; `/hors-ligne` + `/sw.js` et ses headers.
- Auth Supabase mockée au niveau réseau (`page.route` + CORS) pour ne pas dépendre de GoTrue ; lecture, recherche et abonnement passent par l'API Go réelle et une base de test seedée isolée (`qoe_e2e_visitor_test` sur le cluster local 55432).
- `pnpm e2e --project=public-web e2e/public-visitor-journeys.spec.ts --reporter=list` : **8/8 verts** (35,7 s) avec l'API Go locale, `core` en `next dev` et le relais GoTrue Hetzner pour le préflight.
- Index Meilisearch réel : le test de recherche n'accepte plus l'état vide. L'index est seedé avec les données de démo (`go run ./cmd/backfill -meili`) ; la CI monte un service Meilisearch v1.12 et le seede avant les tests. Le spec vérifie l'article « La souveraineté des médias indépendants », puis l'état vide « Aucun résultat pour « zzzz-introuvable » ».
- Défauts corrigés en chemin (révélés par l'index réel) : `/search/articles` renvoyait les brouillons indexés (dont la copie souveraine brouillon créée par trigger) et écartait à tort tous les articles d'une publication MEDIA (le filtre de visibilité ne cherchait qu'un `User.publisherId = publisherId`). Le filtre s'appuie maintenant sur la base : article publié, non programmé, auteur non suspendu/shadowban, profil visible (`can_view_profile` sur le propriétaire de la publication sinon l'auteur) ; un brouillon n'est visible que dans le scope `publisherId`, pour un membre actif (owner/admin/editor/writer) de la publication.
- Redis est absent en local (fail-open, avertissement non bloquant).

## Vérifications

- `pnpm typecheck` : 25/25 paquets verts.
- `pnpm lint` : 25/25 paquets verts.
- Compilations Next.js : `@qoe/hi`, `@qoe/core`, `@qoe/tenants`, `@qoe/admin` vertes.
- Tests ciblés : `@qoe/config` (132), `@qoe/ui` (bannière, Quoi de neuf, notifications), `@qoe/hi` (statut), `@qoe/core` (recherche, erreurs), `@qoe/admin` (actions d'annonce).
- Go : `go build ./...`, `gofmt` propre, `TestHomeGlobalAnnouncement` et les tests admin d'annonce verts. `TestHomePublicEndpoints` échoue sur une contrainte de clé étrangère de son jeu de données, hors de cette modification.
- `pnpm guard:i18n`, `pnpm arch:audit`, `node scripts/ui-pack.mjs --check` : verts.
- `pnpm ui:audit` : corrigé (bouton natif et espacement recopié remis dans le contrat).

### Vérifications de la deuxième passe

- `@qoe/config` : welcome, service-status, annonce (17 tests verts). `@qoe/ui` : welcome-flow, service-views, bannière (22 tests verts). Proxies maintenance `hi`, `core`, `tenants` et coquille `tenants` : verts. Typecheck et lint ciblés des paquets modifiés : verts.
- `ui:pack --generate` régénéré puis `ui:pack --check` vert.
- `guard:i18n` et `guard:legal-consent` verts.
- `ui:audit` et `arch:audit` : en échec sur des modifications d'autres agents en cours (`NotificationSettingsForm` bouton natif ; migrations `00114` / `00115`), hors de ce chantier.

### Vérifications de la troisième passe

- `pnpm typecheck` : 25/25 paquets verts. `pnpm lint` : 25/25 paquets verts (1 avertissement préexistant dans `apps/studio/src/app/(creator)/monetization/monetization-client.tsx`).
- Builds Next.js de production : `@qoe/hi`, `@qoe/core`, `@qoe/tenants` verts.
- Tests ciblés : `@qoe/hi` 22 tests (dont 11 SW VM + landing/config/footer), `@qoe/tenants` 4 tests (layout consentement, proxy maintenance), `@qoe/ui` 13 tests (welcome-flow, service-views) — tous verts.
- Service worker vérifié en vrai navigateur sur les builds de prod `hi`, `core` et `tenants` (voir ci-dessus) ; 11 tests VM du SW couvrent les trois copies.
- `pnpm guard:legal-consent`, `pnpm guard:article-links` verts. `guard:i18n` : `apps/tenants/src` et `apps/core/src` à 0 ; le garde global échoue sur 6 copies françaises dans `apps/studio/src/app/(creator)/monetization/monetization-client.tsx` (autre agent, hors périmètre). `apps/hi/src` n'est pas une zone du garde global (3 copies préexistantes : `page.tsx` title/`statut/loading.tsx`).
- `ui:pack --check` : en échec sur les modifications d'autres agents (`admin-admin-email-health`, `studio-agenda` manquantes ; entrées `articles-client`, `button`, etc. périmées) ; nos deux entrées (`marketing-root`, `tenants-hors-ligne`) sont enregistrées dans `packages/ui/registry/index.json` (diff limité à ces entrées).
- `ui:audit` : en échec uniquement sur 1 `<button>` natif dans `apps/core/src/components/notifications/NotificationSettingsForm.tsx` (autre agent) ; z-* à 20/20.
- `arch:audit` : en échec sur les migrations d'autres agents (`00114_notification_email_master.sql` sans Down ; `00115_newsletter_inactivity.sql` index sans CONCURRENTLY).

### Vérifications de la quatrième passe (recherche e2e + Meilisearch réel)

- Meilisearch v1.12 local (binaire temporaire, `127.0.0.1:15418`), base de test isolée `qoe_e2e_search_test` (migrations goose 125 + seed démo), index seedé par `cd apps/api && DATABASE_URL=… MEILISEARCH_HOST=… go run ./cmd/backfill -meili` : 6 documents (5 publiés + 1 brouillon, la copie souveraine créée par trigger).
- `go test -count=1 ./internal/modules/search/...` : vert, dont les nouveaux tests `TestFilterVisibleArticleHits_MediaPublishedKeptDraftHidden` et `TestFilterVisibleArticleHits_DropsMissingArticle`.
- Requêtes `GET /search/articles` vérifiées sur l'index réel : `souveraineté` → 2 hits (dont premium tronqué au paywall), `enquête` → 1 hit publié du média (le brouillon n'apparaît plus, alors que l'index Meilisearch le contient toujours), `temps long` → 2, `silence` → 1, `attention` → 2, `zzzz-introuvable` → 0 ; scope du brouillon anonyme → 0 ; scope du média anonyme → 1.
- E2E avec index seedé : `pnpm e2e --project=public-web e2e/public-visitor-journeys.spec.ts --reporter=list` → **8/8 verts** (42,6 s) ; test de recherche seul relancé avec l'API démarrée par Playwright (comme en CI) → **1 vert** (45,7 s). Redis absent = avertissements non bloquants.
- Harnais : le job CI `e2e` monte un service Meilisearch v1.12 (`:7700`) et lance `go run ./cmd/backfill -meili` avant les tests ; `scripts/e2e.sh` seed l'index si le Meilisearch local (`MEILISEARCH_HOST`, défaut `127.0.0.1:7700`) répond ; `playwright.config.ts` transmet à l'API du harnais le Meilisearch du harnais (jamais celui du `.env` de poste, qui peut viser le dev distant).
- Non testé : la recherche sémantique (`/search/semantic`, service d'embeddings non monté localement) ; `scripts/e2e.sh` ne démarre pas Meilisearch lui-même (à lancer à côté ou via `MEILISEARCH_HOST`).

## Comment voir

- `/quoi-de-neuf` sur `hi` et `core` : historique des nouveautés.
- `/statut` sur `hi` et `core` : état public du service et incident actif.
- Accueil guidé : ouvrir `/` sur `hi` ou `/home` sur `core` en navigation privée (ou effacer `qoe_welcome_v1` dans le stockage local).
- Accueil allégé : ouvrir `/` sur `hi` en build de production ; le plateau statique s'affiche, « Voir la démonstration animée » charge la version animée.
- Hors ligne : en build de production, ouvrir une page publique puis couper le réseau ; une navigation échoue vers `/hors-ligne`. En dev, lancer avec `NEXT_PUBLIC_ENABLE_SW=1` pour activer le service worker.
- Maintenance : lancer une app avec `QOE_MAINTENANCE_MODE=1 QOE_MAINTENANCE_MESSAGE="Mise à jour en cours"` puis ouvrir une page ; `/statut` reste accessible. Le bandeau hors ligne apparaît aussi quand le réseau est coupé.
- Bannière : publier une annonce dans la console admin (type Alerte / Urgent pour un incident), ou consulter le rendu existant sur `core`, `hi`, `tenants`.
- États vides : recherche sans résultat sur `core/search`, notifications sans contenu sur `core/notifications`.

## Ce qui reste

- Relecture du ton et de la cohérence des e-mails transactionnels.
- Vérification des traceurs réellement chargés sur `tenants` (la bannière et le consentement sont en place).
- Ajouter contrastes, Lighthouse et Core Web Vitals en CI (les mesures de cette passe sont locales, médiane de 3 runs, sans données terrain RUM).
- Recherche : couvrir aussi `/search/semantic` en e2e avec un service d'embeddings, et lancer Meilisearch automatiquement dans `scripts/e2e.sh` s'il est absent.
- Faire passer `ui:pack --check`, `ui:audit`, `arch:audit` et `guard:i18n` au vert après les modifications des autres agents en cours (entrées de registre, `NotificationSettingsForm`, migrations `00114`/`00115`, `monetization-client.tsx`).

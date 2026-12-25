# Expérience publique : bannière, « Quoi de neuf », états utiles

Plan vivant du chantier « petites choses importantes » côté visiteur et habitué.
Dernière mise à jour : décembre 2026.

## Diagnostic

| Sujet | Ce qui existe déjà | Ce qui manquait |
| --- | --- | --- |
| Bannière d'annonce en haut des pages | `packages/ui/src/notifications/InvertedCurveBanner.tsx`, annonce globale servie par `apps/api/internal/modules/home` et éditée dans `apps/admin` (`BroadcastAnnouncementConsole`) | Pas de date de publication, pas de lien vers un détail, fermeture peu claire, couleurs codées en dur, absente sur `hi` et `tenants` |
| Page publique « Quoi de neuf » | Aucune | Historique des versions lisible par tous, sur `hi` et `core` |
| Première visite / onboarding | `/onboarding` dans `core`, choix des thèmes et centres d'intérêt dans les réglages | Pas de parcours d'accueil guidé depuis la page publique (fait : `WelcomeGate`, voir ci-dessous) |
| États vides et chargement | `EmptyState` partagé, squelettes et états de chargement dans la plupart des écrans | Recherche, notifications et fil sans action de sortie ; textes peu utiles |
| Pages d'erreur | `error.tsx` sur `core`, `not-found.tsx` sur `core`, `hi`, `studio`, `tenants` | Pas de frontière d'erreur sur `hi` et `tenants`, pas de lien de signalement |
| Maintenance / hors ligne | `offline-store` dans `core`, pages d'erreur génériques | Pages publiques `/hors-ligne` et `/maintenance` + bandeau hors ligne (fait : voir ci-dessous) |
| E-mails transactionnels | Gabarits et envois dans `apps/api/internal/comms` et `workers` | Ton et cohérence à revoir (hors périmètre de cette passe) |
| Statut public et incident | Sonde `/healthz` de l'API | Page `/statut` sur `hi` et `core`, incident global relié à `/statut` (fait : voir ci-dessous) |
| Cookies et traceurs | Bannière de consentement sur `core`, `studio`, `hi` et `tenants` | Vérification des traceurs réellement chargés (hors périmètre) ; la bannière `tenants` est montée dans le layout des publications et préférences accessibles via `LegalFooterLinks` |
| SEO et partage | `metadata`, Open Graph sur `core`, sitemaps `core`/`hi`, `robots.txt` | « Quoi de neuf » et `statut` absents des sitemaps et des liens de pied de page |
| Accessibilité et performances | Anneau de focus partagé, audit UI (`pnpm ui:audit`), `arch:audit` | Passe faite (focus global, lien d'évitement, contrastes CTA, un seul `h1`, images OG par défaut, polices dédoublonnées) ; reste détaillé en fin de document |
| Signaler un bug | `/support` sur `core`, `hi` et `tenants` | Aucun lien direct depuis les pages d'erreur |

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
- Pas de pages ``/hors-ligne`` servie par un service worker : elle existe comme route publique et via le bandeau, mais la consultation hors réseau d'une page déjà ouverte dépend du cache navigateur.
- Les images de partage des pages `core` (articles, profils) ne retombent sur l'image par défaut que si la page ne définit pas son propre `openGraph` ; homogénéiser au cas par cas.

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

## Comment voir

- `/quoi-de-neuf` sur `hi` et `core` : historique des nouveautés.
- `/statut` sur `hi` et `core` : état public du service et incident actif.
- Accueil guidé : ouvrir `/` sur `hi` ou `/home` sur `core` en navigation privée (ou effacer `qoe_welcome_v1` dans le stockage local).
- Maintenance : lancer une app avec `QOE_MAINTENANCE_MODE=1 QOE_MAINTENANCE_MESSAGE="Mise à jour en cours"` puis ouvrir une page ; `/statut` reste accessible. Hors ligne : couper le réseau dans les outils du navigateur, le bandeau apparaît ; `/hors-ligne` est la page dédiée.
- Bannière : publier une annonce dans la console admin (type Alerte / Urgent pour un incident), ou consulter le rendu existant sur `core`, `hi`, `tenants`.
- États vides : recherche sans résultat sur `core/search`, notifications sans contenu sur `core/notifications`.

## Ce qui reste

- Relecture du ton et de la cohérence des e-mails transactionnels.
- Vérification des traceurs réellement chargés sur `tenants` (la bannière et le consentement sont en place).
- Audit d'accessibilité et de performance détaillé ci-dessus : alléger la landing, auditer les polices `tenants`, masquer les aperçus décoratifs aux lecteurs d'écran, ajouter contrastes / Core Web Vitals en CI.
- Tests de bout en bout des parcours visiteur (non présents dans le dépôt à ce jour).

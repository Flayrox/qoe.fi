# Plan vivant — application mobile (`apps/mobile`)

> Dernière passe : 2026-12-25. Reprise de la base mobile (Expo 57 / React Native 0.86).

## Diagnostic du 2026-12-24

- **Ce qui tenait** : typecheck, lint et **206 tests / 22 fichiers** verts ; navigation expo-router
  (onglets issus de `@qoe/config`, tiroir, pile d’écrans), auth Supabase + jeton Go, feed
  pensées/articles, lecteur d’article avec moteur natif de sélection (UITextView iOS +
  ArticleTextView Android), surlignages/annotations optimistes, profil, réglages, bibliothèque,
  notifications/messages, thème `@qoe/theme/native`, i18n `@qoe/i18n`.
- **Ce qui ne tenait plus** : le bundle Expo échouait sur **toutes** les plateformes (iOS et web)
  à cause de l’override racine `image-size@<2.0.3 → 2.0.3` : Metro 0.84 appelle l’API v1
  `imageSize(chemin)` alors que la v2 n’accepte qu’un buffer. 23 paquets Expo étaient aussi en retard
  sur les versions attendues par le SDK 57 (`expo install --check`).
- **Défauts corrigés dans la reprise** : `fontScale` (taille du texte) enregistré mais jamais appliqué
  au lecteur ; résultats de recherche qui envoyaient `subdomain` au lieu de `publisherId` ; lien
  d’article des notifications sans `publisherId` ; paramètre `?q=` des liens de tag ignoré par
  Explorer ; CDN mobile figé sur `https://cdn.qoe.fi` ; `scripts/dev-mobile.sh` qui parlait encore
  au port 8090 au lieu de l’API launchd 15407.
- **Bundle** : l’override `image-size` est passé à `2.4.0` avec un patch Metro
  (`patches/image-size@2.4.0.patch`). Les exports iOS et web sortent (le web exige une URL
  Supabase HTTPS en production, le build local utilise `EXPO_NO_DOTENV=1` + valeurs de test).
  Le mobile importe les sous-chemins `@qoe/config/surfaces` et `@qoe/i18n` charge
  `@qoe/config/constants`, ce qui évite de valider les variables serveur au rendu web ;
  le lecteur natif d’article a des entrées de plateforme (`index.ios.tsx`, `index.android.tsx`,
  `index.web.tsx`) pour que le web n’évalue pas le module natif Android.
- **Compléments du 2026-12-25** : les 23 paquets Expo sont alignés sur le SDK 57
  (`expo install --check` vert : Expo 57.0.34, React Native 0.86.3, expo-router 57.0.32…) ;
  les routes spike `spike-uitextview.tsx` / `spike-articletextview.tsx` et l’écran non routé
  `features/search/search-screen.tsx` sont supprimés ; les images de profil (avatar, bannière)
  passent par la route modérée `/api/upload` du site core avec `Authorization: Bearer <jwt>`
  (preflight Go, magic bytes, modération, ré-encodage, registre média) — plus aucun envoi direct
  au stockage ; les refus 401/403/413/429 et pannes 5xx sont traduits en messages clairs ;
  l’endpoint reste surchargeable par `EXPO_PUBLIC_UPLOAD_URL`.

## Décision

**On répare et on consolide l’existant** (pas de réécriture from scratch) : l’app est déjà branchée
sur les paquets partagés et le manifeste de surfaces, ses 222 tests passent, et ses éléments
singuliers (tab bar liquide, en-tête morphing, lecteur natif d’article avec annotations) sont
exactement ce qui vaut la peine d’être gardé.

## Base retenue pour le lancement

- **Navigation** : `src/app/_layout.tsx` (Stack), `(tabs)/_layout.tsx` (tiroir + onglets),
  onglets et entrées de tiroir pilotés par `@qoe/config` (`getMobileSurfaces`, `getSidebarSurfaces`).
- **Auth** : `features/auth/auth-provider.tsx` (Supabase + SecureStore), `lib/api.ts`
  (`@qoe/sdk/mobile`, jeton Bearer), écran de connexion/inscription.
- **Lecture** : `features/feed/feed-screen.tsx`, `features/article/article-screen.tsx`,
  `components/article/**` (moteur natif iOS/Android + repli HTML, sélection, surlignage/annotation,
  queue hors-ligne), thème et typographie (`@qoe/theme/native`, `fontScale` appliqué aux 3 moteurs).
- **Profil / réglages** : `features/profile/**`, `app/settings/**` (compte, apparence, langue,
  confidentialité, données, sécurité, notifications), `features/settings/settings-ui.tsx`.
- **Images de profil** : `lib/upload.ts` envoie à `POST /api/upload` (route Next du core, auth
  Bearer Supabase, dossiers `avatars`/`banners`) et retourne l’URL CDN du serveur.

## Lancer sur le Mac

```bash
pnpm dev:vps              # API launchd + tunnel Supabase 127.0.0.1:54321
pnpm dev:mobile:ios       # ouvre le simulateur et Metro (ou pnpm dev:mobile)
```

`apps/mobile/.env` doit viser `EXPO_PUBLIC_API_URL=http://localhost:15407` et
`EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321`.

## Passe « interface mobile unifiée » (2026-12-25)

- **Inventaire** : 85 `StyleSheet.create`, ~107 hex et 116 tailles de police codés en dur,
  champs `TextInput`/loaders `ActivityIndicator`/`Switch` recopiés, boutons et cartes maison,
  en-têtes d’onglets à tailles différentes (20/22/26), titres de section 12/15/20, avatars
  dupliqués dans les notifications et les messages.
- **Couche partagée** : `packages/ui/src/native` exposé par `@qoe/ui/native` (thème
  `NativeUIProvider`/`useNativeTheme`, jetons, textes, boutons, champs, cartes, listes, onglets
  segmentés, écrans, états/retours, avatars, squelettes). `@qoe/ui` ajouté aux dépendances
  mobiles ; `@/components/ui` reste le point d’entrée unique des écrans et ajoute les
  adaptateurs mobiles (feuille d’actions, toast, badges de marque).
- **Écrans migrés** : fil et états, exploration, article, notifications et leur item, messages et
  conversation, compose, profil et listes d’abonnés, bibliothèque, historique, engagements,
  connexion/ajout de compte, édition de profil, réglages et leurs sous-écrans (compte, comptes,
  confidentialité, données, sécurité, langue, apparence), bouton suivre des fils. Plus aucun
  `TextInput`/`ActivityIndicator`/`Switch` brut dans `features/` ni `app/`, plus de bouton local.
- **Éléments signature conservés** : barre d’onglets liquide, en-tête morphing, `CustomSubHeader`,
  `LiquidElasticButton`, `ActionSheet`, moteur de lecture natif.
- **Labo UI** : `/dev/ui-lab` (`src/app/dev/ui-lab.tsx`, catalogue testable
  `src/features/dev/ui-lab-catalog.ts`), accessible en dev par Réglages › Développement ›
  Laboratoire UI ou `http://localhost:8081/dev/ui-lab` ; thème clair/sombre/système, contraste
  renforcé, animations réduites, tailles de texte 90/100/110/125 %, tous les composants et états
  (normal, pressé, désactivé, erreur, chargement). Règle documentée dans `apps/mobile/UI-GUIDE.md`.
- **Vérifications** : typecheck mobile et `@qoe/ui` verts (4 erreurs de types de timers
  préexistantes corrigées dans `@qoe/ui`), lint mobile et `@qoe/ui` verts, tests mobile
  (229) et `@qoe/ui` (808) verts, exports iOS et web.
- **Reste** : builds natifs simulateur/appareil et contrôle visuel (non couverts par cette passe
  headless), puis E2E mobile et soumission stores.

## Passe « parité web, analytics et E2E Expo web » (2026-12-25)

- **Comparatif honnête** : `apps/mobile/PARITE-WEB.md` (écran par écran, fonction par fonction :
  présent, à faire, ou volontairement différent avec la raison).
- **Ajouts via `@qoe/ui/native`** : commentaires d’articles (pagination, réponses, réponse inline,
  suppression, signalement), feuille de signalement motivé (pensées, articles, comptes,
  commentaires), actions réelles profil (masquer/bloquer/signaler), demandes d’abonnement
  (compte privé), onglets Pensées/Articles du profil, Explorer enrichi (découverte `/v1/discover`
  + recherche Articles/Pensées/Comptes), brouillons persistants (AsyncStorage) avec liste et
  suppression, mot de passe oublié, pages légales (`/legal`) et état du service
  (`/service-status`, route `/status` réservée par Metro).
- **Mesure d’audience** : `@qoe/analytics/native` + `src/lib/analytics.ts` ; mêmes événements
  Umami que le web vers le proxy first-party (`https://qoe.fi/_q/api/send`), identifiant
  d’appareil anonyme `mob-…`, chemins normalisés `/mobile/...`, données filtrées, refus de suivi
  respecté (réglage local, consentement serveur `GET/PATCH /v1/settings/consent`, `umami.disabled`
  et Do Not Track sur le web Expo). Session de lecture aussi envoyée à Go
  (`/v1/tracking/reading-session`). Activation par `EXPO_PUBLIC_UMAMI_WEBSITE_ID`
  (et `EXPO_PUBLIC_UMAMI_ENDPOINT` optionnel) ; sans ID, aucun envoi.
- **E2E web Expo** : `pnpm e2e:mobile-web` (config `apps/mobile/playwright.config.ts`, 9 tests :
  connexion/inscription, Explorer, profil, brouillon persistant, légal/statut, refus analytics).
  Corrige au passage les imports racine `@qoe/config` (évaluation de `parseEnv()` côté
  navigateur), la route `/status` et l’origine CORS `http://localhost:8081` de l’API Go.
- **Vérifications** : typecheck/lint/tests mobile, `@qoe/analytics`, `@qoe/sdk`, `@qoe/ui`,
  exports iOS et web, e2e web Expo.

## Refonte UI/UX mobile v2 & parité Vagues 0–5 (2026-12-25)

- **Design system `@qoe/ui/native` v2 & Liquid Glass 5 paliers** : toile OLED noir pur / clair
  blanc pur / contraste renforcé, accent vermillon Qoe (`#EE4B2B`), facette créateur calme
  `creatorSurface`/`creatorBorder` (zéro indigo), `NativeGlassGroup` / `NativeGlassSurface` sur
  `expo-glass-effect` (5 paliers cohérents iOS 26), Android M3 Expressive
  (`predictiveBackGestureEnabled`), typographie éditoriale Newsreader (5 graisses), 9 tailles
  d'avatars (`NativeAvatar`), icônes 100 % `lucide-react-native`.
- **Adaptateurs natifs platform-split (`.tsx` / `.web.tsx`)** : `NativeKeyboardProvider`,
  `NativeKeyboardStickyView`, `NativeKeyboardToolbar`, `NativeKeyboardAwareScrollView`
  (`react-native-keyboard-controller` 120 Hz sur iOS/Android, repli pass-through sur Web),
  `NativeDropdownMenu` / `NativeContextMenu`, `NativeDateTimePicker`, `Lightbox` multi-images
  Reanimated 4 + RNGH 2, `Toast` capsule verre haute.
- **Navigation unifiée** : `LiquidTabBar` v2 (4 onglets égaux `[Accueil · Explorer · Activité ·
  Profil]` + bulle `+`), `DynamicMorphingHeader` (safe-area dynamique, accès `/messages` plein
  écran avec badge non lus réel), `AppDrawer` unique (suppression du doublon studio et de
  `app/notifications.tsx`), `Sidebar` unifiée (`creatorSurface`).
- **Écrans refondus (Vagues 2–4A)** : Feed X×Instagram bord-à-bord (pensées/articles unifiés,
  thread, `GlassComposer`), Explorer (Récents, filtres 1 ligne, sheet filtres, cartes éditoriales),
  Lecteur d'article immersif (toolbar verre, sheets commentaires/annotations, actions auteur),
  Activité & Messages plein écran (groupement temporel), Profil parallaxe (carte Créateur inline,
  onglet Réponses, engagements unifiés), Compose unifié & Éditeur article plein écran (Markdown +
  `NativeDateTimePicker`), Hub Créateur 4 pôles RBAC (scission `newsletters.tsx`, Médiathèque
  `/studio/assets` avec redirect `/studio/media`), Réglages avec recherche instantanée
  (`settings-search.ts`), Bibliothèque, Historique, Légal et Statut unifiés 100 % Lucide.
- **Parité Vague 5 livrée** : `/billing` (portefeuille, newsletters suivies, Qoe Plus),
  `/support` (tickets + aide + recours), `/onboarding` (`fullScreenModal`), `/whats-new`,
  `/auth/reset-password`, onglet Notes dans `/ebooks`, `/studio/analytics` & `/studio/analytics/[id]`,
  deep links `/join/media` & `/join/collaborate`, `/studio/developer` (clés API, webhooks, OAuth),
  `/studio/books` (compilation EPUB), `/studio/translate` (6 langues + brouillon traduit).
- **Nettoyage & verrouillage final (Lot M4-B)** :
  - `_layout.tsx` : déclaration des routes `billing`, `support`, `onboarding` (`fullScreenModal`),
    `whats-new`, `auth/reset-password`, `join/media`, `join/collaborate` ; autorisation des deep
    links publics / récupération (`auth/reset-password`, `join/*`) sans session ; migration vers
    `NativeKeyboardProvider`.
  - `studio-dashboard-screen.tsx` : activation de `/studio/analytics`, `/studio/developer`,
    `/studio/books` et `/studio/translate` dans `AVAILABLE_MOBILE_ROUTES` (retrait des badges
    `Bientôt`).
  - `studio-settings-screen.tsx` : placeholder couleur aligné sur `ACCENT_SWATCHES[0].hex`.
  - `join-media-screen.tsx` & `join-collaborate-screen.tsx` : `router.replace('/')` au lieu d'une
    route `/login` inexistante.
  - Migration des derniers résidus (`app/article/[slug].tsx`, `animated-icon.tsx`, `hint-row.tsx`,
    `web-badge.tsx`, `app/dev/ui-lab.tsx`) et retrait des ré-exports legacy de `components/ui/index.ts`
    et `components/liquid-tab-bar/index.ts`.
  - Suppression des 6 fichiers orphelins : `themed-text.tsx`, `themed-view.tsx`, `hooks/use-theme.ts`,
    `components/thought/avatar.tsx`, `components/liquid-tab-bar/AdaptiveGlassView.tsx`,
    `components/ui/progressive-blur-vignette.tsx`.
  - Retrait des 3 dépendances obsolètes de `apps/mobile/package.json` (`@expo/vector-icons`,
    `expo-symbols`, `react-native-liquid-glassmorphism`) + synchronisation `pnpm-lock.yaml`
    (`pnpm install --frozen-lockfile` OK).
  - 5 nouveaux gardes CI dans `apps/mobile/src/components/ui/ui-layer.wiring.test.ts` :
    0 `expo-symbols`/`SymbolView`, 0 `@expo/vector-icons`, 0 `ThemedText`/`ThemedView`/
    `hooks/use-theme`/`components/thought/avatar`/`react-native-liquid-glassmorphism`/
    `AdaptiveGlassView`/`progressive-blur-vignette`, 0 `'fr-FR'` en dur, 0 couleur hex brute hors
    allowlist stricte (`ACCENT_SWATCHES` dans `studio-settings-screen.tsx`).
- **Preuves (2026-12-25)** :
  - `pnpm install --frozen-lockfile` : OK (`Already up to date`).
  - `pnpm --filter @qoe/mobile typecheck && pnpm --filter @qoe/mobile lint && pnpm --filter @qoe/mobile test` :
    OK, **43/43 fichiers · 372/372 tests** (`ui-layer.wiring.test.ts` 12/12).
  - `pnpm --filter @qoe/config --filter @qoe/formatters --filter @qoe/theme --filter @qoe/ui --filter @qoe/sdk test` :
    OK (`@qoe/config` 18/176, `@qoe/formatters` 4/36, `@qoe/theme` 3/22, `@qoe/sdk` 38/270, `@qoe/ui` 130/831).
  - `EXPO_NO_DOTENV=1 ... expo export --platform web --platform ios` : OK (**64 routes statiques**,
    bundle iOS HBC 12 MB, 8 bundles web).
  - `pnpm e2e:mobile-web` : OK (**9/9 tests verts** en 35,6 s).
  - `node scripts/arch-audit.mjs --json` : `surfaceManifestIssues: 0`, `consumerIssues: 0`
    (2 alertes préexistantes hors périmètre sur `00115_newsletter_inactivity.sql` et
    `00122_newsletter_schedule.sql`).

## Reste à faire (nommé)

1. **Builds natifs & contrôle visuel** : `npx expo prebuild --clean` puis `pnpm dev:mobile:ios` /
   `pnpm dev:mobile:android` (simulateur iOS 26 + émulateur Android Pixel : OLED, clair,
   `highContrast`, `reduceTransparency`, `reduceMotion`, clavier 120 Hz, Predictive Back).
2. **Services externes & stores** : identifiants EAS / `projectId` push + credentials FCM/APNs,
   activation providers OAuth (Google/Apple) côté Supabase, configuration Stripe production,
   signature OTA, deep links universels HTTPS (`apple-app-site-association` / `assetlinks.json`).
3. **E2E natifs** : compléter la suite `e2e:mobile-web` (déjà branchée en CI) par des parcours
   natifs Maestro/Detox avant soumission stores.

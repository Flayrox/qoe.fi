# UI mobile qoefi — guide de la couche partagée (v2)

Tout nouveau composant mobile passe par `@qoe/ui/native` (ou, s'il est
propre aux adaptateurs natifs de l'application, par
`apps/mobile/src/components/ui`), puis par le labo `/dev/ui-lab`. Aucun
écran ne redéfinit un bouton, une carte, une rangée ou une identité : il
consomme `@/components/ui`.

## Architecture visuelle v2

### Règle d'or : Liquid Glass vs Contenu opaque

- **Contenu = 100 % opaque** : le flux (`NativeFeedRow`), les articles
  (`NativeEditorialCard`), les fils, les profils, les messages et les
  réglages vivent sur fond pur `#ffffff` (clair) ou noir OLED `#000000`
  (sombre), avec des cartes en `#ffffff` / `#111114` et des séparateurs
  `hairline`. Jamais de verre sur du contenu, jamais de verre sur verre
  (zéro *double-glazing*).
- **Verre liquide = chrome flottant uniquement** : barre d'onglets
  (`LiquidTabBar`), en-têtes flottants (`DynamicMorphingHeader`,
  `CustomSubHeader`), pilules temps réel, barres d'outils flottantes,
  capsule `Toast` en haut (`top: insets.top + 8`), feuilles (`NativeSheet`,
  `ActionSheet`, `ReportSheet`) et popovers Web (`NativeDropdownMenu`).
- **5 paliers de rendu (`NativeGlassView`, `NativeGlassSurface`, `NativeGlassGroup`, `resolveGlassRenderMode`, `useReduceTransparency`)** :
  1. **iOS 26+** : `expo-glass-effect` (`GlassView` + `GlassContainer`),
     `colorScheme={scheme}`, sans double liseré/bordure/ombre.
  2. **iOS < 26** : `expo-blur` (`systemThinMaterialDark/Light`) + filet et
     liseré supérieur discrets.
  3. **Android 13+ (Material 3 Expressive)** : surfaces tonales calibrées
     par palier (`tier="hero" | "chrome" | "tonal"`) + élévation M3 et
     `blurTarget` optionnel (`dimezisBlurViewSdk31Plus`).
  4. **Android < 13** : repli tonal M3 propre et lisible.
  5. **Web & Accessibilité** : CSS `backdropFilter: blur(20px) saturate(180%)`
     sur Expo Web ; bascule automatique en surface opaque `surfaceElevated`
     + `borderStrong` dès que `reduceTransparency` ou `highContrast` est
     actif.

### Couleurs & Studio unifié sans indigo

- **Couleurs** : `useNativeTheme().palette` uniquement (zéro hex brut dans
  un écran ou un composant).
- **Accent de marque unique** : vermillon `#ee4b2b` (clair) / `#f25a3c`
  (OLED sombre), identique en lecture et dans la facette Créateur. L'ancien
  thème Studio indigo est supprimé.
- **Facette Créateur** : distinguée par la surface chaude
  `palette.creatorSurface` et sa bordure `palette.creatorBorder` (contexte
  `surfaceContext="creator"` exposé par `NativeAccentProvider`), sans jamais
  altérer `palette.primary`.
- **Engagement social** : jetons dédiés `engagementLike` (vermillon),
  `engagementRepost`, `engagementBookmark` + textes sur média (`onMedia`,
  `onMediaMuted`, `mediaScrim`).

### Double échelle typographique (`NATIVE_TEXT_VARIANTS`)

- **Éditorial (`Newsreader` serif)** : `editorialHero` (28/700),
  `editorialTitle` (20/600), `editorialSubtitle` (16/500), `editorialBody`
  (17.5/400), `editorialQuote` (17/400 italique) — parité avec le lecteur
  web `apps/tenants`.
- **Stream & UI (police système SF Pro / Roboto)** : `hero`, `display`,
  `title`, `heading`, `subheading`, `postBodyFocus`, `postBody`, `body`,
  `bodyStrong`, `callout`, `footnote`, `footnoteStrong`, `caption`,
  `counter` (`tabular-nums`), `micro`, `overline`, `link`, `code`.
- Tous les compteurs d'engagement, KPIs et indicateurs de galerie utilisent
  `tabularNums` (`fontVariant: ['tabular-nums']`).

### Icônes : 100 % Lucide

- Famille unique **`lucide-react-native`** partout (zéro `SymbolView` /
  `expo-symbols`, zéro `@expo/vector-icons`).
- Calibrage uniforme : `14 px` (chips / méta inline), `18 px` (actions de
  post / liste), `20–22 px` (headers / feuilles / navigation), `24 px`
  (tab bar / FAB), `28–32 px` (états vides). Graisse `strokeWidth={1.85}`
  au repos, `2.1–2.25` actif, `fill` sur `Heart`/`Bookmark`/`Bell` actifs.

### Géométrie, mouvement & retours tactiles

- **Rayons concentriques** : `NATIVE_RADII` (`xs:6`, `sm:10`, `md:14`,
  `lg:18`, `xl:28`, `pill:999`) + helper `concentricRadius(outer, padding)`
  combinés à `borderCurve: 'continuous'`.
- **Physiques Reanimated 4 (`apps/mobile/src/lib/motion.ts`)** :
  `SPRING_SNAPPY`, `SPRING_ELASTIC`, `SPRING_FLUID`, `SPRING_DISMISS`,
  `TIMING_MICRO`, `TIMING_REDUCED`, `resolveMotionDuration()`.
- **Animations réduites (`useReduceMotion()`)** : combine le réglage OS
  (`useReducedMotion()` de Reanimated) et la préférence serveur du compte.
- **Haptics matériels (`apps/mobile/src/lib/haptics.ts`)** : source unique
  `playHaptic()` (iOS `expo-haptics` + Android `performAndroidHapticsAsync`,
  no-op Web).

## Identité unifiée v2

Source de vérité : `@qoe/config/identity` (`resolveDisplayName`,
`resolvePublicHandle`, `shouldShowPublicHandle`, `resolveInitials`,
`isVerifiedAccount`).

- **`NativeAvatar`** : 9 tailles (`NATIVE_AVATAR_SIZES` : `2xs:20`,
  `tab:26`, `xs:28`, `sm:32`, `feed:40`, `md:44`, `lg:48`, `xl:56`,
  `profile:80`), cercle personne / squircle média (`0.26 × px`), anneaux
  (`none`/`subtle`/`active`/`unread`/`selected`), `cutoutColor`,
  `recyclingKey` pour FlashList v2.
- **Anti-doublon `isCertified`** : `showCertified` sur `NativeAvatar` est
  réservé aux avatars orphelins ; dès qu'un `NativeUserHandle` accompagne
  l'avatar, seul le badge inline du handle s'affiche.
- **`NativeAvatarStack`** : modes `overlap` (`+N` en `tabular-nums`) et
  `diagonal` (notifications groupées + micro-badge Lucide `actionBadge`).
- **`NativeUserHandle`** : ligne unique stricte `Nom ✓ @handle · 2h`
  (`timestamp`, `publication`, `onPressPublication`).
- **`NativeUserIdentity`** : avatar + `NativeUserHandle` + méta + slot
  droit.
- **`NativeRoleBadge`** : rôles traduisibles alignés sur
  `@qoe/config/roles` (`creator`, `author`, `media`, `owner`, `admin`,
  `editor`, `writer`, `coAuthor`, `contributor`, `translator`,
  `photographer`, `viewer`, `member`).

## Primitives `@qoe/ui/native` & adaptateurs mobiles

### Couche partagée `@qoe/ui/native`

- **Flux & Éditorial** : `NativeFeedRow` (bord-à-bord hairline +
  connecteurs de fil), `NativeActionBar` (5 actions Lucide `tabular-nums`),
  `NativeEditorialCard` (`feed` / `hero` / `compact`), `NativeTimestamp`
  (relatif localisé + bascule absolue au tap).
- **Navigation & Filtres** : `NativeFilterChip` (`subtle`/`outline`/`glass`,
  `monochrome`/`brand`, `count`), `NativeSearchPill` (`filled`/`glass`,
  bouton `Annuler` animé), `NativeStickyTabs` (indicateur animé, badges),
  `NativeSegmentedControl`.
- **Feuilles & Verre** : `NativeSheet` (surface verre chrome, groupes
  opaques concentriques, swipe-down), `NativeGlassGroup`, `NativeGlassView`,
  `NativeGlassSurface`.
- **Base** : `NativeText`, `NativeButton`, `NativeIconButton`, `NativeFAB`,
  `NativeCard`, `NativeDivider`, `NativeTextField`, `NativeSearchField`,
  `NativeListSection`, `NativeListRow`, `NativeToggleRow`,
  `NativeSelectRow`, `NativeActionRow`, `NativeListSeparator`,
  `NativeFootnote`, `NativeScreen`, `NativePageHeader`, `NativeEmptyState`,
  `NativeErrorBanner`, `NativeErrorState`, `NativeLoadingState`,
  `NativeSpinner`, `NativeBadge`, `NativeUnreadDot`, `NativeInlineMessage`,
  `NativeToast`, squelettes.

### Adaptateurs platform-split (`apps/mobile/src/components/ui/`)

Chaque dépendance native possède un jumeau `.web.tsx` propre afin qu'Expo
Web et `expo export --platform web` ne cassent jamais :

- **`keyboard.tsx` + `keyboard.web.tsx`** : `NativeKeyboardProvider`,
  `NativeKeyboardStickyView`, `NativeKeyboardToolbar`,
  `NativeKeyboardAwareScrollView` (`react-native-keyboard-controller` sur
  iOS/Android, `Fragment`/`View`/`ScrollView` sur Web).
- **`native-menu.tsx` + `native-menu.web.tsx`** : `NativeDropdownMenu` &
  `NativeContextMenu` (`@expo/ui/community/menu` `MenuView` sur iOS/Android
  avec repli `NativeSheet` si `ExpoUI` est absent ; popover
  `NativeGlassSurface` sans `console.warn` sur Web).
- **`native-date-picker.tsx` + `native-date-picker.web.tsx`** :
  `NativeDateTimePicker` (`@expo/ui/community/datetime-picker` sur
  iOS/Android ; `<input type="date|time|datetime-local">` stylé aux jetons
  sur Web).
- **`action-sheet.tsx`** : feuille Liquid Glass alignée `NativeSheet` avec
  `Gesture.Pan()` Reanimated 4 + RNGH 2 (rubber-band vers le haut,
  fermeture si `translationY > 90 || velocityY > 650`), 100 % Lucide.
- **`toast.tsx`** : capsule Liquid Glass (`NativeGlassSurface tier="chrome"`)
  en **haut sous la barre d'état (`top: insets.top + 8`)**, swipe-up pour
  fermer, 100 % Lucide, zéro collision avec `LiquidTabBar` ni le clavier.
- **`report-sheet.tsx` & `empty-state.tsx`** : basés sur `NativeSheet` /
  `NativeEmptyState`, 100 % Lucide, zéro hex brut.
- **`components/lightbox/lightbox.tsx`** : visionneuse multi-images
  Reanimated 4 + RNGH 2 (sans `react-native-zoom-toolkit`), pinch + pan,
  double-tap 1× ↔ 2,5× au point touché, swipe-down avec fondu progressif du
  backdrop noir, `insets.top`, compteur `tabular-nums`, raccourcis clavier
  Web.

## Éléments signature conservés

- `LiquidTabBar` — barre d'onglets liquide en verre.
- `DynamicMorphingHeader` — en-tête qui se transforme (logo ↔ « Pour vous /
  Suivis »).
- `CustomSubHeader` et `LiquidElasticButton`.
- `ActionSheet`.
- Le moteur de lecture natif (`components/article/native/*`, `ArticleBody`).

## Voir le labo UI sur un Mac

1. Lancer l'app en dev : `pnpm dev:mobile` (Expo) ou `pnpm dev:mobile:ios`
   (simulateur iOS).
2. Dans l'app : **Réglages › Développement › Laboratoire UI**.
3. En Expo web : ouvrir `http://localhost:8081/dev/ui-lab`.
4. Le labo permet de basculer Clair #FFF / OLED #000 / Système, contraste
   renforcé, animations réduites et tailles de texte (90/100/110/125 %).
5. Le labo est réservé à `__DEV__` : en production, la route affiche un
   message et l'entrée Réglages n'apparaît pas.

Le catalogue testable du labo est dans
`apps/mobile/src/features/dev/ui-lab-catalog.ts`.

## Tests

- `packages/ui/src/native/__tests__/native.test.ts` : palettes OLED/clair,
  thème résolu, échelle de texte, apparence des boutons.
- `packages/ui/src/native/__tests__/glass.test.ts` : 5 paliers Liquid Glass
  (`resolveGlassRenderMode`, `resolveGlassTone`, `reduceTransparency`).
- `packages/ui/src/native/__tests__/components-v2.test.ts` : primitives v2.
- `apps/mobile/src/components/ui/ui-layer.wiring.test.ts` : centralisation
  UI, couverture intégrale de `UI_LAB_COMPONENTS`, documentation à jour.
- `apps/mobile/src/components/ui/i18n-labels.wiring.test.ts` : zéro
  `accessibilityLabel` en dur.

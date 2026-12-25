# Guide UI mobile

L'interface mobile est unifiée **en elle-même** : elle ne copie pas le web, mais
partage une seule couche de composants, de jetons et d'états. Les éléments de
design singuliers du mobile restent à part et sont conservés.

## Règle principale

> **Tout nouveau composant mobile passe par la couche partagée
> `@qoe/ui/native`, puis par le labo UI.**

- Un écran n'importe ses composants que depuis `@/components/ui`.
- Interdit dans un écran : `TextInput`, `ActivityIndicator`, `Switch`, boutons
  `Pressable` recopiés, hex de couleur, tailles de police en dur, cartes et
  badges locaux.
- Les couleurs viennent des jetons `@qoe/theme/native` via `useNativeTheme()`.
- Les espacements, rayons, tailles tactiles et variantes typographiques
  viennent de `@qoe/ui/native` (`NATIVE_SPACING`, `NATIVE_RADII`,
  `NATIVE_TOUCH`, `NATIVE_TEXT_VARIANTS`).

## Où se trouve la couche

- `packages/ui/src/native/` — composants génériques, exportés par
  `@qoe/ui/native` :
  - `theme.tsx` : `NativeUIProvider`, `useNativeTheme`, palettes
    clair/sombre/contraste renforcé, échelle de texte (`fontScale`), animations
    réduites. `buildNativePalette`, `resolveNativeTheme`, `normalizeFontScale`
    et `scaleFontSize` sont des helpers purs testés.
  - `tokens.ts` : espacements, rayons, tailles tactiles, variantes de texte.
  - `Text.tsx` : `NativeText` (variantes, tons, alignement, italique, échelle).
  - `Button.tsx` : `NativeButton`, `NativeIconButton`, `NativeFAB` ;
    `getButtonAppearance` / `getIconButtonAppearance` pour les états.
  - `Field.tsx` : `NativeTextField` (libellé, aide, erreur, focus, désactivé,
    chargement, multiligne, slots) et `NativeSearchField`.
  - `Card.tsx` : `NativeCard` (`outlined`, `filled`, `elevated`, `plain`,
    pressée/désactivée) et `NativeDivider`.
  - `List.tsx` : `NativeListSection`, `NativeListRow`, `NativeToggleRow`,
    `NativeSelectRow`, `NativeActionRow`, `NativeListSeparator`,
    `NativeFootnote`.
  - `Tabs.tsx` : `NativeSegmentedControl` (`pill` / `underline`).
  - `Screen.tsx` : `NativeScreen`, `NativePageHeader`.
  - `Feedback.tsx` : `NativeEmptyState`, `NativeErrorBanner`,
    `NativeErrorState`, `NativeLoadingState`, `NativeSpinner`, `NativeBadge`,
    `NativeUnreadDot`, `NativeInlineMessage`, `NativeToast`, squelettes.
  - `Avatar.tsx` : `NativeAvatar` (thème `@qoe/theme`, certifié, média).
- `apps/mobile/src/components/ui/` — point d'entrée des écrans et adaptateurs
  mobiles (feuille d'actions, feuille de signalement `ReportSheet` construite
  uniquement avec les primitives natives, toast impératif, badges de marque,
  `FAB`, `EmptyState`, `ErrorMessage`, `Skeleton`, `ThemedText`, `Avatar`).
- `apps/mobile/src/features/article/article-comments.tsx` — discussion d'article
  (commentaires, réponses, suppression, signalement) : uniquement des
  composants `@/components/ui`, aucun style de primitive brute.
- `apps/mobile/src/app/legal.tsx` et `service-status.tsx` — documents légaux et
  état du service, via les rangées et sections de `settings-ui` (donc
  `@qoe/ui/native`). La route web Expo est `/service-status` (`/status` est
  réservé par Metro).
- `apps/mobile/src/components/providers/native-ui-provider.tsx` — branche le
  provider sur les réglages utilisateur (thème, contraste, taille du texte,
  animations réduites) uniquement quand une session existe.

## États obligatoires

Chaque composant interactif montre dans le labo :

normal, pressé, désactivé, erreur (champs), chargement, clair, sombre et
plusieurs tailles de texte (90 %, 100 %, 110 %, 125 %). Les props `pressed`,
`focused`, `loading`, `disabled`, `error` servent au labo.

## Éléments signature conservés

Ces composants restent dans `apps/mobile` avec leur code et leur style propres,
car ils portent l'identité mobile :

- `LiquidTabBar` — barre d'onglets liquide.
- `DynamicMorphingHeader` — en-tête qui se transforme.
- `CustomSubHeader` et `LiquidElasticButton`.
- `ActionSheet`.
- Le moteur de lecture natif (`components/article/native/*`, `ArticleBody`).

Ils peuvent utiliser les jetons et la couche UI, mais ne sont pas remplacés.

## Voir le labo UI sur un Mac

1. Lancer l'app en dev : `pnpm dev:mobile` (Expo) ou `pnpm dev:mobile:ios`
   (simulateur iOS).
2. Dans l'app : **Réglages › Développement › Laboratoire UI**.
3. En Expo web : ouvrir `http://localhost:8081/dev/ui-lab`.
4. Le labo permet de basculer clair/sombre/système, contraste renforcé,
   animations réduites et tailles de texte (90/100/110/125 %).
5. Le labo est réservé à `__DEV__` : en production, la route affiche un message
   et l'entrée Réglages n'apparaît pas.

Le catalogue testable du labo est dans
`apps/mobile/src/features/dev/ui-lab-catalog.ts`.

## Tests

- `packages/ui/src/native/__tests__/native.test.ts` : palettes, thème résolu,
  échelle de texte, apparence des boutons (normal/pressé/désactivé/chargement).
- `apps/mobile/src/components/ui/ui-layer.wiring.test.ts` : aucun `TextInput`,
  `ActivityIndicator` ou `Switch` brut dans les écrans, aucun import du vieux
  `components/ui/button`, labo complet, règle documentée.

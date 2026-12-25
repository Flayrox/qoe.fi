# UI mobile qoefi — guide de la couche partagée

Tout nouveau composant mobile passe par `@qoe/ui/native` (ou, s'il est
vraiment propre à une app, par `apps/mobile/src/components/ui`), puis par le
labo `/dev/ui-lab`. Aucun écran ne redéfinit un bouton, une carte, une rangée
ou une identité : il consomme `@/components/ui`.

## Système visuel

- **Couleurs** : `useNativeTheme().palette` uniquement (aucun hex dans un
  écran). Deux contextes d'accent :
  - `reader` (défaut) : vermillon `#ee4b2b`, surfaces blanches / `#121215`.
  - `studio` : indigo `#4f46e5` (clair) / `#818cf8` (sombre), fond de canevas
    `palette.sidebar`, activé par `NativeAccentProvider accent="studio"`.
- **Surfaces** : cartes `NativeCard` (rayon 20, filet `hairline`, ombre douce
  `NATIVE_SHADOWS.soft`), sections de liste dans une carte unique, fonds
  `background` (lecture) ou `sidebar` (studio).
- **Verre liquide** : une seule source, `@qoe/ui/native` (`NativeGlassView`,
  `NativeGlassSurface`, `NATIVE_GLASS_RECIPE`, `resolveGlassTone`), extraite
  du `LiquidTabBar` maison avec ses paramètres réels : intensité 30, réfraction,
  épaisseur 1,35, reflet 1,0, teinte 40 % (`rgba(20,20,26,.40)` sombre /
  `rgba(255,255,255,.40)` clair), liseré supérieur, bordure externe 360°
  (`rgba(255,255,255,.11)` / `rgba(0,0,0,.08)`) et ombre douce. `AdaptiveGlassView`
  (mobile) ré-exporte `NativeGlassView` ; `NativeGlassSurface` équipe l'en-tête
  studio, les boutons icône `glass`, les feuilles `ActionSheet` et le labo.
  Les en-têtes de lecture gardent `EdgeFadeView` + `LiquidElasticButton` (même verre).
- **Typographie** (`NATIVE_TEXT_VARIANTS`) : `display` 32/800, `title` 27/800,
  `heading` 20/700, `subheading` 17/600, `body` 16/400, `callout` 15/600,
  `footnote` 14/500, `footnoteStrong` 14/700, `caption` 13/400, `micro`
  11/600, `overline` 11/700 (sections en capitales espacées). La hiérarchie
  type d'un écran : grand titre (`NativePageHeader` ou titre d'en-tête),
  section (`NativeListSection`), nom (700), handle gris (400), méta grise.
- **Espacements / rayons / ombres** : `NATIVE_SPACING`, `NATIVE_RADII`
  (8/10/14/20/26/pill), `NATIVE_TOUCH` (36/44/52), `NATIVE_SHADOWS`,
  `NATIVE_MOTION` (échelle d'appui 0,98, opacité pressée 0,82).
- **États pressés** : chaque `Pressable` change de fond (`palette.scrim` ou
  `primarySoft`) et/ou d'échelle ; jamais de `opacity` seul sans retour.
- **Icônes** : famille unique **Lucide** (`lucide-react-native`) pour la
  navigation, les en-têtes, les actions et le studio ; même taille (17–24) et
  même graisse (1,9 au repos / 2,2–2,4 actif). Les SymbolView historiques des
  réglages systèmes restent acceptés, mais tout nouvel élément utilise Lucide.
- **Boutons** : pilule primaire avec ombre douce, secondaire rempli, contour
  fin, fantôme accent, destructif ; tailles `sm` (34), `md` (44), `lg` (52).
- **Champs** : fond `backgroundElement`, rayon 14, focus accent 1,5 px,
  erreur destructive, recherche avec icône et effacement `X`.
- **États vides / erreurs** : `NativeEmptyState` (icône dans un cercle
  `primarySoft` de 72 px, titre `heading`, message gris centré),
  `NativeErrorState`, squelettes animés (désactivés si animations réduites).
- **Barre d'onglets** : `LiquidTabBar` en verre, pilule active, icônes Lucide
  (maison, boussole, cloche, envoi), bouton composer `+`, badge rouge.

## Identité unifiée

Source de vérité : `@qoe/config/identity` (`resolveDisplayName`,
`resolvePublicHandle`, `shouldShowPublicHandle`, `resolveInitials`,
`isVerifiedAccount`). Le web (`UserIdentity.tsx`) et le mobile consomment les
mêmes fonctions.

- `NativeAvatar` : image (repli initiales calculé par `resolveInitials`),
  cercle personne / squircle média, anneau `ring` (`accent` ou `subtle`),
  badge certifié en coin optionnel, `loading`, tailles standard
  `NATIVE_AVATAR_SIZES` (xs 28, sm 36, md 44, lg 56, xl 80).
- `NativeUserHandle` : nom affiché tronqué + badge vérifié (`isCertified`
  serveur uniquement) + handle gris `@…` (masqué s'il répète le nom) +
  badge de rôle optionnel. Modes `inline` (bylines, listes) ou `below`
  (profils, en-têtes).
- `NativeUserIdentity` : avatar + `NativeUserHandle` + méta libre + action
  à droite ; un seul bloc pour listes, suggestions, conversation, réglages.
- `NativeVerifiedBadge` : même dessin que le web (`CertifiedBadge` de
  `@qoe/brand/native`), annoncé « Compte certifié ».
- `NativeRoleBadge` : `author` (Auteur), `media` (Média), `owner`
  (Propriétaire), `admin` (Administrateur), `editor` (Éditeur), `writer`
  (Rédacteur), `viewer` (Lecteur), `member` (Membre).
- La certification n'est jamais déduite d'un rôle ou d'un abonnement :
  seul le booléen `isCertified` renvoyé par le serveur l'active.

## Navigation

### App de lecture

- Barre d'onglets `LiquidTabBar` (verre, pilule active) : Profil, Explorer,
  Feed, Activité, bouton composer `+` ; l'onglet Messages reste sur le web Expo.
- Tiroir `features/sidebar/sidebar.tsx` : identité unifiée, compteurs façon X,
  entrée « Studio Créateur » en carte indigo distincte (si le rôle le permet),
  puis navigation du manifeste `getMobileNavEntries(isCreatorOrAdmin)`, et
  Réglages / Support en bas. Aucun libellé ni chemin en dur : tout vient de
  `packages/config/src/surfaces-mobile.ts`.

### Studio (même coquille, autre mode)

- Les surfaces studio mobile vivent dans
  `packages/config/src/surfaces-mobile-studio.ts`
  (`getStudioMobileSurfaces()`), sans toucher aux onglets ni aux entrées
  lecteur du manifeste.
- **Une seule sidebar** : le studio est monté dans
  `apps/mobile/src/app/studio/_layout.tsx` avec le même `AppDrawer` que la
  lecture (même geste, même animation, même deck). `features/sidebar/sidebar.tsx`
  détecte le mode (`/studio` + accès `isCreator`) et change son contenu et son
  accent (`NativeAccentProvider accent="studio"`), sans deuxième tiroir :
  - Espace courant (avatar, identité unifiée, badge de rôle) + sélecteur
    d'espace de travail (ActionSheet) ;
  - **Retour à l'app de lecture** (vers `/`) ;
  - Sections du studio : Pilotage (Tableau de bord), Publication (Articles,
    Écrire un article, Agenda, Médias, Catégories), Audience (Abonnés, Revenus,
    Modération), Organisation (Équipe, Clés API `?tab=api-keys`, Créer un média),
    Compte (Réglages).
- `features/studio/studio-shell.tsx` — `StudioScreenShell` : accent indigo,
  fond `sidebar`, en-tête flottant en verre liquide (`NativeGlassSurface`)
  avec bouton menu (ouvre le `AppDrawer`), titre centré et sélecteur d'espace
  de travail. Plus aucun tiroir modal local.
- Les 12 écrans studio consomment `StudioScreenShell` ; l'éditeur d'article
  passe `backTo="/studio/articles"`.
- Les rôles sans accès studio (`!isCreator`) gardent la sidebar lecteur, même
  sur `/studio` ; l'écran affiche son état d'accès réservé.
- `studio-nav.ts` (pur, testé) regroupe les surfaces, résout l'état actif
  (y compris `?tab=`) et masque Équipe / Clés API hors espace média.
  `studio-nav-icons.ts` et `studio-workspace-meta.ts` portent les icônes et
  métadonnées d'affichage partagées entre sidebar et coquille.

## Écrans et composants

- `NativeText` : variantes + tons (`default`, `secondary`, `tertiary`,
  `brand`, `danger`, `success`, `onPrimary`, `inherit`), échelle de texte.
- `NativeButton`, `NativeIconButton`, `NativeFAB` : 5 variantes, états
  normal / pressé / désactivé / chargement.
- `NativeCard`, `NativeDivider` : `outlined`, `filled`, `elevated`, `plain`.
- `NativeTextField`, `NativeSearchField` : libellé, aide, erreur, focus.
- `NativeListSection`, `NativeListRow` (`titleNode` pour une identité riche),
  `NativeToggleRow`, `NativeSelectRow`, `NativeActionRow`,
  `NativeListSeparator`, `NativeFootnote`.
- `NativeScreen`, `NativePageHeader` (grand titre + `eyebrow` + sous-titre).
- `NativeEmptyState`, `NativeErrorBanner`, `NativeErrorState`,
  `NativeLoadingState`, `NativeSpinner`, `NativeBadge`, `NativeUnreadDot`,
  `NativeInlineMessage`, `NativeToast`, squelettes.
- `NativeSegmentedControl` (`pill`, `underline` façon X pour les profils).
- `NativeGlassView`, `NativeGlassSurface`, `NATIVE_GLASS_RECIPE`,
  `resolveGlassTone` : verre liquide partagé (source unique du rendu
  `LiquidTabBar`).
- `apps/mobile/src/components/ui/` — point d'entrée des écrans et adaptateurs
  (feuille d'actions, feuille de signalement, toast impératif, badges de
  marque, `FAB`, `EmptyState`, `ErrorMessage`, `ThemedText`, `Avatar`).
- Cartes et contenus : `components/article/article-card.tsx` (couverture,
  byline unifiée, titre, extrait, méta, bouton Lire), `ThoughtHeader`,
  `ThoughtCard`, profils, notifications, conversations, commentaires et
  annotations consomment l'identité partagée.
- `apps/mobile/src/features/article/article-comments.tsx` — discussion
  d'article (commentaires, réponses, suppression, signalement) : uniquement
  des composants `@/components/ui`.
- `apps/mobile/src/app/legal.tsx` et `service-status.tsx` — documents légaux
  et état du service via `settings-ui`.
- `apps/mobile/src/components/providers/native-ui-provider.tsx` — branche le
  provider sur les réglages utilisateur (thème, contraste, taille du texte,
  animations réduites) quand une session existe.

## États obligatoires

Chaque composant interactif montre dans le labo : normal, pressé, désactivé,
erreur (champs), chargement, clair, sombre et plusieurs tailles de texte
(90 %, 100 %, 110 %, 125 %). Les props `pressed`, `focused`, `loading`,
`disabled`, `error` servent au labo. Le labo montre aussi la section
« Identité unifiée » (avatars, nom + handle + badge vérifié, rôles, accent
studio).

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
4. Le labo permet de basculer clair/sombre/système, contraste renforcé,
   animations réduites et tailles de texte (90/100/110/125 %).
5. Le labo est réservé à `__DEV__` : en production, la route affiche un
   message et l'entrée Réglages n'apparaît pas.

Le catalogue testable du labo est dans
`apps/mobile/src/features/dev/ui-lab-catalog.ts`.

## Tests

- `packages/ui/src/native/__tests__/native.test.ts` : palettes, thème résolu,
  échelle de texte, apparence des boutons.
- `packages/ui/src/native/__tests__/glass.test.ts` : recette exacte du
  `LiquidTabBar` (intensité, épaisseur, teinte 40 %, bordure, liseré).
- `packages/config/src/__tests__/identity.test.ts` : règles partagées nom,
  handle, initiales, certification.
- `packages/config/src/__tests__/studio-surfaces.test.ts` : surfaces studio
  mobile sans pollution des onglets / de la sidebar.
- `apps/mobile/src/features/studio/studio-nav.test.ts` : groupes du tiroir
  studio, état actif `?tab=`, rôles.
- `apps/mobile/src/components/ui/ui-layer.wiring.test.ts` : aucun `TextInput`,
  `ActivityIndicator` ou `Switch` brut dans les écrans, aucun import du vieux
  `components/ui/button`, labo complet, règle documentée.

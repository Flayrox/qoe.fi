// =====================================================================
// 🧪 Catalogue du labo UI (pur, testable sans rendu React Native)
// =====================================================================
// Source de vérité de ce que le labo montre : chaque composant exporté par
// `@qoe/ui/native` et chaque état exigé doivent apparaître ici.
// =====================================================================

export const UI_LAB_SECTIONS = [
  'controles',
  'surfaces',
  'typographie',
  'couleurs',
  'boutons',
  'champs',
  'navigation',
  'flux',
  'verre',
  'cartes',
  'listes',
  'onglets',
  'retours',
  'squelettes',
  'conteneurs',
  'identite',
  'signature',
] as const;

export type UiLabSection = (typeof UI_LAB_SECTIONS)[number];

/** Tous les composants et helpers exportés par `@qoe/ui/native`. */
export const UI_LAB_COMPONENTS = [
  // Thème & jetons
  'NativeUIProvider',
  'NativeAccentProvider',
  'useNativeTheme',
  'buildNativePalette',
  'resolveNativeTheme',
  'normalizeFontScale',
  'scaleFontSize',
  'NATIVE_SPACING',
  'NATIVE_RADII',
  'concentricRadius',
  'NATIVE_TOUCH',
  'NATIVE_SHADOWS',
  'NATIVE_MOTION',
  'NATIVE_MAX_CONTENT_WIDTH',
  'NATIVE_TEXT_VARIANTS',
  'NATIVE_GLASS_RECIPE',
  'resolveGlassTone',
  'resolveGlassRenderMode',
  'useReduceTransparency',
  'NativeGlassGroup',
  'NativeGlassView',
  'NativeGlassSurface',
  'toneColor',
  // Texte & horodatage
  'NativeText',
  'NativeTimestamp',
  // Actions
  'NativeButton',
  'NativeIconButton',
  'NativeFAB',
  'NativeFilterChip',
  'NativeActionBar',
  'getButtonAppearance',
  'getIconButtonAppearance',
  // Cartes, flux & éditorial
  'NativeCard',
  'NativeDivider',
  'NativeFeedRow',
  'NativeEditorialCard',
  // Champs & recherche
  'NativeTextField',
  'NativeSearchField',
  'NativeSearchPill',
  // Listes
  'NativeListSection',
  'NativeListRow',
  'NativeToggleRow',
  'NativeSelectRow',
  'NativeActionRow',
  'NativeListSeparator',
  'NativeFootnote',
  // Conteneurs & feuilles
  'NativeScreen',
  'NativePageHeader',
  'NativeSheet',
  // Retours
  'NativeEmptyState',
  'NativeErrorBanner',
  'NativeErrorState',
  'NativeLoadingState',
  'NativeSpinner',
  'NativeBadge',
  'NativeUnreadDot',
  'NativeInlineMessage',
  'NativeToast',
  'getBadgeColors',
  'NativeSkeleton',
  'SkeletonText',
  'SkeletonCircle',
  'SkeletonPill',
  'PostLoadingPlaceholder',
  'PostFeedLoadingPlaceholder',
  // Avatar, identité & onglets
  'NativeAvatar',
  'NativeAvatarStack',
  'NATIVE_AVATAR_SIZES',
  'NativeVerifiedBadge',
  'NativeRoleBadge',
  'NativeUserHandle',
  'NativeUserIdentity',
  'NativeSegmentedControl',
  'NativeStickyTabs',
] as const;

/** États et axes visuels que le labo doit montrer pour les composants. */
export const UI_LAB_STATES = [
  'normal',
  'pressed',
  'disabled',
  'error',
  'loading',
  'light',
  'dark',
  'text-scale',
] as const;

export type UiLabState = (typeof UI_LAB_STATES)[number];

/** Échelles de texte affichables dans le labo (facteurs du provider). */
export const UI_LAB_TEXT_SCALES = [0.9, 1, 1.1, 1.25] as const;

/** Éléments signature conservés dans `apps/mobile` (hors couche générique). */
export const UI_LAB_SIGNATURE_COMPONENTS = [
  'LiquidTabBar',
  'DynamicMorphingHeader',
  'CustomSubHeader',
  'LiquidElasticButton',
  'ActionSheet',
  'NativeReader',
] as const;

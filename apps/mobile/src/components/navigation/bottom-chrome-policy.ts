// =====================================================================
// 🧭 Politique centralisée du chrome (barre basse, boutons verre, scroll)
// =====================================================================
// Une seule source de vérité pour toute l'app :
// - UNE seule `LiquidTabBar` persistante montée dans le shell racine
//   (jamais recréée ni dupliquée sur les profils tiers).
// - UN seul gabarit de boutons ronds Liquid Glass dans les en-têtes
//   (`CHROME_BUTTON_SIZE = 40`, icône `20`).
// - UN seul jeu de seuils cumulés et de durées d'animation de scroll.
//
// Règles inspirées de X iOS 26 :
// - Onglets racines `(tabs)`   → `'tabs-morph'` (pillule ↔ cercle + FAB `+`).
// - Onglets racines Studio     → `'studio-tabs'` (MÊME pillule persistante,
//                                 4 icônes Studio + FAB `+` Nouvel article).
// - Profil d'un tiers `/user/*`→ `'profile-dock'` (MÊME pillule persistante,
//                                 morphing identique, FAB `+` → `@` en place).
// - Fil de pensée `/thought/*` → `'reply-capsule'` (MÊME pillule persistante
//                                 sans FAB + capsule verre de réponse `10 pt`
//                                 au-dessus, qui s'étend en carte au clavier).
// - Article `/article/*`       → `'reader-toolbar'` (barre de lecture).
// - Modale `/compose`          → `'compose-modal'` (barre figée derrière la
//                                 modale native sans saut ni clignotement).
// - Flux focalisés             → `'none'` (DM, réglages, éditeurs Studio).
// =====================================================================

export type BottomChromeMode =
  | 'tabs-morph'
  | 'studio-tabs'
  | 'profile-dock'
  | 'reply-capsule'
  | 'reader-toolbar'
  | 'compose-modal'
  | 'none';

export type BottomFabMode = 'compose' | 'mention' | 'article' | 'none';

/** Les 4 routes racines de la facette Créateur (partagées entre tab bar & drawer). */
export const STUDIO_TAB_ROUTES = [
  { key: 'studio-hub', name: 'studio-hub', path: '/studio' },
  { key: 'studio-articles', name: 'studio-articles', path: '/studio/articles' },
  { key: 'studio-analytics', name: 'studio-analytics', path: '/studio/analytics' },
  { key: 'studio-audience', name: 'studio-audience', path: '/studio/audience' },
] as const;

/** Retourne l'index (0..3) de l'onglet Studio actif, ou `-1` hors des 4 racines Studio. */
export function resolveStudioTabIndex(segments: readonly string[]): number {
  if (segments[0] !== 'studio') return -1;
  const sub = segments[1] ?? '';
  const leaf = segments[2] ?? '';
  if (sub === '' || sub === 'index') return 0;
  if (sub === 'articles' && (leaf === '' || leaf === 'index')) return 1;
  if (sub === 'analytics' && (leaf === '' || leaf === 'index')) return 2;
  if (sub === 'audience' && (leaf === '' || leaf === 'index')) return 3;
  return -1;
}

export function isStudioRootRoute(segments: readonly string[]): boolean {
  return resolveStudioTabIndex(segments) >= 0;
}

/** Gabarit unique des boutons ronds Liquid Glass dans tous les headers. */
export const CHROME_METRICS = {
  buttonSize: 40,
  buttonRadius: 20,
  iconSize: 20,
  headerShowMs: 280,
  headerHideMs: 320,
} as const;

/** Seuils partagés entre tous les écrans qui masquent/réduisent leur chrome. */
export const SCROLL_CHROME_THRESHOLDS = {
  /** En dessous de ce scrollY, le chrome reste toujours déployé. */
  topRestoreY: 30,
  /** Distance minimale parcourue avant d'autoriser une réduction/masquage. */
  collapseMinY: 80,
  /** Défilement cumulé vers le bas requis pour réduire/masquer (anti-nervosité). */
  downAccumThreshold: 64,
  /** Défilement cumulé vers le haut requis pour ré-afficher. */
  upAccumThreshold: 32,
} as const;

export interface BottomChromeConfig {
  mode: BottomChromeMode;
  /** Vrai si la `LiquidTabBar` unique reste affichée sur cet écran. */
  showsTabBar: boolean;
  /** Mode du FAB flottant unique (`+` composer, `@` mentionner, ou masqué). */
  fabMode: BottomFabMode;
  /** Vrai si la barre reste figée dans son dernier état (modale par-dessus). */
  freezesTabBar: boolean;
  /** Vrai si le scroll réduit la barre en cercle gauche + FAB aligné. */
  morphsOnScroll: boolean;
  /** Vrai si le header supérieur peut s'effacer après `downAccumThreshold`. */
  hidesHeaderOnScroll: boolean;
  /** Vrai si un flou bas permanent est autorisé sous le contenu. */
  usesBottomEdgeBlur: boolean;
}

const POLICY_BY_MODE: Record<BottomChromeMode, BottomChromeConfig> = {
  'tabs-morph': {
    mode: 'tabs-morph',
    showsTabBar: true,
    fabMode: 'compose',
    freezesTabBar: false,
    morphsOnScroll: true,
    hidesHeaderOnScroll: true,
    usesBottomEdgeBlur: false,
  },
  'studio-tabs': {
    mode: 'studio-tabs',
    showsTabBar: true,
    fabMode: 'article',
    freezesTabBar: false,
    morphsOnScroll: true,
    hidesHeaderOnScroll: false,
    usesBottomEdgeBlur: false,
  },
  'profile-dock': {
    mode: 'profile-dock',
    showsTabBar: true,
    fabMode: 'mention',
    freezesTabBar: false,
    morphsOnScroll: true,
    hidesHeaderOnScroll: false,
    usesBottomEdgeBlur: false,
  },
  'reply-capsule': {
    mode: 'reply-capsule',
    showsTabBar: true,
    fabMode: 'none',
    freezesTabBar: false,
    morphsOnScroll: true,
    hidesHeaderOnScroll: true,
    usesBottomEdgeBlur: false,
  },
  'reader-toolbar': {
    mode: 'reader-toolbar',
    showsTabBar: false,
    fabMode: 'none',
    freezesTabBar: false,
    morphsOnScroll: false,
    hidesHeaderOnScroll: true,
    usesBottomEdgeBlur: false,
  },
  'compose-modal': {
    mode: 'compose-modal',
    showsTabBar: true,
    fabMode: 'compose',
    freezesTabBar: true,
    morphsOnScroll: false,
    hidesHeaderOnScroll: false,
    usesBottomEdgeBlur: false,
  },
  none: {
    mode: 'none',
    showsTabBar: false,
    fabMode: 'none',
    freezesTabBar: false,
    morphsOnScroll: false,
    hidesHeaderOnScroll: false,
    usesBottomEdgeBlur: false,
  },
};

export function getBottomChromePolicy(mode: BottomChromeMode): BottomChromeConfig {
  return POLICY_BY_MODE[mode];
}

/**
 * Résout le mode de chrome bas à partir des segments Expo Router.
 */
export function resolveBottomChromeMode(segments: readonly string[]): BottomChromeMode {
  const root = segments[0] ?? '';
  if (root === '(tabs)') return 'tabs-morph';
  if (isStudioRootRoute(segments)) return 'studio-tabs';
  if (root === 'user' && segments.length === 2) return 'profile-dock';
  if (root === 'thought') return 'reply-capsule';
  if (root === 'article') return 'reader-toolbar';
  if (root === 'compose') return 'compose-modal';
  return 'none';
}

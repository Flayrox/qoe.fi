// =====================================================================
// 🧭 Politique centralisée du chrome bas & des seuils de scroll
// =====================================================================
// Une seule source de vérité pour décider, selon l'écran, si la barre
// flottante reste visible, se morph au scroll, cède sa place à une
// capsule de réponse ou disparaît totalement.
//
// Règles inspirées de X iOS 26 :
// - Onglets racines `(tabs)`   → `'tabs-morph'` (pillule ↔ cercle + FAB `+`).
// - Profil d'un tiers `/user/*`→ `'profile-dock'` (pillule toujours visible
//                                 + FAB contextuel `@` pour mentionner).
// - Fil de pensée `/thought/*` → `'reply-capsule'` (capsule verre répondre,
//                                 aucune tab bar ni flou bas parasite).
// - Article `/article/*`       → `'reader-toolbar'` (barre de lecture).
// - Flux focalisés             → `'none'` (compose, DM, réglages, studio).
// =====================================================================

export type BottomChromeMode =
  'tabs-morph' | 'profile-dock' | 'reply-capsule' | 'reader-toolbar' | 'none';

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
  /** Vrai si la barre inférieure doit rester ancrée et accessible. */
  keepsBottomNav: boolean;
  /** Vrai si le scroll peut réduire la barre inférieure. */
  morphsOnScroll: boolean;
  /** Vrai si le header supérieur peut s'effacer après `downAccumThreshold`. */
  hidesHeaderOnScroll: boolean;
  /** Vrai si un flou bas permanent est autorisé sous le contenu. */
  usesBottomEdgeBlur: boolean;
}

const POLICY_BY_MODE: Record<BottomChromeMode, BottomChromeConfig> = {
  'tabs-morph': {
    mode: 'tabs-morph',
    keepsBottomNav: true,
    morphsOnScroll: true,
    hidesHeaderOnScroll: true,
    usesBottomEdgeBlur: false,
  },
  'profile-dock': {
    mode: 'profile-dock',
    keepsBottomNav: true,
    morphsOnScroll: false,
    hidesHeaderOnScroll: false,
    usesBottomEdgeBlur: false,
  },
  'reply-capsule': {
    mode: 'reply-capsule',
    keepsBottomNav: false,
    morphsOnScroll: false,
    hidesHeaderOnScroll: true,
    usesBottomEdgeBlur: false,
  },
  'reader-toolbar': {
    mode: 'reader-toolbar',
    keepsBottomNav: false,
    morphsOnScroll: false,
    hidesHeaderOnScroll: true,
    usesBottomEdgeBlur: false,
  },
  none: {
    mode: 'none',
    keepsBottomNav: false,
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
  if (root === 'user' && segments.length === 2) return 'profile-dock';
  if (root === 'thought') return 'reply-capsule';
  if (root === 'article') return 'reader-toolbar';
  return 'none';
}

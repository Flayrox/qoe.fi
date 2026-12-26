// =====================================================================
// 🎞️ motion.ts — Physiques de ressort & courbes Reanimated 4
// =====================================================================
// Référentiel unique des micro-interactions Qoe Mobile (spécification UX).
// - Ressorts calibrés pour 120 Hz (damping / stiffness / mass).
// - Timings courts pour les fondus et transitions déclaratives.
// - Helpers de réduction de mouvement (`resolveMotionDuration`).
// =====================================================================

import { Easing, type WithSpringConfig, type WithTimingConfig } from 'react-native-reanimated';

/** Pilule tab bar, indicateur d'onglets, pill temps réel, envoi bulle chat. */
export const SPRING_SNAPPY: Readonly<WithSpringConfig> = Object.freeze({
  damping: 24,
  stiffness: 320,
  mass: 0.6,
});

/** Cœur Like, icône Signet, pop bouton Envoi, rebond élastique `+`. */
export const SPRING_ELASTIC: Readonly<WithSpringConfig> = Object.freeze({
  damping: 14,
  stiffness: 280,
  mass: 0.55,
});

/** Ouverture/fermeture Drawer, expansion GlassComposer, Focus Recherche. */
export const SPRING_FLUID: Readonly<WithSpringConfig> = Object.freeze({
  damping: 28,
  stiffness: 220,
  mass: 0.85,
});

/** Fermeture swipe-down Lightbox & ActionSheet. */
export const SPRING_DISMISS: Readonly<WithSpringConfig> = Object.freeze({
  damping: 26,
  stiffness: 260,
  mass: 0.7,
});

/** Fondus micro, apparition barre de progression, opacité backdrop. */
export const TIMING_MICRO: Readonly<WithTimingConfig> = Object.freeze({
  duration: 160,
  easing: Easing.bezier(0.2, 0, 0, 1),
});

/** Fondu court utilisé lorsque `reduceMotion` est actif (≤ 120 ms). */
export const TIMING_REDUCED: Readonly<WithTimingConfig> = Object.freeze({
  duration: 100,
  easing: Easing.bezier(0.2, 0, 0, 1),
});

/** Plafond maximal (ms) d'un fondu autorisé lorsque `reduceMotion` est actif. */
export const REDUCED_MOTION_MAX_DURATION_MS = 120;

/**
 * Résout une durée d'animation en respectant `reduceMotion`.
 * Lorsque `reduceMotion` est vrai, renvoie `reducedMs` borné dans `[0, 120]`
 * (0 ms par défaut pour un changement instantané sans translation).
 */
export function resolveMotionDuration(
  durationMs: number,
  reduceMotion: boolean,
  reducedMs = 0
): number {
  'worklet';
  if (!reduceMotion) {
    return Math.max(0, durationMs);
  }
  return Math.max(0, Math.min(REDUCED_MOTION_MAX_DURATION_MS, reducedMs));
}

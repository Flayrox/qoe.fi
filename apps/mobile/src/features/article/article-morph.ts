// =====================================================================
// 🎞️ article-morph.ts — Géométrie pure du morph Article ↔ Discussion
// =====================================================================
// Calcule les rectangles source / cible du vol de la photo de couverture
// (shared-element) entre la lecture d'article et la carte Post rétractée,
// ainsi que le pourcentage de reprise affiché sur la carte.
// =====================================================================

export interface MorphRect {
  x: number;
  y: number;
  width: number;
  height: number;
  borderRadius: number;
}

export interface MorphViewport {
  width: number;
  height: number;
  topInset: number;
}

/**
 * Détermine le rectangle de départ de la couverture :
 * - Si la couverture mesurée dans l'article intersecte l'écran visible,
 *   la photo part de sa position réelle (`wasVisible: true`).
 * - Sinon (lecteur déjà loin dans l'article, photo sortie en haut),
 *   la photo entre proprement depuis le haut du viewport (`wasVisible: false`)
 *   afin d'éviter un saut depuis `-2000 px`.
 */
export function resolveSourceCoverRect(
  measured: MorphRect | null,
  viewport: MorphViewport
): { rect: MorphRect; wasVisible: boolean } {
  const valid =
    measured != null &&
    Number.isFinite(measured.width) &&
    Number.isFinite(measured.height) &&
    measured.width > 12 &&
    measured.height > 12;

  if (valid && measured.y + measured.height > viewport.topInset && measured.y < viewport.height) {
    return { rect: measured, wasVisible: true };
  }

  return {
    rect: {
      x: 20,
      y: viewport.topInset + 16,
      width: Math.max(120, viewport.width - 40),
      height: 140,
      borderRadius: 12,
    },
    wasVisible: false,
  };
}

/**
 * Pourcentage de reprise affiché sur la carte rétractée (null si tout au
 * début ou déjà terminé).
 */
export function formatResumePercent(progressRatio: number): number | null {
  if (!Number.isFinite(progressRatio)) return null;
  if (progressRatio < 0.04 || progressRatio > 0.96) return null;
  return Math.round(progressRatio * 100);
}

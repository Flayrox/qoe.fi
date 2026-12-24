// =====================================================================
// 🔤 typography — échelle de lecture issue de la préférence fontScale
// =====================================================================
// Le serveur stocke `fontScale` en pourcentage (90, 100, 110, 125).
// Le lecteur d'article applique cette échelle à TOUS ses moteurs (natif
// iOS/Android et repli HTML) pour que le réglage « Taille du texte » soit
// réellement suivi, sans dépendre de la taille système du téléphone.
// =====================================================================

const MIN_SCALE = 0.8;
const MAX_SCALE = 1.6;

/** Convertit le pourcentage serveur (ou une valeur absente) en facteur sûr. */
export function normalizeFontScale(percent: number | null | undefined): number {
  if (typeof percent !== 'number' || !Number.isFinite(percent) || percent <= 0) {
    return 1;
  }
  const factor = percent / 100;
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, factor));
}

/** Applique l'échelle à une taille en points/pixels (arrondi 0,1). */
export function scaleFontSize(size: number, scale: number): number {
  return Math.round(size * scale * 10) / 10;
}

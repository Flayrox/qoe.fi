// =====================================================================
// 📖 article-analytics-core — calculs purs du suivi de lecture mobile
// =====================================================================

/** Profondeur de défilement (0–100) d'une ScrollView. */
export function scrollDepthPercent(
  offsetY: number,
  contentHeight: number,
  viewportHeight: number
): number {
  const scrollable = contentHeight - viewportHeight;
  if (!Number.isFinite(scrollable) || scrollable <= 0) return 0;
  if (!Number.isFinite(offsetY) || offsetY <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((offsetY / scrollable) * 100)));
}

/** Une session sans temps ni défilement n'est pas un rapport utile. */
export function shouldReportReading(dwellSeconds: number, maxScrollPercent: number): boolean {
  return dwellSeconds > 0 || maxScrollPercent > 0;
}

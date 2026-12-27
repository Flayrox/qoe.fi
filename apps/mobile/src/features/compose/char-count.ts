// =====================================================================
// 🧮 char-count.ts — Longueur pondérée alignée sur Go API
// =====================================================================
// Parité exacte avec `validateContentLen` (`apps/api/internal/modules/posts/create.go`) :
//   - Chaque URL externe compte pour 20 caractères.
//   - Chaque URL interne (/post/, /article/, /thought/) compte pour 0.
// =====================================================================

const URL_REGEX = /https?:\/\/[^\s]+/gi;
const EXTERNAL_URL_WEIGHT = 20;

export function calculateWeightedCharCount(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;

  let weight = Array.from(trimmed).length;
  const matches = trimmed.match(URL_REGEX);
  if (!matches) return weight;

  for (const url of matches) {
    weight -= Array.from(url).length;
    const isInternal =
      url.includes('/post/') || url.includes('/article/') || url.includes('/thought/');
    if (!isInternal) {
      weight += EXTERNAL_URL_WEIGHT;
    }
  }
  return Math.max(0, weight);
}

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

const HTML_ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&nbsp;': ' ',
  '&apos;': "'",
  '&eacute;': 'é',
  '&egrave;': 'è',
  '&agrave;': 'à',
  '&ccedil;': 'ç',
  '&ucirc;': 'û',
  '&ocirc;': 'ô',
  '&ecirc;': 'ê',
  '&icirc;': 'î',
  '&acirc;': 'â',
  '&laquo;': '«',
  '&raquo;': '»',
  '&mdash;': '—',
  '&ndash;': '–',
  '&hellip;': '…',
  '&rsquo;': '’',
  '&lsquo;': '‘',
  '&ldquo;': '“',
  '&rdquo;': '”',
};

function decodeHtmlEntities(input: string): string {
  return input.replace(/&(?:#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (entity) => {
    if (entity in HTML_ENTITIES) return HTML_ENTITIES[entity] as string;
    if (entity.startsWith('&#x')) {
      const code = Number.parseInt(entity.slice(3, -1), 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : entity;
    }
    if (entity.startsWith('&#')) {
      const code = Number.parseInt(entity.slice(2, -1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : entity;
    }
    return entity;
  });
}

/**
 * Extrait une phrase réelle de l'article proche de la position de lecture
 * (`ratio` dans `[0, 1]`), nettoyée du HTML et tronquée proprement.
 */
export function extractReadingExcerpt(
  htmlOrText: string | null | undefined,
  ratio: number,
  maxLength = 150
): string | null {
  if (!htmlOrText) return null;
  const cleaned = decodeHtmlEntities(
    htmlOrText
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/<\/(p|div|h[1-6]|li|blockquote)>/gi, '. ')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/\.\s*\./g, '.')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return null;

  const sentences = cleaned
    .split(/(?<=[.!?…])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 25);

  const candidates = sentences.length > 0 ? sentences : cleaned.length >= 25 ? [cleaned] : [];
  if (candidates.length === 0) return null;

  const clamped = Number.isFinite(ratio) ? Math.min(1, Math.max(0, ratio)) : 0;
  const index = Math.min(
    candidates.length - 1,
    Math.max(0, Math.floor(clamped * candidates.length))
  );
  const selected = candidates[index] ?? candidates[0] ?? '';

  if (selected.length <= maxLength) return selected;

  const limit = Math.max(20, maxLength - 1);
  const sliced = selected.slice(0, limit);
  const lastSpace = sliced.lastIndexOf(' ');
  const trimmed = (lastSpace > limit * 0.6 ? sliced.slice(0, lastSpace) : sliced).replace(
    /[,;:.\s]+$/,
    ''
  );
  return `${trimmed}…`;
}

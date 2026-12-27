// =====================================================================
// 🗂️ annotation-layers.ts — Calques d'annotations & notes d'auteur
// =====================================================================
// Permet de basculer proprement entre :
//   - 'all'    : tout (notes d'auteur + les miennes + communauté)
//   - 'author' : passages expliqués par l'auteur uniquement
//   - 'mine'   : mes surlignages / notes uniquement
//   - 'public' : notes publiques des lecteurs (hors auteur)
//   - 'off'    : lecture pure, aucune marque visible
// =====================================================================

import AsyncStorage from '@react-native-async-storage/async-storage';

export type AnnotationLayer = 'all' | 'author' | 'mine' | 'public' | 'off';

export type LayerHighlightLike = {
  isOfficial?: boolean;
  isPublic?: boolean;
  readerId?: string;
  note?: string | null;
  pending?: boolean;
};

const STORAGE_KEY = 'qoe.reader.annotationLayer.v1';

export const ANNOTATION_LAYER_ORDER: readonly AnnotationLayer[] = [
  'all',
  'author',
  'mine',
  'public',
  'off',
];

export function isValidAnnotationLayer(value: unknown): value is AnnotationLayer {
  return (
    value === 'all' ||
    value === 'author' ||
    value === 'mine' ||
    value === 'public' ||
    value === 'off'
  );
}

/**
 * Un passage est une « explication de l'auteur » s'il est marqué officiel
 * (`isOfficial`) OU s'il s'agit d'une note publique écrite par l'auteur de
 * l'article.
 */
export function isAuthorExplanation(
  highlight: LayerHighlightLike | null | undefined,
  articleAuthorId?: string | null
): boolean {
  if (!highlight) return false;
  if (highlight.isOfficial === true) return true;
  if (
    Boolean(articleAuthorId) &&
    highlight.readerId === articleAuthorId &&
    highlight.isPublic === true &&
    Boolean(highlight.note?.trim())
  ) {
    return true;
  }
  return false;
}

export function isOwnHighlight(
  highlight: LayerHighlightLike | null | undefined,
  currentUserId?: string | null
): boolean {
  if (!highlight) return false;
  if (highlight.pending === true) return true;
  return Boolean(currentUserId && highlight.readerId === currentUserId);
}

export function filterHighlightsByLayer<T extends LayerHighlightLike>(
  highlights: readonly (T | null | undefined)[],
  layer: AnnotationLayer,
  currentUserId?: string | null,
  articleAuthorId?: string | null
): T[] {
  if (layer === 'off') return [];
  const out: T[] = [];
  for (const h of highlights) {
    if (!h) continue;
    const isAuthor = isAuthorExplanation(h, articleAuthorId);
    const isMine = isOwnHighlight(h, currentUserId);
    const isPublic = h.isPublic === true;

    if (layer === 'all') {
      if (isAuthor || isMine || isPublic) out.push(h);
    } else if (layer === 'author') {
      if (isAuthor) out.push(h);
    } else if (layer === 'mine') {
      if (isMine) out.push(h);
    } else if (layer === 'public') {
      if (isPublic && !isAuthor) out.push(h);
    }
  }
  return out;
}

export function countHighlightsByLayer(
  highlights: readonly (LayerHighlightLike | null | undefined)[],
  currentUserId?: string | null,
  articleAuthorId?: string | null
): { all: number; author: number; mine: number; public: number } {
  let all = 0;
  let author = 0;
  let mine = 0;
  let pub = 0;

  for (const h of highlights) {
    if (!h) continue;
    const isAuthor = isAuthorExplanation(h, articleAuthorId);
    const isMine = isOwnHighlight(h, currentUserId);
    const isPublic = h.isPublic === true;

    if (isAuthor || isMine || isPublic) all += 1;
    if (isAuthor) author += 1;
    if (isMine) mine += 1;
    if (isPublic && !isAuthor) pub += 1;
  }

  return { all, author, mine, public: pub };
}

export async function loadAnnotationLayer(): Promise<AnnotationLayer> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    return isValidAnnotationLayer(raw) ? raw : 'all';
  } catch {
    return 'all';
  }
}

export async function saveAnnotationLayer(layer: AnnotationLayer): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, layer);
  } catch {
    // Stockage local best-effort.
  }
}

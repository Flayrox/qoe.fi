// =====================================================================
// 🔖 reading-progress.ts — Reprise de lecture précise par article
// =====================================================================
// Sauvegarde locale (AsyncStorage, bornée à 80 articles en LRU) de
// l'offset exact `scrollY`, du ratio [0..1] et de la hauteur de contenu
// afin de proposer une reprise exacte sans saut brutal à la réouverture.
// =====================================================================

import AsyncStorage from '@react-native-async-storage/async-storage';

export interface SavedReadingProgress {
  scrollY: number;
  ratio: number;
  contentHeight: number;
  updatedAt: number;
}

const STORAGE_KEY = 'qoe.reader.progress.v1';
const MAX_ENTRIES = 80;

export function shouldOfferResume(saved: SavedReadingProgress | null | undefined): boolean {
  if (!saved) return false;
  if (!Number.isFinite(saved.ratio) || !Number.isFinite(saved.scrollY)) return false;
  return saved.ratio >= 0.08 && saved.ratio <= 0.92 && saved.scrollY >= 240;
}

/**
 * Calcule l'offset `scrollY` cible à la reprise :
 * - Si la hauteur de contenu est dans ±10 % de la mesure sauvegardée,
 *   on restaure le `scrollY` exact.
 * - Sinon (ex. police / taille d'écran modifiée), on retombe sur le ratio.
 */
export function resolveResumeScrollY(
  saved: SavedReadingProgress,
  currentContentHeight: number,
  layoutHeight: number
): number {
  const maxScroll = Math.max(0, currentContentHeight - layoutHeight);
  if (maxScroll <= 0) return 0;

  if (
    Number.isFinite(saved.contentHeight) &&
    saved.contentHeight > 0 &&
    Math.abs(currentContentHeight - saved.contentHeight) / saved.contentHeight <= 0.1
  ) {
    return Math.min(maxScroll, Math.max(0, Math.round(saved.scrollY)));
  }

  const clampedRatio = Math.min(1, Math.max(0, saved.ratio));
  return Math.min(maxScroll, Math.max(0, Math.round(clampedRatio * maxScroll)));
}

function pruneMap(map: Record<string, SavedReadingProgress>): Record<string, SavedReadingProgress> {
  const entries = Object.entries(map);
  if (entries.length <= MAX_ENTRIES) return map;
  entries.sort((a, b) => (b[1]?.updatedAt ?? 0) - (a[1]?.updatedAt ?? 0));
  return Object.fromEntries(entries.slice(0, MAX_ENTRIES));
}

async function readAll(): Promise<Record<string, SavedReadingProgress>> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, SavedReadingProgress>;
  } catch {
    return {};
  }
}

export async function loadReadingProgress(articleId: string): Promise<SavedReadingProgress | null> {
  if (!articleId) return null;
  const all = await readAll();
  const entry = all[articleId];
  if (!entry || typeof entry.scrollY !== 'number' || typeof entry.ratio !== 'number') {
    return null;
  }
  return entry;
}

export async function saveReadingProgress(
  articleId: string,
  entry: SavedReadingProgress
): Promise<void> {
  if (!articleId) return;
  try {
    const all = await readAll();
    all[articleId] = entry;
    const pruned = pruneMap(all);
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(pruned));
  } catch {
    // Stockage local best-effort.
  }
}

export async function clearReadingProgress(articleId: string): Promise<void> {
  if (!articleId) return;
  try {
    const all = await readAll();
    if (!(articleId in all)) return;
    delete all[articleId];
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(all));
  } catch {
    // Stockage local best-effort.
  }
}

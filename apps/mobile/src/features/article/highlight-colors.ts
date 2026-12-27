// =====================================================================
// 🎨 highlight-colors.ts — Encres éditoriales de surlignage (local)
// =====================================================================
// 4 encres sobres inspirées du papier (Sable, Sauge, Ciel, Corail).
// Stockage local best-effort par id de surlignage (sans migration Go).
// =====================================================================

import AsyncStorage from '@react-native-async-storage/async-storage';

export type HighlightInk = 'coral' | 'sand' | 'sage' | 'sky';

export const HIGHLIGHT_INKS: readonly {
  key: HighlightInk;
  label: string;
  swatch: string;
  tint: string;
}[] = [
  {
    key: 'coral',
    label: 'Corail',
    swatch: 'hsl(16, 84%, 55%)',
    tint: 'hsla(16, 84%, 55%, 0.24)',
  },
  {
    key: 'sand',
    label: 'Sable',
    swatch: 'hsl(42, 82%, 52%)',
    tint: 'hsla(42, 82%, 52%, 0.28)',
  },
  {
    key: 'sage',
    label: 'Sauge',
    swatch: 'hsl(148, 38%, 46%)',
    tint: 'hsla(148, 38%, 46%, 0.26)',
  },
  {
    key: 'sky',
    label: 'Ciel',
    swatch: 'hsl(206, 72%, 54%)',
    tint: 'hsla(206, 72%, 54%, 0.24)',
  },
];

export const HIGHLIGHT_INK_ARGB: Record<HighlightInk, number> = {
  coral: 0x3de85d35,
  sand: 0x47e8b322,
  sage: 0x424aa372,
  sky: 0x3d3699db,
};

const STORAGE_KEY = 'qoe.highlight.inks.v1';

export function resolveHighlightTint(ink?: HighlightInk | null): string | null {
  if (!ink) return null;
  return HIGHLIGHT_INKS.find((entry) => entry.key === ink)?.tint ?? null;
}

export async function loadHighlightInks(): Promise<Record<string, HighlightInk>> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const clean: Record<string, HighlightInk> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (v === 'coral' || v === 'sand' || v === 'sage' || v === 'sky') {
        clean[k] = v;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export async function setHighlightInk(
  highlightId: string,
  ink: HighlightInk
): Promise<Record<string, HighlightInk>> {
  const current = await loadHighlightInks();
  const next = { ...current, [highlightId]: ink };
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Stockage local best-effort.
  }
  return next;
}

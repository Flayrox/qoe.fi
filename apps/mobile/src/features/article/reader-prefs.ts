// =====================================================================
// 📖 reader-prefs.ts — Préférences éditoriales locales du lecteur
// =====================================================================
// Complète `fontScale` (stocké côté serveur) avec 3 réglages locaux de
// confort immédiat : police (Serif / Sans), interligne et papier (Système
// / Sépia / OLED pur). Aucune couleur hex hors de cette palette papier
// documentée (jetons HSL pour le sépia afin de respecter Garde 5).
// =====================================================================

import AsyncStorage from '@react-native-async-storage/async-storage';

export type ReaderFontFamily = 'serif' | 'sans';
export type ReaderLineHeightKey = 'compact' | 'normal' | 'relaxed';
export type ReaderPaperTheme = 'default' | 'sepia' | 'oled';

export interface ReaderPreferences {
  fontFamily: ReaderFontFamily;
  lineHeight: ReaderLineHeightKey;
  paperTheme: ReaderPaperTheme;
}

export const DEFAULT_READER_PREFS: ReaderPreferences = {
  fontFamily: 'serif',
  lineHeight: 'normal',
  paperTheme: 'default',
};

export const READER_LINE_HEIGHT_MULTIPLIER: Record<ReaderLineHeightKey, number> = {
  compact: 1.48,
  normal: 1.65,
  relaxed: 1.88,
};

const STORAGE_KEY = 'qoe.reader.prefs.v1';

export function normalizeReaderPrefs(raw: unknown): ReaderPreferences {
  if (!raw || typeof raw !== 'object') return DEFAULT_READER_PREFS;
  const obj = raw as Record<string, unknown>;
  const fontFamily: ReaderFontFamily = obj.fontFamily === 'sans' ? 'sans' : 'serif';
  const lineHeight: ReaderLineHeightKey =
    obj.lineHeight === 'compact' || obj.lineHeight === 'relaxed' ? obj.lineHeight : 'normal';
  const paperTheme: ReaderPaperTheme =
    obj.paperTheme === 'sepia' || obj.paperTheme === 'oled' ? obj.paperTheme : 'default';
  return { fontFamily, lineHeight, paperTheme };
}

export function resolvePaperColors(paperTheme: ReaderPaperTheme): {
  background: string;
  text: string;
  textSecondary: string;
} | null {
  if (paperTheme === 'sepia') {
    return {
      background: 'hsl(39, 48%, 91%)',
      text: 'hsl(30, 22%, 17%)',
      textSecondary: 'hsl(31, 14%, 38%)',
    };
  }
  if (paperTheme === 'oled') {
    return {
      background: 'hsl(0, 0%, 0%)',
      text: 'hsl(0, 0%, 96%)',
      textSecondary: 'hsl(0, 0%, 66%)',
    };
  }
  return null;
}

export function estimateRemainingMinutes(readingTime: number, progress: number): number {
  if (!Number.isFinite(readingTime) || readingTime <= 0) return 0;
  const clamped = Math.min(1, Math.max(0, Number.isFinite(progress) ? progress : 0));
  if (clamped >= 0.96) return 0;
  return Math.max(1, Math.ceil(readingTime * (1 - clamped)));
}

export async function loadReaderPrefs(): Promise<ReaderPreferences> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_READER_PREFS;
    return normalizeReaderPrefs(JSON.parse(raw));
  } catch {
    return DEFAULT_READER_PREFS;
  }
}

export async function saveReaderPrefs(next: ReaderPreferences): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Stockage local best-effort.
  }
}

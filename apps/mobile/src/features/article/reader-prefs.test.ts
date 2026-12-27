import { describe, expect, it, vi } from 'vitest';

import {
  DEFAULT_READER_PREFS,
  READER_LINE_HEIGHT_MULTIPLIER,
  estimateRemainingMinutes,
  normalizeReaderPrefs,
  resolvePaperColors,
} from './reader-prefs';

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: vi.fn(async () => null),
    setItem: vi.fn(async () => undefined),
  },
}));

describe('reader-prefs', () => {
  it('normalise des valeurs invalides vers les défauts sûrs', () => {
    expect(normalizeReaderPrefs(null)).toEqual(DEFAULT_READER_PREFS);
    expect(
      normalizeReaderPrefs({ fontFamily: 'comic', lineHeight: 'huge', paperTheme: 'neon' })
    ).toEqual(DEFAULT_READER_PREFS);
    expect(
      normalizeReaderPrefs({ fontFamily: 'sans', lineHeight: 'relaxed', paperTheme: 'sepia' })
    ).toEqual({ fontFamily: 'sans', lineHeight: 'relaxed', paperTheme: 'sepia' });
  });

  it('résout les thèmes papier sépia et OLED sans altérer le mode système', () => {
    expect(resolvePaperColors('default')).toBeNull();
    expect(resolvePaperColors('sepia')?.background).toContain('hsl(');
    expect(resolvePaperColors('oled')?.background).toBe('hsl(0, 0%, 0%)');
    expect(READER_LINE_HEIGHT_MULTIPLIER.relaxed).toBeGreaterThan(
      READER_LINE_HEIGHT_MULTIPLIER.compact
    );
  });

  it('estime le temps restant de lecture à partir de la progression', () => {
    expect(estimateRemainingMinutes(10, 0)).toBe(10);
    expect(estimateRemainingMinutes(10, 0.5)).toBe(5);
    expect(estimateRemainingMinutes(10, 0.97)).toBe(0);
    expect(estimateRemainingMinutes(0, 0.2)).toBe(0);
  });
});

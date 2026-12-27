import { describe, expect, it, vi } from 'vitest';

import { HIGHLIGHT_INKS, resolveHighlightTint, setHighlightInk } from './highlight-colors';

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: vi.fn(async () => JSON.stringify({ a: 'sage', bad: 'neon' })),
    setItem: vi.fn(async () => undefined),
  },
}));

describe('highlight-colors', () => {
  it('expose 4 encres éditoriales en HSL/HSLA sans hex brut', () => {
    expect(HIGHLIGHT_INKS).toHaveLength(4);
    for (const ink of HIGHLIGHT_INKS) {
      expect(ink.swatch).toMatch(/^hsl\(/);
      expect(ink.tint).toMatch(/^hsla\(/);
    }
  });

  it('résout les teintes et filtre les valeurs invalides persistées', async () => {
    expect(resolveHighlightTint('sand')).toMatch(/^hsla\(/);
    expect(resolveHighlightTint(null)).toBeNull();
    const updated = await setHighlightInk('b', 'sky');
    expect(updated).toEqual({ a: 'sage', b: 'sky' });
  });
});

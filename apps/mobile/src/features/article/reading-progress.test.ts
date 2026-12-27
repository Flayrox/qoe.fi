import { describe, expect, it, vi } from 'vitest';

import {
  resolveResumeScrollY,
  shouldOfferResume,
  type SavedReadingProgress,
} from './reading-progress';

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: vi.fn().mockResolvedValue(null),
    setItem: vi.fn().mockResolvedValue(undefined),
  },
}));

describe('reading-progress', () => {
  it('offers resume only inside a meaningful reading window', () => {
    expect(shouldOfferResume(null)).toBe(false);
    expect(shouldOfferResume({ scrollY: 120, ratio: 0.2, contentHeight: 2000, updatedAt: 1 })).toBe(
      false
    );
    expect(
      shouldOfferResume({ scrollY: 400, ratio: 0.05, contentHeight: 9000, updatedAt: 1 })
    ).toBe(false);
    expect(
      shouldOfferResume({ scrollY: 2800, ratio: 0.95, contentHeight: 3800, updatedAt: 1 })
    ).toBe(false);
    expect(
      shouldOfferResume({ scrollY: 900, ratio: 0.42, contentHeight: 3000, updatedAt: 1 })
    ).toBe(true);
  });

  it('restores exact scrollY when content height is within ±10%', () => {
    const saved: SavedReadingProgress = {
      scrollY: 1234,
      ratio: 0.45,
      contentHeight: 3000,
      updatedAt: 1,
    };
    expect(resolveResumeScrollY(saved, 3120, 800)).toBe(1234);
  });

  it('falls back to ratio when content height shifted significantly', () => {
    const saved: SavedReadingProgress = {
      scrollY: 1234,
      ratio: 0.5,
      contentHeight: 3000,
      updatedAt: 1,
    };
    // Nouvelle hauteur très différente (ex. changement de police) → 0.5 * (4800 - 800) = 2000
    expect(resolveResumeScrollY(saved, 4800, 800)).toBe(2000);
  });

  it('clamps target scrollY inside [0, maxScroll]', () => {
    const saved: SavedReadingProgress = {
      scrollY: 5000,
      ratio: 0.9,
      contentHeight: 3000,
      updatedAt: 1,
    };
    expect(resolveResumeScrollY(saved, 3000, 800)).toBe(2200);
    expect(resolveResumeScrollY(saved, 600, 800)).toBe(0);
  });
});

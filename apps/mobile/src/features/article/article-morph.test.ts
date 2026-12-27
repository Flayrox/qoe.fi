import { describe, expect, it } from 'vitest';

import { formatResumePercent, resolveSourceCoverRect } from './article-morph';

describe('article-morph', () => {
  const viewport = { width: 390, height: 844, topInset: 59 };

  it('uses measured cover rect when visible inside viewport', () => {
    const measured = { x: 20, y: 260, width: 350, height: 197, borderRadius: 12 };
    expect(resolveSourceCoverRect(measured, viewport)).toEqual({
      rect: measured,
      wasVisible: true,
    });
  });

  it('falls back to a gentle top entry rect when cover scrolled above viewport', () => {
    const measured = { x: 20, y: -620, width: 350, height: 197, borderRadius: 12 };
    expect(resolveSourceCoverRect(measured, viewport)).toEqual({
      rect: { x: 20, y: 75, width: 350, height: 140, borderRadius: 12 },
      wasVisible: false,
    });
  });

  it('falls back when measured rect is null or zero-sized', () => {
    expect(resolveSourceCoverRect(null, viewport).wasVisible).toBe(false);
    expect(
      resolveSourceCoverRect({ x: 0, y: 0, width: 0, height: 0, borderRadius: 12 }, viewport)
        .wasVisible
    ).toBe(false);
  });

  it('formats resume percent only inside the active reading window', () => {
    expect(formatResumePercent(0)).toBeNull();
    expect(formatResumePercent(0.03)).toBeNull();
    expect(formatResumePercent(0.42)).toBe(42);
    expect(formatResumePercent(0.95)).toBe(95);
    expect(formatResumePercent(0.98)).toBeNull();
    expect(formatResumePercent(Number.NaN)).toBeNull();
  });
});

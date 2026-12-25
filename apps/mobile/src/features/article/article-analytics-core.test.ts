import { describe, expect, it } from 'vitest';

import { scrollDepthPercent, shouldReportReading } from './article-analytics-core';

describe('article-analytics-core', () => {
  it('calcule la profondeur de défilement bornée 0–100', () => {
    expect(scrollDepthPercent(0, 2000, 800)).toBe(0);
    expect(scrollDepthPercent(600, 2000, 800)).toBe(50);
    expect(scrollDepthPercent(1200, 2000, 800)).toBe(100);
    expect(scrollDepthPercent(5000, 2000, 800)).toBe(100);
    expect(scrollDepthPercent(100, 500, 800)).toBe(0);
    expect(scrollDepthPercent(Number.NaN, 2000, 800)).toBe(0);
  });

  it('n’envoie pas de session fantôme sans temps ni défilement', () => {
    expect(shouldReportReading(0, 0)).toBe(false);
    expect(shouldReportReading(1, 0)).toBe(true);
    expect(shouldReportReading(0, 25)).toBe(true);
  });
});

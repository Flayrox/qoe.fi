import { describe, expect, it } from 'vitest';

import { normalizeFontScale, scaleFontSize } from './typography';

describe('typography — échelle de lecture', () => {
  it('retombe sur 1 sans préférence ou valeur invalide', () => {
    expect(normalizeFontScale(null)).toBe(1);
    expect(normalizeFontScale(undefined)).toBe(1);
    expect(normalizeFontScale(0)).toBe(1);
    expect(normalizeFontScale(Number.NaN)).toBe(1);
  });

  it('convertit les paliers serveur en facteurs', () => {
    expect(normalizeFontScale(90)).toBe(0.9);
    expect(normalizeFontScale(100)).toBe(1);
    expect(normalizeFontScale(110)).toBe(1.1);
    expect(normalizeFontScale(125)).toBe(1.25);
  });

  it('borne les valeurs extrêmes', () => {
    expect(normalizeFontScale(10)).toBe(0.8);
    expect(normalizeFontScale(999)).toBe(1.6);
  });

  it('met à l’échelle une taille en arrondissant à 0,1', () => {
    expect(scaleFontSize(16, 1.25)).toBe(20);
    expect(scaleFontSize(17, 1.1)).toBe(18.7);
  });
});

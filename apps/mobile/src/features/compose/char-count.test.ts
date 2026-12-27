import { describe, expect, it } from 'vitest';

import { calculateWeightedCharCount } from './char-count';

describe('calculateWeightedCharCount', () => {
  it('retourne 0 pour une chaîne vide ou blanche', () => {
    expect(calculateWeightedCharCount('')).toBe(0);
    expect(calculateWeightedCharCount('   \n  ')).toBe(0);
  });

  it('compte les caractères Unicode (runes) comme Go', () => {
    expect(calculateWeightedCharCount('Salut 🚀')).toBe(7);
  });

  it('compte une URL externe longue pour 20 caractères', () => {
    const url = 'https://example.com/un/chemin/tres/long/avec/des/parametres?foo=bar&baz=qux';
    expect(calculateWeightedCharCount(`Regarde ${url}`)).toBe(8 + 20);
  });

  it('compte une URL interne (/post/, /article/, /thought/) pour 0 caractère', () => {
    expect(calculateWeightedCharCount('Lire https://qoe.fi/article/mon-super-slug')).toBe(5);
    expect(calculateWeightedCharCount('Voir https://qoe.fi/post/abc123')).toBe(5);
    expect(calculateWeightedCharCount('Fil https://qoe.fi/thought/xyz')).toBe(4);
  });
});

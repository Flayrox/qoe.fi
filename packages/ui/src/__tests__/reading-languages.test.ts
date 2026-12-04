import { describe, expect, it } from 'vitest';
import { hasReadingLanguage, readingLanguageBase } from '../reading-languages';

describe('reading languages — sous-étiquette partagée', () => {
  it('réduit les codes régionaux et normalise la casse', () => {
    expect(readingLanguageBase('fr-CA')).toBe('fr');
    expect(readingLanguageBase('FR_fr')).toBe('fr');
    expect(readingLanguageBase(' EN-us ')).toBe('en');
    expect(readingLanguageBase('')).toBe('');
  });

  it('considère fr-CA et fr comme la même langue', () => {
    expect(hasReadingLanguage(['fr-CA'], 'fr')).toBe(true);
    expect(hasReadingLanguage(['fr'], 'FR-ca')).toBe(true);
    expect(hasReadingLanguage(['fr'], 'en')).toBe(false);
    expect(hasReadingLanguage([], 'fr')).toBe(false);
  });
});

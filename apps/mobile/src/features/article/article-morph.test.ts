import { describe, expect, it } from 'vitest';

import {
  extractReadingExcerpt,
  formatResumePercent,
  resolveSourceCoverRect,
} from './article-morph';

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

  it('extracts and cleans a reading excerpt matching the scroll ratio', () => {
    const html =
      '<p>Premi&egrave;re phrase assez longue pour compter.</p>' +
      '<p>Deuxi&egrave;me phrase qui parle du silence le soir &agrave; table.</p>' +
      '<p>Troisi&egrave;me phrase pour conclure la soir&eacute;e sans &eacute;cran.</p>';

    expect(extractReadingExcerpt(null, 0.5)).toBeNull();
    expect(extractReadingExcerpt('<p>Trop court.</p>', 0)).toBeNull();
    expect(extractReadingExcerpt(html, 0)).toBe('Première phrase assez longue pour compter.');
    expect(extractReadingExcerpt(html, 0.5)).toBe(
      'Deuxième phrase qui parle du silence le soir à table.'
    );
    expect(extractReadingExcerpt(html, 1)).toBe(
      'Troisième phrase pour conclure la soirée sans écran.'
    );
  });

  it('truncates long excerpts cleanly at a word boundary', () => {
    const longSentence =
      'Une phrase volontairement très longue afin de vérifier que la troncature coupe proprement sur un espace sans casser le dernier mot affiché à l’écran.';
    const result = extractReadingExcerpt(longSentence, 0, 80);
    expect(result).not.toBeNull();
    expect(result!.endsWith('…')).toBe(true);
    expect(result!.length).toBeLessThanOrEqual(80);
  });
});

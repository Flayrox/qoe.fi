import { describe, expect, it } from 'vitest';
import {
  countWordsInText,
  estimateReadingTimeFromHtml,
  estimateReadingTimeFromParts,
} from '../reading-time';

describe('reading-time', () => {
  it('retourne 0 minute sur un document vide', () => {
    const res = estimateReadingTimeFromHtml('<p></p>');
    expect(res.minutes).toBe(0);
    expect(res.bodyWords).toBe(0);
    expect(res.annotationCount).toBe(0);
  });

  it('compte les mots sans coller les paragraphes adjacents et ignore la ponctuation isolée', () => {
    expect(countWordsInText('bonjour — monde ! ... 2026')).toBe(3);
    const res = estimateReadingTimeFromHtml('<p>un</p><p>deux</p><p>trois</p>');
    expect(res.bodyWords).toBe(3);
    expect(res.minutes).toBe(1);
  });

  it('calcule à ~220 mots/min avec arrondi intelligent', () => {
    const words220 = Array.from({ length: 220 }, (_, i) => `mot${i}`).join(' ');
    expect(estimateReadingTimeFromHtml(`<p>${words220}</p>`).minutes).toBe(1);

    const words440 = Array.from({ length: 440 }, (_, i) => `mot${i}`).join(' ');
    expect(estimateReadingTimeFromHtml(`<p>${words440}</p>`).minutes).toBe(2);

    const words560 = Array.from({ length: 560 }, (_, i) => `mot${i}`).join(' ');
    expect(estimateReadingTimeFromHtml(`<p>${words560}</p>`).minutes).toBe(3);
  });

  it('ajoute le temps des annotations officielles (mots + ouverture)', () => {
    const body = Array.from({ length: 220 }, (_, i) => `mot${i}`).join(' ');
    const note = Array.from({ length: 200 }, (_, i) => `note${i}`).join(' ');
    const html = `<p>${body} <mark data-annotation-note="${note}">passage</mark></p>`;

    const res = estimateReadingTimeFromHtml(html);
    expect(res.annotationCount).toBe(1);
    expect(res.annotationWords).toBe(200);
    expect(res.annotationSeconds).toBe(64);
    expect(res.minutes).toBe(2);
  });

  it('ajoute un temps dégressif pour les images', () => {
    const res = estimateReadingTimeFromParts({
      bodyWords: 220,
      annotationCount: 0,
      annotationWords: 0,
      imageCount: 4,
    });
    // 10 + 9 + 8 + 7 = 34 s ; 60 + 34 = 94 s -> 2 min
    expect(res.imageSeconds).toBe(34);
    expect(res.minutes).toBe(2);
  });
});

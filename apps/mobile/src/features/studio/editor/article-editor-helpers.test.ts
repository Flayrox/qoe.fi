import { describe, expect, it } from 'vitest';

import {
  countArticleWords,
  dateFromScheduleStrings,
  estimateReadingMinutes,
  looksLikeNetworkError,
  pad2,
  slugifyTitle,
} from './article-editor-helpers';

describe('article-editor-helpers', () => {
  it('compte les mots Markdown sans balises ni images', () => {
    expect(countArticleWords('')).toBe(0);
    expect(
      countArticleWords(
        '# Titre\n\nTexte en **gras** ![alt](https://example.com/a.jpg) [lien](https://example.com)'
      )
    ).toBe(5);
  });

  it('estime le temps de lecture (220 mots/min)', () => {
    expect(estimateReadingMinutes(0)).toBe(0);
    expect(estimateReadingMinutes(50)).toBe(1);
    expect(estimateReadingMinutes(440)).toBe(2);
  });

  it('génère des slugs propres et formate les nombres/dates', () => {
    expect(pad2(4)).toBe('04');
    expect(slugifyTitle('Été 2026 : l’IA & nous !')).toBe('ete-2026-l-ia-nous');
    const d = dateFromScheduleStrings('2026-12-30', '09:30');
    expect(d.getFullYear()).toBe(2026);
    expect(d.getMonth()).toBe(11);
    expect(d.getDate()).toBe(30);
    expect(d.getHours()).toBe(9);
    expect(d.getMinutes()).toBe(30);
  });

  it('détecte les erreurs réseau lisibles', () => {
    expect(looksLikeNetworkError('Network request failed')).toBe(true);
    expect(looksLikeNetworkError('Erreur de connexion')).toBe(true);
    expect(looksLikeNetworkError('Titre requis')).toBe(false);
  });
});

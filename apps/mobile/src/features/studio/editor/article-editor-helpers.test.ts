import { describe, expect, it, vi } from 'vitest';

import {
  articleEventLabel,
  collaborationInviteUrl,
  countArticleWords,
  dateFromScheduleStrings,
  estimateReadingMinutes,
  looksLikeMarkdownPaste,
  looksLikeNetworkError,
  pad2,
  slugifyTitle,
  snapshotReasonLabel,
} from './article-editor-helpers';

vi.mock('@/lib/i18n', () => ({
  t: (_key: string, fallback: string) => fallback,
}));

describe('article-editor-helpers', () => {
  it('compte les mots Markdown et HTML sans balises ni images', () => {
    expect(countArticleWords('')).toBe(0);
    expect(
      countArticleWords(
        '# Titre\n\nTexte en **gras** ![alt](https://example.com/a.jpg) [lien](https://example.com)'
      )
    ).toBe(5);
    expect(countArticleWords('<h2>Titre</h2><p>Un&nbsp;<strong>deux</strong> trois</p>')).toBe(4);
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

  it('détecte un collage Markdown structuré sans bruit lors de la frappe', () => {
    expect(looksLikeMarkdownPaste('Bonjour', 'Bonjour !')).toBe(false);
    expect(looksLikeMarkdownPaste('', 'Texte en **gras** collé')).toBe(true);
    expect(looksLikeMarkdownPaste('', '## Sous-titre')).toBe(true);
    expect(looksLikeMarkdownPaste('', 'Voir [source](https://example.com)')).toBe(true);
    expect(looksLikeMarkdownPaste('', 'Du texte brut un peu plus long sans balises')).toBe(false);
  });

  it('traduit les raisons de version et événements en libellés lisibles', () => {
    expect(snapshotReasonLabel('INITIAL')).toBe('Version initiale');
    expect(snapshotReasonLabel('BEFORE_RESTORE')).toBe('Avant restauration');
    expect(snapshotReasonLabel('UNKNOWN')).toBe('Enregistrement');
    expect(articleEventLabel('PUBLISHED')).toBe('Publié');
    expect(articleEventLabel('SCHEDULED_PUBLISHED')).toBe('Publié automatiquement');
    expect(articleEventLabel('CUSTOM_EVENT')).toBe('CUSTOM_EVENT');
  });

  it('construit un lien de collaboration encodé sans domaine propriétaire figé', () => {
    const url = collaborationInviteUrl('abc+123/xyz');
    expect(url).not.toContain('undefined');
    expect(url).toMatch(/^https:\/\/studio\.[^/]+\/collaborate\/join\?token=abc%2B123%2Fxyz$/);
  });
});

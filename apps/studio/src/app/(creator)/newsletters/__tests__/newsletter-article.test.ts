// =====================================================================
// 🧪 newsletter-article — corps prérempli et normalisation des articles
// =====================================================================

import { describe, expect, it } from 'vitest';
import { buildArticleNewsletterHtml, normalizeNewsletterArticles } from '../newsletter-article';

describe('buildArticleNewsletterHtml', () => {
  it('met le titre, l’extrait et le lien de l’article', () => {
    const html = buildArticleNewsletterHtml({
      title: 'Mon article',
      excerpt: 'Un résumé court.',
      url: 'https://exemple.test/tech/mon-article',
    });
    expect(html).toContain(
      '<h2><a href="https://exemple.test/tech/mon-article">Mon article</a></h2>'
    );
    expect(html).toContain('<p>Un résumé court.</p>');
    expect(html).toContain("Lire l'article");
  });

  it('échappe le titre, l’extrait et l’URL', () => {
    const html = buildArticleNewsletterHtml({
      title: '<script>alert(1)</script>',
      excerpt: 'A & B',
      url: 'https://exemple.test/a?x=1&y="2"',
    });
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('A &amp; B');
    expect(html).toContain('x=1&amp;y=&quot;2&quot;');
  });

  it('omet l’extrait quand il est vide', () => {
    const html = buildArticleNewsletterHtml({
      title: 'Sans extrait',
      url: 'https://exemple.test/p/slug',
    });
    expect(html).not.toContain('<p></p>');
    expect(html).toContain("Lire l'article");
  });
});

describe('normalizeNewsletterArticles', () => {
  it('garde les articles complets et écarte les lignes invalides', () => {
    expect(
      normalizeNewsletterArticles([
        { id: 'a1', title: 'Titre', url: 'https://exemple.test/a', excerpt: 'Extrait' },
        { id: '', title: 'Sans id' },
        { id: 'a2', title: '' },
        null,
      ])
    ).toEqual([{ id: 'a1', title: 'Titre', url: 'https://exemple.test/a', excerpt: 'Extrait' }]);
  });

  it('rend une liste vide pour une réponse absente ou invalide', () => {
    expect(normalizeNewsletterArticles(undefined)).toEqual([]);
    expect(normalizeNewsletterArticles({ items: [] })).toEqual([]);
  });
});

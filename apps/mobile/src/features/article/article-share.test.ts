import { describe, expect, it } from 'vitest';

import { buildArticleShareMessage, buildArticleShareUrl } from './article-share';

describe('article-share', () => {
  it('préfère un canonicalUrl HTTP(S) valide', () => {
    expect(
      buildArticleShareUrl({
        slug: 'mon-article',
        canonicalUrl: 'https://qoe.fi/p/mon-article',
        publisher: { customDomain: 'monmedia.fr' },
      })
    ).toBe('https://qoe.fi/p/mon-article');
  });

  it('refuse un canonicalUrl dangereux et retombe sur le domaine du média', () => {
    expect(
      buildArticleShareUrl({
        slug: 'mon article',
        canonicalUrl: 'javascript:alert(1)',
        publisher: { customDomain: 'MonMedia.fr.' },
      })
    ).toBe('https://monmedia.fr/mon%20article');
  });

  it('utilise le sous-domaine puis le repli lecteur /p/{slug}', () => {
    expect(
      buildArticleShareUrl({
        slug: 'actu',
        publisher: { subdomain: 'quotidien', customDomain: null },
      })
    ).toBe('https://quotidien.qoe.fi/actu');
    expect(
      buildArticleShareUrl({
        slug: 'actu',
        originPublisher: { customDomain: 'origine.fr' },
      })
    ).toBe('https://origine.fr/actu');
    expect(buildArticleShareUrl({ slug: 'actu', publisher: { slug: 'media' } })).toBe(
      'https://qoe.fi/p/actu'
    );
  });

  it('rejette les domaines et sous-domaines invalides', () => {
    expect(
      buildArticleShareUrl({
        slug: 'actu',
        publisher: { customDomain: 'pas un domaine', subdomain: 'sous_domaine' },
      })
    ).toBe('https://qoe.fi/p/actu');
  });

  it('compose un message avec ou sans titre', () => {
    expect(buildArticleShareMessage('Titre', 'https://qoe.fi/p/a')).toBe(
      'Titre\nhttps://qoe.fi/p/a'
    );
    expect(buildArticleShareMessage('   ', 'https://qoe.fi/p/a')).toBe('https://qoe.fi/p/a');
  });
});

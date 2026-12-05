// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { getArticleShortUrl, getArticleUrl, getProfileUrl } from '../routes';

// Le mismatch d'hydratation F897 venait de `getClientHost` : le serveur
// rendait `/…`, le client `http://…`, et React signalait une divergence.
// Ces tests tournent sans DOM et prouvent que la fonction n'observe pas
// `window`, même quand un `window` existe (prérendu, jsdom, test).

const article = { slug: 'mon-article', author: { username: 'alice' } };

afterEach(() => {
  delete (globalThis as { window?: unknown }).window;
});

describe('URLs d’article — indépendantes de window (SSR)', () => {
  it('rend le chemin canonique sans navigateur', () => {
    expect(getArticleUrl(article, { preferTenant: true })).toBe('/alice/a/mon-article');
  });

  it('ignore un window présent, même avec un hôte de tenant', () => {
    const sansWindow = getArticleUrl(article, { preferTenant: true });

    (globalThis as { window?: unknown }).window = {
      location: { host: 'climat.lvh.me:15403' },
    };

    expect(getArticleUrl(article, { preferTenant: true })).toBe(sansWindow);
    expect(getArticleUrl(article, { preferTenant: true })).toBe('/alice/a/mon-article');
  });

  it('`absolute` est identique avec et sans window', () => {
    const sansWindow = getArticleUrl(article, { absolute: true });

    (globalThis as { window?: unknown }).window = {
      location: { host: 'studio.qoe.test:15404' },
    };

    expect(sansWindow.startsWith('http')).toBe(true);
    expect(getArticleUrl(article, { absolute: true })).toBe(sansWindow);
  });

  it('le lien court et le profil suivent le même contrat', () => {
    const shortSansWindow = getArticleShortUrl({ shortCode: '81083' });
    const profilSansWindow = getProfileUrl('alice', { absolute: true });

    (globalThis as { window?: unknown }).window = {
      location: { host: 'formation.qoe.test:15403' },
    };

    expect(getArticleShortUrl({ shortCode: '81083' })).toBe(shortSansWindow);
    expect(getArticleShortUrl({ shortCode: '81083' })).toBe('/l/81083');
    expect(getProfileUrl('alice', { absolute: true })).toBe(profilSansWindow);
  });

  it('un hôte explicite reste la seule façon de viser un autre domaine', () => {
    expect(getArticleUrl(article, { host: 'studio.qoe.test' })).toBe(
      'http://qoe.test/alice/a/mon-article'
    );
    expect(getArticleUrl(article, { host: 'qoe.test' })).toBe('/alice/a/mon-article');
  });
});

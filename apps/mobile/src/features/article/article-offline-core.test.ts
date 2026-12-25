import { describe, expect, it } from 'vitest';

import {
  ARTICLE_CACHE_MAX_AGE_MS,
  articleCacheKey,
  parseCachedArticle,
  parseCacheIndex,
  serializeCachedArticle,
  updateCacheIndex,
  type CachedArticleEntry,
} from './article-offline-core';

const article = {
  id: 'a1',
  title: 'Titre',
  slug: 'titre',
  content: '<p>Bonjour</p>',
} as unknown as CachedArticleEntry['article'];

describe('article-offline-core', () => {
  it('sérialise et relit une entrée fraîche', () => {
    const now = 1_700_000_000_000;
    const raw = serializeCachedArticle(article, now - 1_000);
    const parsed = parseCachedArticle(raw, now);
    expect(parsed?.cachedAt).toBe(now - 1_000);
    expect(parsed?.article.id).toBe('a1');
  });

  it('rejette les entrées expirées, corrompues ou incomplètes', () => {
    const now = 1_700_000_000_000;
    const expired = serializeCachedArticle(article, now - ARTICLE_CACHE_MAX_AGE_MS - 1);
    expect(parseCachedArticle(expired, now)).toBeNull();
    expect(parseCachedArticle('{oops', now)).toBeNull();
    expect(
      parseCachedArticle(JSON.stringify({ article, cachedAt: now + 60_000_000 }), now)
    ).toBeNull();
    expect(
      parseCachedArticle(JSON.stringify({ article: { id: 'a1' }, cachedAt: now }), now)
    ).toBeNull();
    expect(parseCachedArticle(null, now)).toBeNull();
  });

  it('isole les clés par compte et encode les identifiants', () => {
    const key = articleCacheKey('user/1', 'pub 2', 'mon-article');
    expect(key).toContain('user%2F1');
    expect(key).not.toBe(articleCacheKey('user2', 'pub 2', 'mon-article'));
  });

  it('garde les clés récentes en tête et évince les plus anciennes', () => {
    const result = updateCacheIndex(['b', 'a'], 'c', 2);
    expect(result.keys).toEqual(['c', 'b']);
    expect(result.evicted).toEqual(['a']);
    expect(parseCacheIndex('["x", 3, "", "y"]')).toEqual(['x', 'y']);
    expect(parseCacheIndex('nope')).toEqual([]);
  });
});

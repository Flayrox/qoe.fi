// =====================================================================
// 💾 article-offline-core.ts — logique pure du cache hors ligne article
// =====================================================================
// Le cache ne contient QUE la réponse renvoyée par le serveur (donc jamais
// de contenu payant non tronqué) et il est isolé par compte : deux comptes
// sur le même appareil ne partagent pas leurs articles mis en cache.
// =====================================================================

import type { ArticleData } from '@qoe/sdk/mobile';

/** Durée de conservation d'un article hors ligne : 7 jours. */
export const ARTICLE_CACHE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
/** Nombre maximal d'articles conservés par compte. */
export const ARTICLE_CACHE_MAX_ENTRIES = 30;
/** Tolérance d'horloge pour une date de cache légèrement dans le futur. */
const CLOCK_SKEW_MS = 5 * 60 * 1000;

export interface CachedArticleEntry {
  article: ArticleData;
  cachedAt: number;
}

export function articleCacheIndexKey(userScope: string): string {
  return `qoe.article.cache.index.v1:${encodeURIComponent(userScope)}`;
}

export function articleCacheKey(userScope: string, publisherId: string, slug: string): string {
  return `qoe.article.cache.v1:${encodeURIComponent(userScope)}:${encodeURIComponent(publisherId)}:${encodeURIComponent(slug)}`;
}

export function serializeCachedArticle(article: ArticleData, cachedAt: number): string {
  return JSON.stringify({ article, cachedAt } satisfies CachedArticleEntry);
}

/** Relit une entrée de cache ; renvoie null si corrompue, expirée ou vide. */
export function parseCachedArticle(
  raw: string | null,
  now: number = Date.now(),
  maxAgeMs: number = ARTICLE_CACHE_MAX_AGE_MS
): CachedArticleEntry | null {
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;
  const record = parsed as { article?: unknown; cachedAt?: unknown };
  if (typeof record.cachedAt !== 'number' || !Number.isFinite(record.cachedAt)) return null;
  if (record.cachedAt <= 0 || record.cachedAt > now + CLOCK_SKEW_MS) return null;
  if (now - record.cachedAt > maxAgeMs) return null;
  if (!record.article || typeof record.article !== 'object') return null;
  const article = record.article as Partial<ArticleData>;
  if (typeof article.id !== 'string' || !article.id) return null;
  if (typeof article.title !== 'string') return null;
  if (typeof article.slug !== 'string' || !article.slug) return null;
  return { article: record.article as ArticleData, cachedAt: record.cachedAt };
}

export function parseCacheIndex(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === 'string' && item.length > 0);
  } catch {
    return [];
  }
}

/** Place la clé en tête d'index et renvoie les clés à évincer. */
export function updateCacheIndex(
  existing: string[],
  key: string,
  maxEntries: number = ARTICLE_CACHE_MAX_ENTRIES
): { keys: string[]; evicted: string[] } {
  const limit = Math.max(1, Math.floor(maxEntries));
  const withoutDuplicate = existing.filter((item) => item !== key);
  const keys = [key, ...withoutDuplicate];
  return { keys: keys.slice(0, limit), evicted: keys.slice(limit) };
}

// =====================================================================
// 💾 article-offline.ts — cache local (AsyncStorage) des articles lus
// =====================================================================
// Écriture best-effort après un chargement serveur réussi, lecture au
// démarrage de l'écran. Une panne de stockage n'empêche jamais la lecture.
// =====================================================================

import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ArticleData } from '@qoe/sdk/mobile';

import {
  articleCacheIndexKey,
  articleCacheKey,
  parseCachedArticle,
  parseCacheIndex,
  serializeCachedArticle,
  updateCacheIndex,
  type CachedArticleEntry,
} from './article-offline-core';

export async function readCachedArticle(
  userScope: string,
  publisherId: string,
  slug: string,
  now: number = Date.now()
): Promise<CachedArticleEntry | null> {
  const key = articleCacheKey(userScope, publisherId, slug);
  try {
    const raw = await AsyncStorage.getItem(key);
    const entry = parseCachedArticle(raw, now);
    if (raw && !entry) {
      // Entrée expirée ou corrompue : on la retire sans bloquer l'écran.
      await AsyncStorage.removeItem(key).catch(() => {});
    }
    return entry;
  } catch {
    return null;
  }
}

export async function writeCachedArticle(
  userScope: string,
  publisherId: string,
  slug: string,
  article: ArticleData,
  now: number = Date.now()
): Promise<void> {
  const key = articleCacheKey(userScope, publisherId, slug);
  const indexKey = articleCacheIndexKey(userScope);
  try {
    await AsyncStorage.setItem(key, serializeCachedArticle(article, now));
    const rawIndex = await AsyncStorage.getItem(indexKey);
    const { keys, evicted } = updateCacheIndex(parseCacheIndex(rawIndex), key);
    if (evicted.length > 0) {
      await AsyncStorage.multiRemove(evicted);
    }
    await AsyncStorage.setItem(indexKey, JSON.stringify(keys));
  } catch {
    // Stockage indisponible : l'article reste lisible en ligne.
  }
}

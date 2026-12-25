// =====================================================================
// 🕘 recent-searches.ts — Historique local des recherches Explorer
// =====================================================================
// Persistance via `AsyncStorage` (jamais envoyée au serveur).
// Fonctions pures testables en environnement Node (`recent-searches.test.ts`).
// Max 10 entrées, déduplication insensible à la casse, suppression unitaire
// et effacement complet.
// =====================================================================

import AsyncStorage from '@react-native-async-storage/async-storage';

export const RECENT_SEARCHES_STORAGE_KEY = 'qoe.explore.recent_searches';
export const MAX_RECENT_SEARCHES = 10;

/** Nettoie une requête utilisateur : trim + réduction des espaces multiples. */
export function normalizeSearchQuery(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ');
}

function dedupeKey(query: string): string {
  return query.toLocaleLowerCase();
}

/** Filtre et déduplique une charge brute issue du stockage local. */
export function sanitizeRecentSearches(raw: unknown, max: number = MAX_RECENT_SEARCHES): string[] {
  if (!Array.isArray(raw)) return [];
  const cap = Number.isFinite(max) && max > 0 ? Math.trunc(max) : MAX_RECENT_SEARCHES;
  const seen = new Set<string>();
  const result: string[] = [];

  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const normalized = normalizeSearchQuery(item);
    if (!normalized) continue;
    const key = dedupeKey(normalized);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(normalized);
    if (result.length >= cap) break;
  }

  return result;
}

/**
 * Ajoute une requête en tête d'historique :
 * - normalise les espaces, ignore les chaînes vides ;
 * - remonte en tête une requête déjà présente (dédup insensible à la casse) ;
 * - borne la liste à `max` entrées (10 par défaut).
 */
export function addRecentSearch(
  list: readonly string[],
  query: string,
  max: number = MAX_RECENT_SEARCHES
): string[] {
  const normalized = normalizeSearchQuery(query);
  const current = sanitizeRecentSearches(list, max);
  if (!normalized) return current;

  const key = dedupeKey(normalized);
  const cap = Number.isFinite(max) && max > 0 ? Math.trunc(max) : MAX_RECENT_SEARCHES;
  return [normalized, ...current.filter((item) => dedupeKey(item) !== key)].slice(0, cap);
}

/** Retire une entrée de l'historique (insensible à la casse après normalisation). */
export function removeRecentSearch(list: readonly string[], query: string): string[] {
  const normalized = normalizeSearchQuery(query);
  if (!normalized) return [...list];
  const key = dedupeKey(normalized);
  return list.filter((item) => dedupeKey(normalizeSearchQuery(item)) !== key);
}

/** Retourne un historique vide. */
export function clearRecentSearches(): string[] {
  return [];
}

/** Charge l'historique depuis `AsyncStorage` (jamais bloquant si corrompu). */
export async function loadRecentSearches(): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(RECENT_SEARCHES_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return sanitizeRecentSearches(parsed);
  } catch {
    return [];
  }
}

/** Sauvegarde l'historique dans `AsyncStorage`. */
export async function saveRecentSearches(list: readonly string[]): Promise<void> {
  try {
    const clean = sanitizeRecentSearches(list);
    if (clean.length === 0) {
      await AsyncStorage.removeItem(RECENT_SEARCHES_STORAGE_KEY);
      return;
    }
    await AsyncStorage.setItem(RECENT_SEARCHES_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // Stockage indisponible : l'historique reste utilisable en mémoire.
  }
}

/** Ajoute et persiste une requête, puis retourne la nouvelle liste. */
export async function recordRecentSearch(query: string): Promise<string[]> {
  const current = await loadRecentSearches();
  const next = addRecentSearch(current, query);
  await saveRecentSearches(next);
  return next;
}

/** Supprime et persiste le retrait d'une requête, puis retourne la nouvelle liste. */
export async function deleteRecentSearch(query: string): Promise<string[]> {
  const current = await loadRecentSearches();
  const next = removeRecentSearch(current, query);
  await saveRecentSearches(next);
  return next;
}

/** Efface intégralement l'historique persistant. */
export async function wipeRecentSearches(): Promise<void> {
  await saveRecentSearches(clearRecentSearches());
}

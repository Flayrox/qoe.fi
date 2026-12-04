'use server';

import { goFetch } from '@qoe/sdk/actions/utils/go-client';

export interface ReadingLanguagesDTO {
  declared: string[];
  detected: string[];
  effective: string[];
}

/**
 * Langues explicites du lecteur, pour rendre visible le filtre de la recherche.
 * Best-effort : un visiteur anonyme ou une panne Go rend une liste vide, donc
 * aucun bandeau et aucun changement de comportement (fail-open).
 */
export async function getReadingLanguagesAction(): Promise<string[]> {
  try {
    const res = await goFetch<ReadingLanguagesDTO>('/v1/me/reading-languages');
    return Array.isArray(res.declared) ? res.declared : [];
  } catch {
    return [];
  }
}

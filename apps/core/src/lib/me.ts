import { fetchMeWithSync } from '@qoe/sdk/actions/utils/go-client';
import type { MeProfile } from './cached-queries';

/**
 * GET /v1/me avec auto-réparation via le helper centralisé du SDK.
 *
 * Une session Supabase valide mais dont la ligne `User` est absente en base
 * fait renvoyer un 404 par Go. fetchMeWithSync recrée alors la ligne via
 * POST /v1/me/sync puis relit le profil.
 *
 * Deux contrats, selon qui appelle :
 * - sans option (Server Action) : un 401 lève, l'action le remonte ;
 * - `{ authenticated: true }` (rendu de page) : un 401 rend `null`, le
 *   visiteur est traité comme anonyme au lieu de faire tomber la page.
 */
export function fetchMeProfile(): Promise<MeProfile>;
export function fetchMeProfile(options: { authenticated: true }): Promise<MeProfile | null>;
export async function fetchMeProfile(
  options: { authenticated?: boolean } = {}
): Promise<MeProfile | null> {
  return options.authenticated
    ? fetchMeWithSync<MeProfile>({ authenticated: true })
    : fetchMeWithSync<MeProfile>();
}

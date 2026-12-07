// =====================================================================
// 🌐 canonical-origin.ts — origine canonique des apps en développement
// =====================================================================
// `apps/core`, `apps/studio` et `apps/admin` canonicalisent immédiatement
// `localhost` / `127.0.0.1` vers leur sous-domaine `lvh.me` (cf. leur
// middleware). Un harnais qui sert une app sur `localhost:<port>` pendant que
// `NEXT_PUBLIC_APP_URL` pointe ailleurs produit des URLs absolues
// cross-origin (`admin.localhost:15403`), des cookies invisibles et des
// redirections canoniques hors origine.
//
// Cette fonction applique la MÊME règle au harnais : une seule origine
// canonique, cohérente avec l'hôte réellement écouté, quel que soit l'ordre de
// chargement des `.env` du poste.

export const CANONICAL_DEV_HOSTNAME = 'lvh.me';

const LOOPBACK_HOSTNAMES = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

/**
 * Remplace un hôte de boucle locale par l'hôte canonique de dev (`lvh.me`),
 * en conservant protocole et port. Toute autre origine est rendue telle
 * quelle, sans slash final ni chemin.
 */
export function toCanonicalDevOrigin(origin: string): string {
  const trimmed = (origin ?? '').trim();
  if (!trimmed) return '';

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return trimmed.replace(/\/+$/, '');
  }

  if (LOOPBACK_HOSTNAMES.has(url.hostname)) {
    url.hostname = CANONICAL_DEV_HOSTNAME;
  }

  return `${url.protocol}//${url.host}`;
}

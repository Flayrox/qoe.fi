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
 * Domaines racines du poste de dev : ce sont les hôtes que servent les apps
 * (`lvh.me`, alias `qoe.test` derrière Caddy) et leurs sous-domaines. Tout le
 * reste est un hôte distant.
 */
export const LOCAL_DEV_HOST_SUFFIXES = ['localhost', 'lvh.me', 'qoe.test'] as const;

/** Adresses de boucle locale explicites (IPv4, IPv6, joker d'écoute). */
const LOOPBACK_ADDRESSES = new Set(['127.0.0.1', '0.0.0.0', '::1', '[::1]']);

/**
 * L'hôte appartient-il à l'environnement de dev local ?
 *
 * Sert aux gardes de preuve (« aucune requête sortante depuis une page
 * locale ») : une page servie sur `lvh.me` charge TOUS ses assets sur
 * `lvh.me`, et un filtre limité à `localhost` les comptait comme distants dès
 * que l'origine du harnais est devenue canonique (mesuré le 2026-12-08).
 * `evil-lvh.me` et `qoe.fi` ne sont pas locaux.
 */
export function isLocalDevHostname(hostname?: string | null): boolean {
  const host = (hostname ?? '').trim().toLowerCase();
  if (!host) return false;
  if (LOOPBACK_ADDRESSES.has(host)) return true;
  return LOCAL_DEV_HOST_SUFFIXES.some((suffix) => host === suffix || host.endsWith(`.${suffix}`));
}

/** Même règle depuis une URL absolue ; `false` si la valeur n'en est pas une. */
export function isLocalDevUrl(url: string): boolean {
  try {
    return isLocalDevHostname(new URL(url).hostname);
  } catch {
    return false;
  }
}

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

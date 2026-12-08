// =====================================================================
// 🔗 metadata-base.ts — origine absolue des métadonnées d'un tenant
// =====================================================================
// `generateMetadata` du layout tenant figeait `http://localhost:15403` en
// développement : les URL absolues dérivées de `metadataBase` (icônes, cartes
// sociales, canonical) portaient donc l'hôte du poste au lieu de l'origine
// canonique du dev (`lvh.me`), et un `NEXT_PUBLIC_APP_URL` sur un autre domaine
// de dev (`qoe.test`) était ignoré.
//
// Règle unique, testée : domaine racine configuré d'abord, sinon l'hôte de
// `NEXT_PUBLIC_APP_URL` sur le port de l'app tenants, sinon `lvh.me` (DNS
// public à joker, l'origine que les middlewares servent en dev).

import { APP_DEV_PORTS } from '@qoe/config';
import { toCanonicalDevOrigin } from '@qoe/config/canonical-origin';

/** Hôte canonique de repli en développement. */
export const DEFAULT_DEV_HOST = 'lvh.me';

/** Extrait un hôte d'une URL absolue, `null` si la valeur n'en est pas une. */
function hostOf(value: string | undefined): string | null {
  const raw = (value ?? '').trim();
  if (!raw) return null;
  try {
    return new URL(raw).hostname || null;
  } catch {
    return null;
  }
}

export interface TenantMetadataEnv {
  NEXT_PUBLIC_ROOT_DOMAIN?: string;
  NEXT_PUBLIC_APP_URL?: string;
  NODE_ENV?: string;
}

/**
 * Origine absolue servie comme `metadataBase` pour un tenant.
 * Jamais `localhost` : un hôte de boucle locale ne décrit ni l'environnement
 * de dev canonique, ni une cible partageable.
 */
export function resolveTenantMetadataBase(env: TenantMetadataEnv): string {
  const rootDomain = (env.NEXT_PUBLIC_ROOT_DOMAIN ?? '').trim();
  if (rootDomain) return `https://${rootDomain}`;

  if (env.NODE_ENV === 'development') {
    // Même règle que les proxys : `localhost`/`127.0.0.1` deviennent `lvh.me`.
    const host = hostOf(toCanonicalDevOrigin(env.NEXT_PUBLIC_APP_URL ?? '')) ?? DEFAULT_DEV_HOST;
    return `http://${host}:${APP_DEV_PORTS.tenant}`;
  }

  return 'https://qoe.fi';
}

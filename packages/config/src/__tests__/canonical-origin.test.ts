import { describe, expect, it } from 'vitest';

import {
  CANONICAL_DEV_HOSTNAME,
  isLocalDevHostname,
  isLocalDevUrl,
  toCanonicalDevOrigin,
} from '../canonical-origin';
import { getArticleUrl } from '../routes';

describe('toCanonicalDevOrigin', () => {
  it('remplace localhost par l’hôte canonique en gardant le port', () => {
    expect(toCanonicalDevOrigin('http://localhost:3010')).toBe('http://lvh.me:3010');
  });

  it('remplace 127.0.0.1 par l’hôte canonique', () => {
    expect(toCanonicalDevOrigin('http://127.0.0.1:15405')).toBe('http://lvh.me:15405');
  });

  it('laisse une origine déjà canonique intacte (idempotence)', () => {
    const once = toCanonicalDevOrigin('http://localhost:3010');
    expect(toCanonicalDevOrigin(once)).toBe(once);
    expect(toCanonicalDevOrigin('http://lvh.me:3010')).toBe('http://lvh.me:3010');
  });

  it('ne touche ni la production ni les domaines de test Caddy', () => {
    expect(toCanonicalDevOrigin('https://qoe.fi')).toBe('https://qoe.fi');
    expect(toCanonicalDevOrigin('http://qoe.test:15402')).toBe('http://qoe.test:15402');
    expect(toCanonicalDevOrigin('http://admin.lvh.me:15405')).toBe('http://admin.lvh.me:15405');
  });

  it('supprime slash final et chemin résiduel', () => {
    expect(toCanonicalDevOrigin('http://localhost:3010/')).toBe('http://lvh.me:3010');
    expect(toCanonicalDevOrigin('http://localhost:3010/home?x=1')).toBe('http://lvh.me:3010');
  });

  it('rend une entrée vide telle quelle, sans planter', () => {
    expect(toCanonicalDevOrigin('')).toBe('');
    expect(toCanonicalDevOrigin('   ')).toBe('');
  });
});

describe('isLocalDevHostname / isLocalDevUrl', () => {
  it('reconnaît les hôtes servis en dev, sous-domaines compris', () => {
    for (const host of [
      'lvh.me',
      'media.lvh.me',
      'admin.lvh.me',
      'localhost',
      'studio.localhost',
      'qoe.test',
      'media.qoe.test',
    ]) {
      expect(isLocalDevHostname(host), host).toBe(true);
    }
  });

  it('reconnaît les adresses de boucle locale', () => {
    for (const host of ['127.0.0.1', '::1', '0.0.0.0']) {
      expect(isLocalDevHostname(host), host).toBe(true);
    }
  });

  it('refuse un hôte distant, un quasi-domaine et le vide', () => {
    for (const host of ['qoe.fi', 'evil-lvh.me', '116.203.158.47', 'notlvh.me', '', null]) {
      expect(isLocalDevHostname(host), String(host)).toBe(false);
    }
  });

  it('applique la même règle à une URL absolue', () => {
    expect(isLocalDevUrl('http://media.lvh.me:15403/_next/static/chunk.js')).toBe(true);
    expect(isLocalDevUrl('http://localhost:3010/home')).toBe(true);
    expect(isLocalDevUrl('https://116.203.158.47:15411/api/send')).toBe(false);
    expect(isLocalDevUrl('https://qoe.fi/legal')).toBe(false);
    expect(isLocalDevUrl('pas-une-url')).toBe(false);
  });
});

describe('origine des URLs d’article servies par le harnais', () => {
  const article = {
    slug: 'architecture-du-silence-numerique',
    publisher: { slug: 'admin', subdomain: 'admin' },
    author: { username: 'admin' },
  };

  /** Hôtes considérés comme internes par `ExternalLinkInterceptor` (@qoe/ui). */
  const isInternalHost = (hostname: string) =>
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === CANONICAL_DEV_HOSTNAME ||
    hostname.endsWith(`.${CANONICAL_DEV_HOSTNAME}`) ||
    hostname === 'qoe.fi' ||
    hostname.endsWith('.qoe.fi') ||
    hostname === 'qoe.test' ||
    hostname.endsWith('.qoe.test');

  it('reste dans l’écosystème quand l’origine canonique est lvh.me', () => {
    const url = getArticleUrl(article, {
      preferTenant: true,
      absolute: true,
      host: 'lvh.me:3010',
    });
    expect(new URL(url).hostname).toBe('admin.lvh.me');
    // Sans cet invariant, le clic sur une carte déclenche la modale « lien
    // externe » au lieu du drawer de lecture (mesuré avant correctif :
    // `admin.localhost:15403` n'était pas reconnu comme interne).
    expect(isInternalHost(new URL(url).hostname)).toBe(true);
  });

  it('documente l’origine fautive : admin.localhost sortait de l’écosystème', () => {
    const url = getArticleUrl(article, {
      preferTenant: true,
      absolute: true,
      host: 'localhost:3010',
    });
    expect(new URL(url).hostname).toBe('admin.localhost');
    expect(isInternalHost(new URL(url).hostname)).toBe(false);
  });
});

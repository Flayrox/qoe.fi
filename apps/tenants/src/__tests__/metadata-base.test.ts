import { describe, expect, it } from 'vitest';

import { DEFAULT_DEV_HOST, resolveTenantMetadataBase } from '../lib/metadata-base';

describe('resolveTenantMetadataBase', () => {
  it('suit l’origine canonique du dev (lvh.me) sur le port de l’app tenants', () => {
    expect(
      resolveTenantMetadataBase({
        NODE_ENV: 'development',
        NEXT_PUBLIC_APP_URL: 'http://lvh.me:15402',
      })
    ).toBe('http://lvh.me:15403');
  });

  it('suit un autre domaine de dev sans réintroduire localhost', () => {
    expect(
      resolveTenantMetadataBase({
        NODE_ENV: 'development',
        NEXT_PUBLIC_APP_URL: 'http://qoe.test:15402',
      })
    ).toBe('http://qoe.test:15403');
  });

  it('ne produit jamais l’hôte du poste, même avec une valeur absente ou illisible', () => {
    for (const appUrl of [undefined, '', 'pas-une-url', 'http://localhost:15402']) {
      const base = resolveTenantMetadataBase({
        NODE_ENV: 'development',
        NEXT_PUBLIC_APP_URL: appUrl,
      });
      expect(base).not.toContain('localhost');
      expect(base).toMatch(/^http:\/\/[a-z.]+:15403$/);
    }
  });

  it('replie sur l’hôte canonique quand NEXT_PUBLIC_APP_URL manque', () => {
    expect(resolveTenantMetadataBase({ NODE_ENV: 'development' })).toBe(
      `http://${DEFAULT_DEV_HOST}:15403`
    );
  });

  it('respecte le domaine racine configuré et la production', () => {
    expect(
      resolveTenantMetadataBase({
        NEXT_PUBLIC_ROOT_DOMAIN: 'qoe.fi',
        NEXT_PUBLIC_APP_URL: 'http://lvh.me:15402',
        NODE_ENV: 'development',
      })
    ).toBe('https://qoe.fi');
    expect(resolveTenantMetadataBase({ NODE_ENV: 'production' })).toBe('https://qoe.fi');
  });
});

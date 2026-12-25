import { describe, expect, it } from 'vitest';

import { CREATOR_HUB_PILLARS } from '@qoe/config/surfaces';

import {
  getCreatorHubPillars,
  getStudioNavGroups,
  getStudioNavIconKey,
  isStudioNavItemActive,
  resolveMediaPermissions,
  resolveStudioRoleKey,
} from './studio-nav';

describe('navigation Hub Créateur mobile (4 pôles & RBAC)', () => {
  it('expose les 4 pôles canoniques du manifeste M0-A dans l’ordre', () => {
    const groups = getStudioNavGroups('MEDIA');
    expect(groups.map((g) => g.key)).toEqual([...CREATOR_HUB_PILLARS]);
    expect(groups.map((g) => g.key)).toEqual([
      'performance',
      'editorial',
      'audience',
      'publication',
    ]);

    const paths = groups.flatMap((g) => g.items.map((i) => i.path));
    expect(paths).toContain('/studio/articles');
    expect(paths).toContain('/studio/agenda');
    expect(paths).toContain('/studio/comments');
    expect(paths).toContain('/studio/assets');
    expect(paths).toContain('/studio/categories');
    expect(paths).toContain('/studio/audience');
    expect(paths).toContain('/studio/newsletters');
    expect(paths).toContain('/studio/revenue');
    expect(paths).toContain('/studio/settings');
    expect(paths).toContain('/studio/media-admin');
    expect(paths).toContain('/studio/media-create');
  });

  it('filtre par workspaceScope en espace personnel (zéro entrée média-only)', () => {
    const groups = getStudioNavGroups('PERSONAL');
    const items = groups.flatMap((g) => g.items);
    expect(items.some((item) => item.workspaceScope === 'media')).toBe(false);
    expect(items.some((item) => item.path === '/studio/articles')).toBe(true);
    expect(items.some((item) => item.path === '/studio/newsletters')).toBe(true);
    expect(items.some((item) => item.path === '/studio/assets')).toBe(true);
    expect(items.some((item) => item.path === '/studio/media-create')).toBe(true);
  });

  it('applique strictement requiredPermission selon le rôle média', () => {
    const ownerPaths = getCreatorHubPillars({ workspaceType: 'MEDIA', role: 'owner' }).flatMap(
      (g) => g.items.map((i) => i.path)
    );
    expect(ownerPaths).toContain('/studio/media-admin');
    expect(ownerPaths).toContain('/studio/revenue');
    expect(ownerPaths).toContain('/studio/settings');
    expect(ownerPaths).toContain('/studio/developer');

    const editorPaths = getCreatorHubPillars({ workspaceType: 'MEDIA', role: 'editor' }).flatMap(
      (g) => g.items.map((i) => i.path)
    );
    expect(editorPaths).toContain('/studio/newsletters');
    expect(editorPaths).toContain('/studio/categories');
    expect(editorPaths).toContain('/studio/audience');
    expect(editorPaths).not.toContain('/studio/media-admin');
    expect(editorPaths).not.toContain('/studio/revenue');
    expect(editorPaths).not.toContain('/studio/developer');

    const writerPaths = getCreatorHubPillars({ workspaceType: 'MEDIA', role: 'writer' }).flatMap(
      (g) => g.items.map((i) => i.path)
    );
    expect(writerPaths).toContain('/studio/articles');
    expect(writerPaths).toContain('/studio/agenda');
    expect(writerPaths).toContain('/studio/assets');
    expect(writerPaths).not.toContain('/studio/newsletters');
    expect(writerPaths).not.toContain('/studio/categories');
    expect(writerPaths).not.toContain('/studio/revenue');
    expect(writerPaths).not.toContain('/studio/media-admin');

    const viewerPillars = getCreatorHubPillars({ workspaceType: 'MEDIA', role: 'viewer' });
    expect(viewerPillars.some((g) => g.key === 'performance')).toBe(false);
    expect(viewerPillars.some((g) => g.key === 'audience')).toBe(false);
  });

  it('respecte les overrides granulaires (+ / -)', () => {
    const perms = resolveMediaPermissions('writer', ['media:manage_newsletter', '-media:edit_own']);
    expect(perms).toContain('media:manage_newsletter');
    expect(perms).not.toContain('media:edit_own');
  });

  it('distingue Équipe et Clés API sur /studio/media-admin et alias /studio/media ↔ /studio/assets', () => {
    expect(isStudioNavItemActive('/studio/media-admin', '/studio/media-admin', null)).toBe(true);
    expect(isStudioNavItemActive('/studio/media-admin', '/studio/media-admin', 'api-keys')).toBe(
      false
    );
    expect(
      isStudioNavItemActive('/studio/media-admin?tab=api-keys', '/studio/media-admin', 'api-keys')
    ).toBe(true);
    expect(
      isStudioNavItemActive('/studio/media-admin?tab=api-keys', '/studio/media-admin', 'team')
    ).toBe(false);
    expect(isStudioNavItemActive('/studio/assets', '/studio/media', null)).toBe(true);
    expect(isStudioNavItemActive('/studio/assets', '/studio/assets', null)).toBe(true);
  });

  it('n’allume jamais le Hub sur une sous-route', () => {
    expect(isStudioNavItemActive('/studio', '/studio/articles', null)).toBe(false);
    expect(isStudioNavItemActive('/studio', '/studio', null)).toBe(true);
    expect(isStudioNavItemActive('/studio/articles', '/studio/articles/new', null)).toBe(false);
    expect(isStudioNavItemActive('/studio/articles/new', '/studio/articles/new', null)).toBe(true);
  });

  it('retombe sur une icône Lucide connue et normalise les rôles', () => {
    expect(getStudioNavIconKey('Inconnue')).toBe('LayoutDashboard');
    expect(getStudioNavIconKey('PieChart')).toBe('PieChart');
    expect(getStudioNavIconKey('Mail')).toBe('Mail');
    expect(resolveStudioRoleKey('OWNER')).toBe('owner');
    expect(resolveStudioRoleKey('invité')).toBeNull();
  });
});

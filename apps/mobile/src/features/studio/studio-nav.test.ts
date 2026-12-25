import { describe, expect, it } from 'vitest';

import {
  getStudioNavGroups,
  getStudioNavIconKey,
  isStudioNavItemActive,
  resolveStudioRoleKey,
} from './studio-nav';

describe('navigation studio mobile', () => {
  it('groupe les sections dans l’ordre et garde les libellés du manifeste', () => {
    const groups = getStudioNavGroups('MEDIA');
    expect(groups.map((g) => g.key)).toEqual([
      'pilotage',
      'publication',
      'audience',
      'organisation',
      'compte',
    ]);
    const labels = groups.flatMap((g) => g.items.map((i) => i.defaultLabel));
    expect(labels).toContain('Tableau de bord');
    expect(labels).toContain('Articles');
    expect(labels).toContain('Agenda');
    expect(labels).toContain('Médias');
    expect(labels).toContain('Abonnés');
    expect(labels).toContain('Revenus');
    expect(labels).toContain('Modération');
    expect(labels).toContain('Équipe');
    expect(labels).toContain('Clés API');
    expect(labels).toContain('Réglages');
  });

  it('masque les outils média dans un espace personnel', () => {
    const ids = getStudioNavGroups('PERSONAL').flatMap((g) => g.items.map((i) => i.id));
    expect(ids).toContain('mobile.studio.articles');
    expect(ids).toContain('mobile.studio.media-create');
    expect(ids).not.toContain('mobile.studio.team');
    expect(ids).not.toContain('mobile.studio.api-keys');
  });

  it('distingue Équipe et Clés API sur le même chemin', () => {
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
  });

  it('n’allume jamais le tableau de bord sur une sous-route', () => {
    expect(isStudioNavItemActive('/studio', '/studio/articles', null)).toBe(false);
    expect(isStudioNavItemActive('/studio', '/studio', null)).toBe(true);
    expect(isStudioNavItemActive('/studio/articles', '/studio/articles/new', null)).toBe(false);
    expect(isStudioNavItemActive('/studio/articles/new', '/studio/articles/new', null)).toBe(true);
  });

  it('retombe sur une icône connue et normalise les rôles', () => {
    expect(getStudioNavIconKey('Inconnue')).toBe('LayoutDashboard');
    expect(getStudioNavIconKey('KeyRound')).toBe('KeyRound');
    expect(resolveStudioRoleKey('OWNER')).toBe('owner');
    expect(resolveStudioRoleKey('invité')).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';
import {
  CREATOR_HUB_PILLARS,
  getAdminSurfaces,
  getMobileSurfaces,
  getSidebarSurfaces,
  getStudioMobileSurfaces,
} from '../surfaces';
import { routes } from '../routes';

describe('🛡️ surfaces admin', () => {
  it('dérive toutes les entrées de la console, dans un ordre stable', () => {
    const surfaces = getAdminSurfaces();
    expect(surfaces).toHaveLength(35);
    expect(surfaces.every((surface) => surface.scope === 'admin')).toBe(true);
    expect(surfaces.every((surface) => surface.path.startsWith('/admin'))).toBe(true);
    expect(new Set(surfaces.map((surface) => surface.path)).size).toBe(surfaces.length);
  });

  it('déclare une capacité admin pour chaque écran', () => {
    for (const surface of getAdminSurfaces()) {
      expect(surface.capability).toMatch(/^admin\.[a-z.]+$/);
      expect(surface.description?.length ?? 0).toBeGreaterThan(0);
    }
  });

  it('les chemins viennent du registre de routes', () => {
    const byId = new Map(getAdminSurfaces().map((surface) => [surface.id, surface.path]));
    expect(byId.get('admin.home')).toBe(routes.admin.home());
    expect(byId.get('admin.users')).toBe(routes.admin.users.list());
    expect(byId.get('admin.retention')).toBe(routes.admin.retention());
    expect(byId.get('admin.email-health')).toBe(routes.admin.emailHealth());
    expect(byId.get('admin.email-moderation')).toBe(routes.admin.emailModeration());
    expect(byId.get('admin.access-roles')).toBe(routes.admin.access.roles());
  });

  it('les capacités secondaires sont toutes des capacités admin', () => {
    for (const surface of getAdminSurfaces()) {
      for (const capability of surface.alsoUses ?? []) {
        expect(capability).toMatch(/^admin\./);
      }
    }
  });
});

describe('📱 surfaces mobile', () => {
  it('ordonne les 5 onglets natifs depuis le manifeste (Feed, Explorer, Bibliothèque, Activité, Profil)', () => {
    const nativeTabs = getMobileSurfaces('native');
    expect(nativeTabs.map((surface) => surface.id)).toEqual([
      'mobile.feed',
      'mobile.explore',
      'mobile.library',
      'mobile.notifications',
      'mobile.profile',
    ]);
    expect(nativeTabs.map((surface) => surface.defaultLabel)).toEqual([
      'Feed',
      'Explorer',
      'Bibliothèque',
      'Activité',
      'Profil',
    ]);
  });

  it('ordonne les 6 onglets web depuis le même manifeste (Bibliothèque 3e, Messages 5e, Profil 6e)', () => {
    const webTabs = getMobileSurfaces('web');
    expect(webTabs.map((surface) => surface.id)).toEqual([
      'mobile.feed',
      'mobile.explore',
      'mobile.library',
      'mobile.notifications',
      'mobile.messages',
      'mobile.profile',
    ]);
    expect(webTabs.map((surface) => surface.defaultLabel)).toEqual([
      'Feed',
      'Explorer',
      'Bibliothèque',
      'Activité',
      'Messages',
      'Profil',
    ]);
  });

  it('fournit le nom de route expo-router et le href de chaque onglet', () => {
    const byId = new Map(getMobileSurfaces('web').map((surface) => [surface.id, surface]));
    expect(byId.get('mobile.feed')?.routeName).toBe('index');
    expect(byId.get('mobile.feed')?.path).toBe(routes.mobile.feed());
    expect(byId.get('mobile.explore')?.routeName).toBe('explore');
    expect(byId.get('mobile.library')?.routeName).toBe('library');
    expect(byId.get('mobile.library')?.path).toBe(routes.mobile.library());
    expect(byId.get('mobile.notifications')?.routeName).toBe('notifications');
    expect(byId.get('mobile.messages')?.routeName).toBe('messages');
    expect(byId.get('mobile.profile')?.routeName).toBe('profile');
    expect(byId.get('mobile.profile')?.path).toBe(routes.mobile.profile());
  });

  it('épure le tiroir mobile sans doublons avec la Tab Bar ni URLs externes en dur', () => {
    const drawer = getSidebarSurfaces('mobile');
    expect(drawer.map((surface) => surface.id)).toEqual([
      'mobile.sidebar.creator',
      'mobile.sidebar.history',
      'mobile.sidebar.billing',
      'mobile.sidebar.settings',
      'mobile.sidebar.support',
    ]);

    const byId = new Map(drawer.map((surface) => [surface.id, surface]));
    expect(byId.get('mobile.sidebar.creator')?.defaultLabel).toBe('Espace créateur');
    expect(byId.get('mobile.sidebar.creator')?.path).toBe(routes.mobile.creator.home());
    expect(byId.get('mobile.sidebar.creator')?.requiredRole).toBe('creator');

    expect(byId.get('mobile.sidebar.billing')?.defaultLabel).toBe('Abonnements & Portefeuille');
    expect(byId.get('mobile.sidebar.billing')?.path).toBe(routes.mobile.billing());

    expect(byId.get('mobile.sidebar.support')?.defaultLabel).toBe('Aide, support & recours');
    expect(byId.get('mobile.sidebar.support')?.path).toBe(routes.mobile.support());
    expect(byId.get('mobile.sidebar.support')?.external).toBe(false);
  });
});

describe('🎛️ surfaces Hub Créateur mobile', () => {
  const KNOWN_MEDIA_PERMISSIONS = new Set([
    'media:manage_members',
    'media:manage_settings',
    'media:manage_billing',
    'media:manage_categories',
    'media:manage_newsletter',
    'media:publish:any',
    'media:edit:any',
    'media:delete:any',
    'media:review',
    'media:view_analytics',
    'media:create_articles',
    'media:edit_own',
    'api_keys:manage',
    'subscribers:import_request',
  ]);

  it('regroupe toutes les entrées dans les 4 pôles CreatorHubPillar sans doublons', () => {
    const surfaces = getStudioMobileSurfaces();
    const ids = surfaces.map((s) => s.id);

    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).not.toContain('mobile.studio.home');
    expect(ids).not.toContain('mobile.studio.new-article');

    const usedPillars = new Set(surfaces.map((s) => s.studioGroup));
    expect([...usedPillars]).toEqual([...CREATOR_HUB_PILLARS]);

    for (const surface of surfaces) {
      expect(surface.path.startsWith('/studio/')).toBe(true);
      expect(surface.workspaceScope === 'all' || surface.workspaceScope === 'media').toBe(true);
      if (surface.requiredPermission) {
        expect(KNOWN_MEDIA_PERMISSIONS.has(surface.requiredPermission)).toBe(true);
      }
    }
  });

  it('filtre par portée workspace (personnel vs média) et par permissions RBAC', () => {
    const personalIds = getStudioMobileSurfaces({ workspace: 'personal' }).map((s) => s.id);
    expect(personalIds).not.toContain('mobile.studio.team');
    expect(personalIds).toContain('mobile.studio.analytics');
    expect(personalIds).toContain('mobile.studio.developer');
    expect(personalIds).toContain('mobile.studio.settings');

    // En espace personnel, les permissions média ne masquent rien.
    expect(
      getStudioMobileSurfaces({ workspace: 'personal', userPermissions: [] }).map((s) => s.id)
    ).toEqual(personalIds);

    // En espace média, un viewer sans permissions ne voit pas les surfaces protégées.
    const viewerIds = getStudioMobileSurfaces({ workspace: 'media', userPermissions: [] }).map(
      (s) => s.id
    );
    expect(viewerIds).toContain('mobile.studio.articles');
    expect(viewerIds).toContain('mobile.studio.agenda');
    expect(viewerIds).toContain('mobile.studio.assets');
    expect(viewerIds).not.toContain('mobile.studio.analytics');
    expect(viewerIds).not.toContain('mobile.studio.audience');
    expect(viewerIds).not.toContain('mobile.studio.newsletters');
    expect(viewerIds).not.toContain('mobile.studio.revenue');
    expect(viewerIds).not.toContain('mobile.studio.team');
    expect(viewerIds).not.toContain('mobile.studio.settings');
    expect(viewerIds).not.toContain('mobile.studio.developer');

    // Un membre doté de permissions ciblées voit exactement les surfaces correspondantes.
    const scopedIds = getStudioMobileSurfaces({
      workspace: 'media',
      userPermissions: ['media:view_analytics', 'media:manage_members', 'api_keys:manage'],
    }).map((s) => s.id);
    expect(scopedIds).toContain('mobile.studio.analytics');
    expect(scopedIds).toContain('mobile.studio.audience');
    expect(scopedIds).toContain('mobile.studio.team');
    expect(scopedIds).toContain('mobile.studio.developer');
    expect(scopedIds).not.toContain('mobile.studio.newsletters');
    expect(scopedIds).not.toContain('mobile.studio.revenue');
    expect(scopedIds).not.toContain('mobile.studio.settings');
  });
});

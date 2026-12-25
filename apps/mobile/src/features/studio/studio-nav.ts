// =====================================================================
// 🧭 Studio mobile — navigation dédiée (pure, testable sans rendu)
// =====================================================================
// Le studio est une « autre app » : son tiroir a ses propres sections,
// dérivées du manifeste `getStudioMobileSurfaces()` (source unique des
// libellés et chemins). Ce module ne fait que filtrer/regrouper et résoudre
// l'état actif ; le composant `StudioScreenShell` porte le rendu.
// =====================================================================

import {
  getStudioMobileSurfaces,
  type StudioMobileGroup,
  type SurfaceDescriptor,
} from '@qoe/config/surfaces';

export type StudioWorkspaceScope = 'PERSONAL' | 'MEDIA';
export type StudioRoleKey = 'owner' | 'admin' | 'editor' | 'writer' | 'viewer';

export type StudioNavIconKey =
  | 'LayoutDashboard'
  | 'FileText'
  | 'SquarePen'
  | 'CalendarDays'
  | 'Images'
  | 'FolderTree'
  | 'Users'
  | 'Wallet'
  | 'MessageSquare'
  | 'UsersRound'
  | 'KeyRound'
  | 'Building2'
  | 'Settings';

export interface StudioNavGroup {
  key: StudioMobileGroup;
  titleKey: string;
  titleFallback: string;
  items: SurfaceDescriptor[];
}

const GROUP_META: Record<StudioMobileGroup, { titleKey: string; titleFallback: string }> = {
  pilotage: { titleKey: 'studio.nav_group_pilotage', titleFallback: 'Pilotage' },
  publication: { titleKey: 'studio.nav_group_publication', titleFallback: 'Publication' },
  audience: { titleKey: 'studio.nav_group_audience', titleFallback: 'Audience' },
  organisation: { titleKey: 'studio.nav_group_organisation', titleFallback: 'Organisation' },
  compte: { titleKey: 'studio.nav_group_compte', titleFallback: 'Compte' },
};

const GROUP_ORDER: StudioMobileGroup[] = [
  'pilotage',
  'publication',
  'audience',
  'organisation',
  'compte',
];

const ICON_KEYS = new Set<StudioNavIconKey>([
  'LayoutDashboard',
  'FileText',
  'SquarePen',
  'CalendarDays',
  'Images',
  'FolderTree',
  'Users',
  'Wallet',
  'MessageSquare',
  'UsersRound',
  'KeyRound',
  'Building2',
  'Settings',
]);

/**
 * Sections du tiroir studio dans l'ordre d'affichage. Les outils propres à un
 * média (équipe, clés API) ne sont proposés que dans un espace média.
 */
export function getStudioNavGroups(
  workspaceType: StudioWorkspaceScope | null | undefined
): StudioNavGroup[] {
  const surfaces = getStudioMobileSurfaces();
  const isMedia = workspaceType === 'MEDIA';

  return GROUP_ORDER.map((group) => ({
    key: group,
    ...GROUP_META[group],
    items: surfaces.filter((surface) => {
      if (surface.studioGroup !== group) return false;
      if (
        !isMedia &&
        (surface.id === 'mobile.studio.team' || surface.id === 'mobile.studio.api-keys')
      ) {
        return false;
      }
      return true;
    }),
  })).filter((group) => group.items.length > 0);
}

/** Clé d'icône (famille Lucide unique) d'une surface studio. */
export function getStudioNavIconKey(iconName: string): StudioNavIconKey {
  return ICON_KEYS.has(iconName as StudioNavIconKey)
    ? (iconName as StudioNavIconKey)
    : 'LayoutDashboard';
}

/**
 * État actif d'une entrée : chemin exact + onglet `tab` pour les écrans à
 * onglets (`/studio/media-admin` → Équipe par défaut, `?tab=api-keys` →
 * Clés API), pour ne jamais allumer deux entrées à la fois.
 */
export function isStudioNavItemActive(
  itemPath: string,
  pathname: string,
  tab?: string | null
): boolean {
  const [path, query = ''] = itemPath.split('?');
  if (path !== pathname) return false;
  const itemTab = new URLSearchParams(query).get('tab');
  if (path === '/studio/media-admin') {
    return (tab || 'team') === (itemTab || 'team');
  }
  return !itemTab;
}

/** Rôle média brut → rôle d'affichage (badge unifié). */
export function resolveStudioRoleKey(role?: string | null): StudioRoleKey | null {
  if (!role) return null;
  const normalized = role.toLowerCase();
  if (
    normalized === 'owner' ||
    normalized === 'admin' ||
    normalized === 'editor' ||
    normalized === 'writer' ||
    normalized === 'viewer'
  ) {
    return normalized;
  }
  return null;
}

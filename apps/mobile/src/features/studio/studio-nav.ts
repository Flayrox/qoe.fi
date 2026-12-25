// =====================================================================
// 🧭 Hub Créateur mobile — navigation 4 pôles & RBAC (pure, testable)
// =====================================================================
// Source unique : `CREATOR_HUB_PILLARS` et `getStudioMobileSurfaces()`
// de `@qoe/config/surfaces`. Le filtrage s'appuie strictement sur
// `workspaceScope` et `requiredPermission` (zéro test d'ID en dur).
// =====================================================================

import {
  CREATOR_HUB_PILLARS,
  getStudioMobileSurfaces,
  type CreatorHubPillar,
  type SurfaceDescriptor,
} from '@qoe/config/surfaces';

export type StudioWorkspaceScope = 'PERSONAL' | 'MEDIA';
export type StudioRoleKey = 'owner' | 'admin' | 'editor' | 'writer' | 'viewer';

export type StudioNavIconKey =
  | 'LayoutDashboard'
  | 'PieChart'
  | 'FileText'
  | 'SquarePen'
  | 'CalendarDays'
  | 'Images'
  | 'FolderTree'
  | 'BookOpen'
  | 'Languages'
  | 'Users'
  | 'Mail'
  | 'Wallet'
  | 'MessageSquare'
  | 'UsersRound'
  | 'KeyRound'
  | 'Code'
  | 'Building2'
  | 'Settings';

export interface StudioNavGroup {
  key: CreatorHubPillar;
  titleKey: string;
  titleFallback: string;
  shortLabelKey: string;
  shortLabelFallback: string;
  items: SurfaceDescriptor[];
}

export const CREATOR_PILLAR_META: Record<
  CreatorHubPillar,
  {
    titleKey: string;
    titleFallback: string;
    shortLabelKey: string;
    shortLabelFallback: string;
  }
> = {
  performance: {
    titleKey: 'studio.pillar_performance',
    titleFallback: 'Performance',
    shortLabelKey: 'studio.pillar_performance_short',
    shortLabelFallback: 'Performance',
  },
  editorial: {
    titleKey: 'studio.pillar_editorial',
    titleFallback: 'Éditorial',
    shortLabelKey: 'studio.pillar_editorial_short',
    shortLabelFallback: 'Éditorial',
  },
  audience: {
    titleKey: 'studio.pillar_audience',
    titleFallback: 'Audience & Revenus',
    shortLabelKey: 'studio.pillar_audience_short',
    shortLabelFallback: 'Audience',
  },
  publication: {
    titleKey: 'studio.pillar_publication',
    titleFallback: 'Publication & Équipe',
    shortLabelKey: 'studio.pillar_publication_short',
    shortLabelFallback: 'Publication',
  },
};

export const CREATOR_PILLAR_ORDER: readonly CreatorHubPillar[] = CREATOR_HUB_PILLARS;

/**
 * Miroir local des permissions par rôle média (`packages/auth/src/media.ts`,
 * `@qoe/auth` n'étant pas importé par `@qoe/mobile`). L'API Go reste la seule
 * autorité sur toutes les écritures.
 */
const MEDIA_ROLE_BASE_PERMISSIONS: Record<StudioRoleKey, readonly string[]> = {
  owner: [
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
  ],
  admin: [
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
  ],
  editor: [
    'media:manage_categories',
    'media:manage_newsletter',
    'media:publish:any',
    'media:edit:any',
    'media:delete:any',
    'media:review',
    'media:view_analytics',
    'media:create_articles',
    'media:edit_own',
  ],
  writer: ['media:create_articles', 'media:edit_own'],
  viewer: [],
};

const ICON_KEYS = new Set<StudioNavIconKey>([
  'LayoutDashboard',
  'PieChart',
  'FileText',
  'SquarePen',
  'CalendarDays',
  'Images',
  'FolderTree',
  'BookOpen',
  'Languages',
  'Users',
  'Mail',
  'Wallet',
  'MessageSquare',
  'UsersRound',
  'KeyRound',
  'Code',
  'Building2',
  'Settings',
]);

/** Permissions média déduites d'un rôle brut (null/inconnu → aucune). */
export function resolveMediaPermissions(
  role?: string | null,
  overrides?: readonly string[] | null
): string[] {
  const key = resolveStudioRoleKey(role);
  const perms = new Set<string>(key ? MEDIA_ROLE_BASE_PERMISSIONS[key] : []);
  if (overrides) {
    for (const entry of overrides) {
      if (entry.startsWith('-')) perms.delete(entry.slice(1));
      else if (entry) perms.add(entry);
    }
  }
  return [...perms];
}

export interface StudioNavFilterOptions {
  workspaceType: StudioWorkspaceScope | null | undefined;
  /** Rôle média actif (ignoré en espace PERSONNEL). */
  role?: string | null;
  /** Permissions explicites (prioritaires si fournies). */
  userPermissions?: string[];
  /** Inclure aussi les pôles vides (utile pour la barre d'onglets). */
  includeEmpty?: boolean;
}

/**
 * Retourne les 4 pôles du Hub Créateur mobile filtrés par le contrat
 * `@qoe/config` (`workspaceScope` + `requiredPermission`).
 */
export function getCreatorHubPillars(options: StudioNavFilterOptions): StudioNavGroup[] {
  const isMedia = options.workspaceType === 'MEDIA';
  const permissions = isMedia
    ? (options.userPermissions ??
      (options.role ? resolveMediaPermissions(options.role) : undefined))
    : undefined;

  const surfaces = getStudioMobileSurfaces({
    workspace: isMedia ? 'media' : 'personal',
    userPermissions: permissions,
  });

  const groups = CREATOR_PILLAR_ORDER.map((pillar) => ({
    key: pillar,
    ...CREATOR_PILLAR_META[pillar],
    items: surfaces.filter((surface) => surface.studioGroup === pillar),
  }));

  return options.includeEmpty ? groups : groups.filter((group) => group.items.length > 0);
}

/**
 * Alias historique conservé pour les tests et consommateurs de la nav studio :
 * s'appuie désormais sur les 4 pôles unifiés et le RBAC de `@qoe/config`.
 */
export function getStudioNavGroups(
  workspaceType: StudioWorkspaceScope | null | undefined,
  options?: { role?: string | null; userPermissions?: string[] }
): StudioNavGroup[] {
  return getCreatorHubPillars({
    workspaceType,
    role: options?.role,
    userPermissions: options?.userPermissions,
  });
}

/** Clé d'icône (famille Lucide unique) d'une surface créateur. */
export function getStudioNavIconKey(iconName: string): StudioNavIconKey {
  return ICON_KEYS.has(iconName as StudioNavIconKey)
    ? (iconName as StudioNavIconKey)
    : 'LayoutDashboard';
}

/**
 * État actif d'une entrée : chemin exact + onglet `tab` pour les écrans à
 * onglets (`/studio/media-admin` → Équipe par défaut, `?tab=api-keys` →
 * Clés API). Prend aussi en charge l'alias historique `/studio/media` ↔
 * `/studio/assets`.
 */
export function isStudioNavItemActive(
  itemPath: string,
  pathname: string,
  tab?: string | null
): boolean {
  const [rawPath, query = ''] = itemPath.split('?');
  const path = rawPath === '/studio/media' ? '/studio/assets' : rawPath;
  const current = pathname === '/studio/media' ? '/studio/assets' : pathname;
  if (path !== current) return false;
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

// =====================================================================
// 🎛️ Studio mobile — métadonnées d'affichage partagées (sidebar + coquille)
// =====================================================================
// Le workspace courant s'affiche comme une identité publique (avatar, nom,
// handle, badge de rôle) dans la sidebar unifiée et dans le chip d'en-tête.

import type { NativeRole } from '@/components/ui';
import type { StudioWorkspaceItem } from '@/features/studio/studio-context';
import { resolveStudioRoleKey } from '@/features/studio/studio-nav';
import { t } from '@/lib/i18n';

export function workspaceUser(workspace: StudioWorkspaceItem | null, fallback?: string) {
  if (!workspace) {
    return { name: fallback ?? 'Studio', username: null, type: 'PERSONAL' as const };
  }
  return {
    id: workspace.id,
    name: workspace.name || workspace.slug || fallback || 'Studio',
    username: workspace.slug ?? null,
    logoUrl: workspace.logoUrl ?? null,
    type: workspace.type,
  };
}

export function roleForBadge(role?: string | null): NativeRole | null {
  const key = resolveStudioRoleKey(role);
  if (!key) return null;
  // Le badge « admin » est réservé au superadmin ; un admin média est « Propriétaire ».
  return key === 'admin' ? 'owner' : key;
}

export function workspaceRoleLabel(role?: string | null): string {
  switch (resolveStudioRoleKey(role)) {
    case 'owner':
      return t('studio.workspace_role_owner', 'Propriétaire');
    case 'admin':
      return t('studio.workspace_role_admin', 'Administrateur');
    case 'editor':
      return t('studio.workspace_role_editor', 'Éditeur');
    case 'writer':
      return t('studio.workspace_role_writer', 'Auteur');
    case 'viewer':
      return t('studio.workspace_role_viewer', 'Lecteur');
    default:
      return t('studio.workspace_media_short', 'Média');
  }
}

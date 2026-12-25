// =====================================================================
// 👥 Rôles de collaboration — adaptateur i18n unique du studio
// =====================================================================
// Les identifiants et les rôles autorisés viennent de @qoe/config
// (COLLABORATION_ROLES / COLLABORATION_INVITE_ROLES). Ce module est le seul
// endroit du studio qui traduit leurs libellés (macros Lingui).
// =====================================================================

import { t } from '@lingui/core/macro';
import {
  COLLABORATION_INVITE_ROLES,
  COLLABORATION_ROLES,
  getCollaborationRole,
  type CollaborationRoleId,
} from '@qoe/config';

export function collaborationRoleLabel(role: string | null | undefined): string {
  if (!getCollaborationRole(role)) return t`Contributeur`;
  const id = role as CollaborationRoleId;
  switch (id) {
    case 'PRIMARY_AUTHOR':
      return t`Auteur principal`;
    case 'CO_AUTHOR':
      return t`Co-auteur`;
    case 'EDITOR':
      return t`Éditeur`;
    case 'TRANSLATOR':
      return t`Traducteur`;
    case 'PHOTOGRAPHER':
      return t`Photographe`;
    case 'CONTRIBUTOR':
    default:
      return t`Contributeur`;
  }
}

export const collaborationRoleOptions = () =>
  COLLABORATION_ROLES.map((role) => ({ value: role.id, label: collaborationRoleLabel(role.id) }));

export const collaborationInviteRoleOptions = () =>
  COLLABORATION_INVITE_ROLES.map((role) => ({
    id: role.id,
    label: collaborationRoleLabel(role.id),
  }));

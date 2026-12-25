// =====================================================================
// 👥 Rôles partagés — comptes (core/mobile) et collaboration (studio)
// =====================================================================
// Source unique des identifiants et des libellés de repli. Les apps ne
// recopient plus leurs listes de rôles : elles traduisent le libellé partagé
// (`i18n._(label)`) ou passent la clé i18n (`t(i18nKey, label)`).
// =====================================================================

export const ACCOUNT_ROLES = [
  { id: 'user', i18nKey: 'settings.role_user', label: 'Lecteur' },
  { id: 'creator', i18nKey: 'settings.role_creator', label: 'Créateur' },
  { id: 'admin', i18nKey: 'settings.role_admin', label: 'Administrateur' },
  { id: 'superadmin', i18nKey: 'settings.role_superadmin', label: 'Super administrateur' },
] as const;

export type AccountRoleId = (typeof ACCOUNT_ROLES)[number]['id'];

export function getAccountRole(role: string | null | undefined) {
  if (!role) return undefined;
  return ACCOUNT_ROLES.find((item) => item.id === role);
}

export const COLLABORATION_ROLES = [
  { id: 'PRIMARY_AUTHOR', label: 'Auteur principal', linkInvite: false },
  { id: 'CO_AUTHOR', label: 'Co-auteur', linkInvite: true },
  { id: 'EDITOR', label: 'Éditeur', linkInvite: true },
  { id: 'CONTRIBUTOR', label: 'Contributeur', linkInvite: true },
  { id: 'TRANSLATOR', label: 'Traducteur', linkInvite: false },
  { id: 'PHOTOGRAPHER', label: 'Photographe', linkInvite: false },
] as const;

export type CollaborationRoleId = (typeof COLLABORATION_ROLES)[number]['id'];

export function getCollaborationRole(role: string | null | undefined) {
  if (!role) return undefined;
  return COLLABORATION_ROLES.find((item) => item.id === role);
}

/** Libellé d'un rôle de collaboration ; un rôle inconnu vaut Contributeur. */
export function collaborationRoleLabel(role: string | null | undefined): string {
  return getCollaborationRole(role)?.label ?? 'Contributeur';
}

/** Rôles proposés dans les liens d'invitation (ordre du sélecteur). */
export const COLLABORATION_INVITE_ROLES = [
  getCollaborationRole('CONTRIBUTOR')!,
  getCollaborationRole('CO_AUTHOR')!,
  getCollaborationRole('EDITOR')!,
] as const;

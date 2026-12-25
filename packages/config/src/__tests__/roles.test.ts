import { describe, expect, it } from 'vitest';
import {
  ACCOUNT_ROLES,
  COLLABORATION_INVITE_ROLES,
  COLLABORATION_ROLES,
  collaborationRoleLabel,
  getAccountRole,
  getCollaborationRole,
} from '../roles';

describe('rôles de compte partagés', () => {
  it('couvre les quatre rôles avec un identifiant et une clé i18n uniques', () => {
    expect(ACCOUNT_ROLES.map((r) => r.id)).toEqual(['user', 'creator', 'admin', 'superadmin']);
    expect(new Set(ACCOUNT_ROLES.map((r) => r.i18nKey)).size).toBe(ACCOUNT_ROLES.length);
    expect(getAccountRole('admin')).toMatchObject({ label: 'Administrateur' });
    expect(getAccountRole('inconnu')).toBeUndefined();
  });
});

describe('rôles de collaboration partagés', () => {
  it('centralise les six rôles et leurs libellés', () => {
    expect(COLLABORATION_ROLES.map((r) => r.id)).toEqual([
      'PRIMARY_AUTHOR',
      'CO_AUTHOR',
      'EDITOR',
      'CONTRIBUTOR',
      'TRANSLATOR',
      'PHOTOGRAPHER',
    ]);
    expect(collaborationRoleLabel('PRIMARY_AUTHOR')).toBe('Auteur principal');
    expect(collaborationRoleLabel('CO_AUTHOR')).toBe('Co-auteur');
    expect(collaborationRoleLabel('TRANSLATOR')).toBe('Traducteur');
    expect(collaborationRoleLabel('inconnu')).toBe('Contributeur');
  });

  it('limite les rôles des liens d’invitation au sous-ensemble attendu', () => {
    expect(COLLABORATION_INVITE_ROLES.map((r) => r.id)).toEqual([
      'CONTRIBUTOR',
      'CO_AUTHOR',
      'EDITOR',
    ]);
    expect(getCollaborationRole('EDITOR')?.label).toBe('Éditeur');
  });
});

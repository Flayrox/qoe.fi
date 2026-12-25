// =====================================================================
// 🪪 IDENTITÉ — règles pures partagées web + mobile
// =====================================================================
// Une seule source de vérité pour nom affiché, handle public, initiales et
// certification. Le web (`UserIdentity`) et le mobile (`NativeUserHandle`,
// `NativeAvatar`) consomment ces fonctions : le badge vérifié ne peut pas
// diverger entre les deux plateformes.
// =====================================================================

export interface IdentityAccount {
  id?: string | null;
  name?: string | null;
  username?: string | null;
  subdomain?: string | null;
  logoUrl?: string | null;
  /** Champ serveur (User.isCertified / Publisher.isCertified) : seule source de vérité. */
  isCertified?: boolean | null;
  type?: 'PERSONAL' | 'MEDIA' | string | null;
}

export interface PublicHandleUser {
  username?: string | null;
  subdomain?: string | null;
}

export const DEFAULT_DISPLAY_NAME = 'Utilisateur';

/**
 * Handle public d'un acteur : `username` d'abord, puis `subdomain` média.
 * Ne fabrique jamais de handle depuis l'id : `@0193f2a1` n'existe pas.
 */
export function resolvePublicHandle(user?: PublicHandleUser | null): string {
  return (user?.username || user?.subdomain || '').replace(/^@/, '').trim();
}

/** Nom affiché : nom, puis handle, puis repli fourni (jamais un handle inventé). */
export function resolveDisplayName(
  user?: Pick<IdentityAccount, 'name' | 'username'> | null,
  fallbackName?: string | null
): string {
  return (
    user?.name?.trim() || user?.username?.trim() || fallbackName?.trim() || DEFAULT_DISPLAY_NAME
  );
}

/**
 * Certification : uniquement le booléen `isCertified` fourni par le serveur.
 * Aucun rôle, aucun abonnement, aucune heuristique côté client.
 */
export function isVerifiedAccount(user?: Pick<IdentityAccount, 'isCertified'> | null): boolean {
  return Boolean(user?.isCertified);
}

/** Un handle identique au nom affiché (« camille @camille ») est masqué. */
export function shouldShowPublicHandle(displayName: string, handle: string): boolean {
  const cleanHandle = handle.replace(/^@/, '').trim().toLowerCase();
  if (!cleanHandle) return false;
  return cleanHandle !== displayName.replace(/^@/, '').trim().toLowerCase();
}

/**
 * Initiales de repli pour un avatar : deux premières lettres significatives
 * du nom, sinon du handle, sinon « ? ».
 */
export function resolveInitials(name?: string | null, handle?: string | null): string {
  const source = (name || handle || '').replace(/^@/, '').trim();
  if (!source) return '?';
  const words = source.split(/[\s._-]+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toLocaleUpperCase('fr-FR');
  }
  const word = words[0] ?? source;
  return word.slice(0, 2).toLocaleUpperCase('fr-FR');
}

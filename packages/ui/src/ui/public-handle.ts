// =====================================================================
// 🪪 public-handle — la règle de handle public, partagée serveur/client
// =====================================================================
// 📖 `resolvePublicHandle` vivait dans `UserIdentity.tsx`, un module marqué
//    `'use client'`. Les pages serveur qui en ont besoin (métadonnées de
//    `/:username/thought/:id`, redirections canoniques) ne peuvent pas
//    appeler une fonction exportée par un module client : Next lève
//    « Attempted to call resolvePublicHandle() from the server but
//    resolvePublicHandle is on the client » et la page rend l'écran
//    d'erreur au lieu de la pensée.
//
// 🎯 La règle est pure (deux champs, aucune API navigateur) : elle vit donc
//    dans un module neutre, importable des deux côtés. `UserIdentity` la
//    ré-exporte pour ne rien casser côté composants.
// =====================================================================

export interface PublicHandleUser {
  username?: string | null;
  subdomain?: string | null;
}

/**
 * Handle public d'un acteur : `username` d'abord, puis `subdomain` média.
 * Ne fabrique jamais de handle depuis l'id : `@0193f2a1` n'existe pas.
 */
export function resolvePublicHandle(user?: PublicHandleUser | null): string {
  return (user?.username || user?.subdomain || '').replace(/^@/, '').trim();
}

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
// 🎯 La règle est pure et vit désormais dans `@qoe/config/identity`, avec la
//    certification et le nom affiché : le web et le mobile partagent la même
//    source de vérité. Ce module neutre la ré-exporte pour ne rien casser
//    côté composants et pages serveur.
// =====================================================================

export { resolvePublicHandle, type PublicHandleUser } from '@qoe/config/identity';

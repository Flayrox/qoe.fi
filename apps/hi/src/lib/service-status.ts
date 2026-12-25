// =====================================================================
// 🩺 service-status — sonde publique de l'état du service (apps/hi)
// =====================================================================
// L'implémentation vit dans `@qoe/config/service-status` pour être partagée
// avec le lecteur (page /statut). Ce module garde les imports historiques.
// =====================================================================

export {
  checkApiStatus,
  parseApiStatus,
  type ApiStatus,
  type CheckApiStatusOptions,
} from '@qoe/config/service-status';

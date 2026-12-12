// =====================================================================
// 🧱 dev-api — logique pure de fraîcheur du binaire Go de dev
// =====================================================================
// 📖 Pourquoi : l'API Go de dev tourne via launchd depuis
//    `~/.qoefi/bin/qoe-server`, un binaire construit à la main. `pnpm dev`
//    (turbo) ne le reconstruit pas : après un changement Go, le service
//    continue de servir l'ancien code — un correctif CORS commité et testé
//    restait ainsi inopérant dans le navigateur (mesuré le 2026-12-08).
//    La décision « reconstruire ou non » vit ici, testée, et le CLI
//    `scripts/dev-api.mjs` ne fait que l'exécuter.
// =====================================================================

/** Binaire du serveur HTTP (port canonique 15407). */
export const API_BINARY = 'qoe-server';

/** Binaire du worker asynq (aucun port). */
export const WORKER_BINARY = 'qoe-worker';

/** Agents launchd qui exécutent ces binaires. */
export const DEV_API_LABELS = ['com.qoefi.api-server', 'com.qoefi.api-worker'];

/** Sonde de disponibilité de l'API de dev (même port que `QOE_API_URL`). */
export const API_HEALTH_URL = 'http://127.0.0.1:15407/healthz';

/**
 * Faut-il reconstruire ?
 *
 * - binaire absent → oui (sinon launchd sert un fichier qui n'existe pas) ;
 * - binaire plus ancien qu'une source Go → oui (péremption silencieuse) ;
 * - binaire à jour → non.
 *
 * `force` (ou `--if-stale` absent) court-circuite la comparaison.
 */
export function planApiRebuild({
  sourceNewestMs = 0,
  binaryMtimeMs = 0,
  force = false,
  /** `false` : ne jamais construire depuis rien (machine/CI sans binaire launchd). */
  allowMissing = true,
} = {}) {
  if (force) return { action: 'build', reason: 'forced' };
  if (!binaryMtimeMs) {
    return allowMissing
      ? { action: 'build', reason: 'missing-binary' }
      : { action: 'skip', reason: 'no-binary' };
  }
  if (!sourceNewestMs) return { action: 'skip', reason: 'no-sources' };
  if (sourceNewestMs > binaryMtimeMs) return { action: 'build', reason: 'stale' };
  return { action: 'skip', reason: 'fresh' };
}

/** Message lisible pour le développeur (français, style des scripts du dépôt). */
export function describeDevApiPlan({ action, reason } = {}) {
  const labels = {
    forced: 'reconstruction forcée',
    'missing-binary': 'binaire absent',
    stale: 'sources Go plus récentes que le binaire',
    'no-sources': 'aucune source Go trouvée',
    'no-binary': 'aucun binaire launchd installé',
    fresh: 'binaire à jour',
  };
  const label = labels[reason] ?? String(reason);
  return action === 'build' ? `reconstruction (${label})` : `à jour (${label})`;
}

/**
 * Remplit un modèle de plist launchd avec la racine courante du dépôt et
 * le dossier personnel, sans aucun chemin absolu codé en dur.
 */
export function renderLaunchdPlist(template, { root, home }) {
  return String(template).replaceAll('__QOEFI_ROOT__', root).replaceAll('__HOME__', home);
}

/** Indique si le plist installé diffère du plist attendu (ex. dépôt déplacé). */
export function plistNeedsSync(installedContent, expectedContent) {
  return (installedContent ?? '') !== expectedContent;
}

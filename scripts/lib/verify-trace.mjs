// =====================================================================
// 🧾 verify-trace.mjs — primitives d'archivage des runs de vérification
// =====================================================================
// 📖 Un run ne vaut que par sa preuve : sans fichier daté, il faut croire
//    le journal de session (qui n'est pas versionné). Ce module fournit les
//    fonctions pures utilisées par `scripts/verify-trace.mjs` pour laisser
//    un dossier lisible par un tiers : identifiant UTC, découverte du
//    résumé Turborepo, récapitulatif des étapes.
//
// 🎯 Aucune dépendance : node:fs / node:path uniquement.
// =====================================================================

import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Identifiant UTC trié lexicographiquement et portable (pas de `:`).
 * Exemple : `2026-12-06T05-58-12Z`.
 */
export function runStamp(date = new Date()) {
  if (Number.isNaN(date.getTime())) throw new TypeError('runStamp: date invalide');
  return date
    .toISOString()
    .replace(/\.\d{3}Z$/, 'Z')
    .replace(/:/g, '-');
}

/** Nom du dossier : `<horodatage>-<sha court>` (ou `sans-commit`). */
export function runDirectoryName(date, head) {
  const short = String(head ?? '')
    .trim()
    .slice(0, 9);
  return `${runStamp(date)}-${short || 'sans-commit'}`;
}

/**
 * Résumé Turborepo le plus récent produit depuis `sinceMs`.
 *
 * `turbo run … --summarize` écrit `.turbo/runs/<id>.json` ; on ne retient
 * que les fichiers modifiés par CE run (marge de 2 s pour l'horloge du
 * système de fichiers), jamais un résumé antérieur qui ferait croire à une
 * exécution fraîche.
 */
export function findTurboSummary(runsDir, sinceMs) {
  let names;
  try {
    names = readdirSync(runsDir);
  } catch {
    return null;
  }

  let newest = null;
  for (const name of names) {
    if (!name.endsWith('.json')) continue;
    const path = join(runsDir, name);
    let mtimeMs;
    try {
      mtimeMs = statSync(path).mtimeMs;
    } catch {
      continue;
    }
    if (mtimeMs < sinceMs - 2000) continue;
    if (!newest || mtimeMs > newest.mtimeMs) newest = { path, mtimeMs };
  }
  return newest?.path ?? null;
}

/** Récapitulatif terminal d'une étape, avec son journal et son code réel. */
export function formatStepLine(step) {
  const status = step.exitCode === 0 ? 'ok' : `échec ${step.exitCode}`;
  const seconds = (step.durationMs / 1000).toFixed(1);
  return `  ${step.name.padEnd(18)} ${status.padEnd(10)} ${seconds.padStart(6)}s  ${step.logFile}`;
}

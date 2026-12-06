// =====================================================================
// 🧾 verify-trace.mjs — primitives d'archivage des runs de vérification
// =====================================================================
// 📖 Un run ne vaut que par sa preuve : sans fichier daté, il faut croire
//    le journal de session (qui n'est pas versionné). Ce module fournit les
//    fonctions utilisées par `scripts/verify-trace.mjs` (écriture) et
//    `scripts/verify-report.mjs` (lecture) : identifiant UTC, découverte du
//    résumé Turborepo, sélection du run à montrer, rétention, analyse des
//    verdicts.
//
// 🎯 Aucune dépendance : node:fs / node:path uniquement.
// =====================================================================

import { readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';

const RUN_DIR = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}Z-[0-9a-z-]+$/;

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

/** Un nom de dossier d'archive, jamais un fichier arbitraire de `.audit/`. */
export function isRunName(name) {
  return RUN_DIR.test(name);
}

/**
 * Archives présentes, de la plus récente à la plus ancienne. Une archive
 * sans `meta.json` (run interrompu) reste listée : c'est justement une
 * preuve à ne pas effacer par accident.
 */
export function listArchives(dir) {
  let names;
  try {
    names = readdirSync(dir);
  } catch {
    return [];
  }

  return names
    .filter(isRunName)
    .sort()
    .reverse()
    .map((name) => {
      const path = join(dir, name);
      let meta = null;
      try {
        meta = JSON.parse(readFileSync(join(path, 'meta.json'), 'utf8'));
      } catch {
        // Archive incomplète : on la garde listée, sans métadonnées.
      }
      return {
        name,
        path,
        meta,
        exitCode: typeof meta?.exitCode === 'number' ? meta.exitCode : null,
      };
    });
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

/**
 * Rétention : garde les `keep` runs les plus récents **et** les `keepFailed`
 * échecs les plus récents (même hors de la fenêtre), supprime le reste.
 * `runs` est trié du plus récent au plus ancien. Un run sans code de sortie
 * est traité comme un échec : on ne l'efface pas par optimisme.
 */
export function selectRunsToPrune(runs, { keep = 20, keepFailed = 5 } = {}) {
  const keepRecent = Math.max(1, Math.trunc(keep));
  const keepFailures = Math.max(0, Math.trunc(keepFailed));
  const kept = new Set(runs.slice(0, keepRecent).map((run) => run.name));

  let failures = 0;
  for (const run of runs) {
    if (failures >= keepFailures) break;
    if (run.exitCode !== 0) {
      kept.add(run.name);
      failures++;
    }
  }

  return runs.filter((run) => !kept.has(run.name)).map((run) => run.name);
}

/** Applique la rétention ; ne touche jamais un nom protégé (run courant). */
export function pruneArchives(dir, config = {}, { protect = [] } = {}) {
  const protectedNames = new Set(protect);
  const runs = listArchives(dir).filter((run) => !protectedNames.has(run.name));
  const doomed = selectRunsToPrune(runs, config);
  for (const name of doomed) rmSync(join(dir, name), { recursive: true, force: true });
  return doomed;
}

/**
 * Configuration de rétention, avec des valeurs sûres : une variable absente,
 * vide, non entière ou négative retombe sur le défaut. `keep` vaut au moins 1
 * pour que le run courant ne soit jamais supprimé par une valeur à 0.
 */
export function retentionConfig(env = process.env) {
  const read = (name, fallback) => {
    const raw = env[name];
    if (raw === undefined || raw === '') return fallback;
    const value = Number(raw);
    return Number.isInteger(value) && value >= 0 ? value : fallback;
  };
  return {
    keep: Math.max(1, read('QOE_VERIFY_KEEP', 20)),
    keepFailed: read('QOE_VERIFY_KEEP_FAILED', 5),
  };
}

/**
 * Sélection d'une archive : aucune (dernière), nom exact, ou préfixe unique.
 * Un préfixe ambigu renvoie les candidats au lieu de choisir au hasard.
 */
export function findArchive(runs, selector) {
  if (!selector) return runs[0] ? { run: runs[0] } : { error: 'aucune archive' };

  const exact = runs.find((run) => run.name === selector);
  if (exact) return { run: exact };

  const matches = runs.filter((run) => run.name.startsWith(selector));
  if (matches.length === 1) return { run: matches[0] };
  if (matches.length === 0) {
    return { error: `aucune archive ne commence par « ${selector} »` };
  }
  return {
    error: `préfixe « ${selector} » ambigu (${matches.length} archives)`,
    candidates: matches.map((run) => run.name),
  };
}

/** Nombre de tâches Turbo, depuis le résumé JSON ou, à défaut, le journal. */
export function parseTurboTasks(summary, logText = '') {
  const tasks = summary?.tasks;
  if (Array.isArray(tasks) && tasks.length > 0) {
    const byTask = {};
    for (const task of tasks) {
      const name = String(task.taskId ?? task.task ?? '').split('#')[1] || 'inconnue';
      byTask[name] = (byTask[name] ?? 0) + 1;
    }
    return { total: tasks.length, byTask };
  }

  const match = logText.match(/Tasks:\s+(\d+) successful,\s+(\d+) total/);
  if (match) return { total: Number(match[2]), byTask: null };
  return null;
}

/** Verdict du garde secrets : nombre de fichiers suivis, ou fuite détectée. */
export function parseGuardSecrets(logText = '') {
  const clean = logText.match(
    /aucun secret à haute confiance dans ([\d\s\u00a0]+) fichiers suivis/
  );
  if (clean) return { clean: true, files: Number(clean[1].replace(/\s/g, '')) };
  if (/secret potentiel dans un fichier suivi/.test(logText)) {
    return { clean: false, files: null };
  }
  return null;
}

/** Verdict govulncheck, sans dépendre de la langue ni du format exact. */
export function parseGovulncheck(logText = '') {
  if (/No vulnerabilities found\./.test(logText)) {
    return { clean: true, verdict: 'No vulnerabilities found.' };
  }
  const found = logText.match(/Found \d+ vulnerabilit(?:y|ies)/);
  if (found) return { clean: false, verdict: found[0] };
  if (/Vulnerability #\d+/.test(logText)) {
    return { clean: false, verdict: 'vulnérabilité(s) signalée(s)' };
  }
  return null;
}

/** Récapitulatif terminal d'une étape, avec son journal et son code réel. */
export function formatStepLine(step) {
  const status = step.exitCode === 0 ? 'ok' : `échec ${step.exitCode}`;
  const seconds = (step.durationMs / 1000).toFixed(1);
  return `  ${step.name.padEnd(18)} ${status.padEnd(10)} ${seconds.padStart(6)}s  ${step.logFile}`;
}

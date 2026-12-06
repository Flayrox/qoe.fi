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

import {
  appendFileSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join, relative, resolve } from 'node:path';

const RUN_DIR = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}Z-[0-9a-z-]+$/;

/**
 * Gardes rapides exécutés par la CI et par `pnpm verify:ci`. L'ordre est
 * celui de la porte ; le nom de script devient le nom d'étape en retirant
 * le deux-points (`guard:secrets` → `guard-secrets`).
 */
export const FAST_GUARDS = [
  'guard:seed-script',
  'guard:legal-consent',
  'guard:dangerous-html',
  'guard:flags-parity',
  'guard:article-links',
  'guard:profile-links',
  'guard:media-origin',
  'guard:tsconfig',
  'guard:i18n',
  'guard:native-confirm',
  'guard:order-total',
  'guard:sqlc',
  'guard:secrets',
];

/**
 * Racine unique des archives, partagée par l'écriture (`verify-trace`) et la
 * lecture (`verify-report`) : `QOE_VERIFY_DIR` (relatif au dépôt) ou
 * `.audit/verify`. Les deux côtés ne peuvent donc pas diverger.
 */
export function resolveArchiveRoot(root, env = process.env) {
  return env.QOE_VERIFY_DIR ? resolve(root, env.QOE_VERIFY_DIR) : join(root, '.audit', 'verify');
}

/** Chemin lisible : relatif au dépôt, absolu dès qu'il en sort. */
export function displayPath(root, path) {
  const rel = relative(root, path);
  return rel.startsWith('..') ? path : rel;
}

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

/** Nom de la trace consolidée : le même horodatage UTC que le dossier du run. */
export function traceFileName(runId) {
  return `${runId}.log`;
}

/**
 * Ouvre la trace consolidée d'un run : un en-tête unique (run, commande,
 * commit, arbre, début, runtime). Chaque section d'étape est ajoutée à la
 * fin de la commande, quand son code de sortie est connu.
 */
export function openTrace(path, meta) {
  const tree = meta.dirty ? `sale (${meta.dirtyFiles} fichier(s))` : 'propre';
  writeFileSync(
    path,
    [
      '# qoe.fi — trace consolidée de vérification',
      `# run      : ${meta.runId}`,
      `# commande : ${meta.command}`,
      `# commit   : ${meta.headShort} (${meta.branch}) — arbre ${tree}`,
      `# début    : ${meta.startedAt}`,
      `# node     : ${meta.node} (${meta.platform})`,
      `# pnpm     : ${meta.pnpm ?? '?'}`,
      `# go       : ${meta.go ?? 'absent'}`,
      '',
    ].join('\n')
  );
  return path;
}

/**
 * Ajoute la section d'une étape : nom, code de sortie et horodatages UTC en
 * tête, commande exacte, puis sortie brute. Appelée même quand l'étape
 * échoue : sa sortie et son code restent dans la trace.
 */
export function appendTraceSection(path, { step, output }) {
  const body = output === '' ? '' : output.endsWith('\n') ? output : `${output}\n`;
  const label = step.status === 'indisponible' ? 'indisponible' : `exit ${step.exitCode}`;
  const lines = [
    `=== ${step.name} — ${label} — ${step.startedAt} → ${step.finishedAt} (${step.durationMs} ms)`,
    `# commande : ${step.command}`,
    `# cwd      : ${step.cwd}`,
  ];
  if (step.reason) lines.push(`# raison   : ${step.reason}`);
  lines.push('# sortie :', body, '');
  appendFileSync(path, lines.join('\n'));
}

/** Statut lisible d'une étape, y compris quand elle n'a pas pu être lancée. */
export function stepStatus(step) {
  if (step.status === 'indisponible') return 'indisponible';
  return step.exitCode === 0 ? 'ok' : `échec ${step.exitCode}`;
}

/** Clôt la trace avec le statut de chaque contrôle et le verdict global. */
export function closeTrace(path, meta) {
  const controls = (meta.steps ?? []).map((step) => {
    const code = typeof step.exitCode === 'number' ? ` (exit ${step.exitCode})` : '';
    const reason = step.status === 'indisponible' && step.reason ? ` — ${step.reason}` : '';
    return `#   ${step.name.padEnd(22)} ${stepStatus(step)}${code}${reason}`;
  });
  appendFileSync(
    path,
    [
      '# Contrôles',
      ...controls,
      `# global   : exit ${meta.exitCode}`,
      `# fin      : ${meta.finishedAt}`,
      `# durée    : ${meta.durationMs} ms`,
      '',
    ].join('\n')
  );
}

/**
 * Archives présentes, de la plus récente à la plus ancienne. Une archive
 * sans `meta.json` (run interrompu) reste listée : c'est justement une
 * preuve à ne pas effacer par accident. Elle n'a en revanche aucun verdict
 * et ne doit pas être présentée comme un échec (`findFailedRun` l'ignore).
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
 * Archive interrompue : aucun `meta.json`, donc aucun code de sortie.
 * Elle reste une preuve, mais elle n'a pas de verdict exploitable.
 */
export function isInterruptedRun(run) {
  return run.meta === null;
}

/**
 * Dernier échec prouvé : un run terminé avec un code non nul. Une archive
 * interrompue n'a pas de verdict et ne masque donc pas un échec réel.
 */
export function findFailedRun(runs) {
  return runs.find((run) => typeof run.exitCode === 'number' && run.exitCode !== 0) ?? null;
}

/**
 * Rétention : garde les `keep` runs les plus récents **et** les `keepFailed`
 * échecs les plus récents (même hors de la fenêtre), supprime le reste.
 * `runs` est trié du plus récent au plus ancien. Un run sans code de sortie
 * (archive interrompue) compte comme un échec : on ne l'efface pas par
 * optimisme, même si `--failed` ne le montre pas.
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
  const seconds = (step.durationMs / 1000).toFixed(1);
  return `  ${step.name.padEnd(22)} ${stepStatus(step).padEnd(12)} ${seconds.padStart(6)}s  ${step.logFile}`;
}

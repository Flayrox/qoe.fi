#!/usr/bin/env node
// =====================================================================
// 🔎 verify-report — relit une archive de vérification sans l'ouvrir à la main
// =====================================================================
//   pnpm verify:report                     # dernier run archivé
//   pnpm verify:report --failed            # dernier run en échec
//   pnpm verify:report 2026-12-06T05-09    # run précis (nom ou préfixe)
//   pnpm verify:report --list              # inventaire
//   pnpm verify:report --prune             # applique la rétention
//
// Affiche : commit, propreté de l'arbre, horodatage, code de sortie global,
// code et durée de chaque étape, nombre de tâches Turbo et verdicts
// govulncheck / guard:secrets. Une archive absente, un run en échec ou une
// étape manquante sont signalés sans crash.
// =====================================================================

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  displayPath,
  FAST_GUARDS,
  findArchive,
  findFailedRun,
  isInterruptedRun,
  listArchives,
  parseGovulncheck,
  parseGuardSecrets,
  parseTurboTasks,
  pruneArchives,
  resolveArchiveRoot,
  retentionConfig,
  traceFileName,
} from './lib/verify-trace.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const archiveRoot = resolveArchiveRoot(root);

const WEB_STEPS = ['turbo', 'test-scripts', 'ui-audit', 'ui-catalog', 'guard-secrets'];
const GO_STEPS = ['go-vet', 'govulncheck', 'go-test'];
const CI_STEPS = [
  ...WEB_STEPS,
  'govulncheck',
  'arch-audit',
  ...FAST_GUARDS.filter((name) => name !== 'guard:secrets').map((name) => name.replace(':', '-')),
];

function readText(path) {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return null;
  }
}

function readJson(path) {
  const text = readText(path);
  if (text === null) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function duration(ms) {
  if (typeof ms !== 'number' || !Number.isFinite(ms)) return '?';
  if (ms < 1000) return `${ms} ms`;
  return `${(ms / 1000).toFixed(1)} s`;
}

function exitLabel(code) {
  return typeof code === 'number' ? `exit ${code}` : 'exit ?';
}

function count(value) {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

function stepLine(name, step) {
  if (!step) return `  ${name.padEnd(22)} absente`;
  if (step.status === 'indisponible') {
    return `  ${name.padEnd(22)} indisponible  ${step.reason ?? ''}`.trimEnd();
  }
  return `  ${name.padEnd(22)} ${exitLabel(step.exitCode).padEnd(7)} ${duration(step.durationMs).padStart(8)}`;
}

function printSteps(meta) {
  const steps = Array.isArray(meta.steps) ? meta.steps : [];
  const byName = new Map(steps.map((step) => [step.name, step]));
  const expected =
    meta.mode === 'go'
      ? GO_STEPS
      : meta.mode === 'all'
        ? [...WEB_STEPS, ...GO_STEPS]
        : meta.mode === 'ci'
          ? CI_STEPS
          : WEB_STEPS;

  for (const name of expected) console.log(stepLine(name, byName.get(name)));
  for (const step of steps) {
    if (!expected.includes(step.name)) console.log(stepLine(step.name, step));
  }
}

function printTurbo(run, meta) {
  const summary = readJson(join(run.path, 'turbo-summary.json'));
  const parsed = parseTurboTasks(summary, readText(join(run.path, 'turbo.log')) ?? '');

  if (!parsed) {
    const detail = meta.mode === 'go' ? 'non exécuté dans ce run' : 'résumé absent';
    console.log(`Turbo     — (${detail})`);
    return;
  }

  const detail = parsed.byTask
    ? Object.entries(parsed.byTask)
        .map(([task, count]) => `${count} ${task}`)
        .join(', ')
    : 'détail indisponible';
  console.log(`Turbo     ${parsed.total} tâches (${detail})`);
}

function printVerdict(run, meta, { stepName, label, missing, parse, format }) {
  const steps = Array.isArray(meta.steps) ? meta.steps : [];
  const step = steps.find((entry) => entry.name === stepName);

  if (!step) {
    console.log(`${label.padEnd(9)} — ${missing}`);
    return;
  }

  if (step.status === 'indisponible') {
    console.log(`${label.padEnd(9)} — indisponible : ${step.reason ?? 'raison inconnue'}`);
    return;
  }

  const text = readText(join(run.path, step.logFile ?? `${stepName}.log`));
  if (text === null) {
    console.log(`${label.padEnd(9)} — journal absent (${exitLabel(step.exitCode)})`);
    return;
  }

  const verdict = parse(text);
  if (!verdict) {
    console.log(`${label.padEnd(9)} — verdict illisible (${exitLabel(step.exitCode)})`);
    return;
  }

  console.log(`${label.padEnd(9)} ${format(verdict)} (${exitLabel(step.exitCode)})`);
}

function printReport(run) {
  const meta = run.meta;
  if (!meta) {
    console.error(`Archive illisible : ${run.path} (meta.json absent ou invalide).`);
    return 1;
  }

  console.log(`Archive   ${displayPath(root, run.path)}`);
  const tracePath = join(run.path, traceFileName(run.name));
  console.log(`Trace     ${existsSync(tracePath) ? displayPath(root, tracePath) : 'absente'}`);
  const tree = meta.dirty ? `sale (${meta.dirtyFiles ?? '?'} fichier(s))` : 'propre';
  console.log(`Commit    ${meta.headShort ?? '?'} (${meta.branch ?? '?'}) — arbre ${tree}`);
  console.log(`Début     ${meta.startedAt ?? '?'}`);
  console.log(`Fin       ${meta.finishedAt ?? '?'} (${duration(meta.durationMs)})`);
  console.log(`Global    ${exitLabel(meta.exitCode)}`);
  console.log('');
  console.log('Étapes');
  printSteps(meta);
  console.log('');
  printTurbo(run, meta);
  printVerdict(run, meta, {
    stepName: 'govulncheck',
    label: 'Vuln',
    missing: meta.mode === 'web' ? 'non exécuté dans ce run' : 'absente',
    parse: parseGovulncheck,
    format: (verdict) => verdict.verdict,
  });
  printVerdict(run, meta, {
    stepName: 'guard-secrets',
    label: 'Secrets',
    missing: meta.mode === 'go' ? 'non exécuté dans ce run' : 'absente',
    parse: parseGuardSecrets,
    format: (verdict) =>
      verdict.clean
        ? `${verdict.files === null ? '?' : count(verdict.files)} fichiers suivis, 0 secret`
        : 'secret(s) signalé(s)',
  });
  return 0;
}

function printList(runs) {
  console.log(`Archives dans ${displayPath(root, archiveRoot)} (${runs.length}) :`);
  for (const run of runs) {
    const status = isInterruptedRun(run) ? 'interrompu' : exitLabel(run.exitCode);
    console.log(
      `  ${run.name}  ${status.padEnd(10)}  ${run.meta?.headShort ?? '?'}  ${run.meta?.startedAt ?? '?'}`
    );
  }
}

function main(argv) {
  const flags = new Set(argv.filter((arg) => arg.startsWith('--')));
  const selector = argv.find((arg) => !arg.startsWith('--'));

  if (flags.has('--help')) {
    console.log(
      [
        'Usage : pnpm verify:report [run|préfixe] [--failed] [--list] [--prune]',
        '',
        '  (aucun argument)  dernier run archivé',
        '  <run|préfixe>     archive précise (nom complet ou préfixe unique)',
        '  --failed          dernier run en échec (ignore une archive sans meta.json)',
        '  --list            liste les archives',
        '  --prune           applique la rétention (QOE_VERIFY_KEEP, QOE_VERIFY_KEEP_FAILED)',
      ].join('\n')
    );
    return 0;
  }

  const runs = listArchives(archiveRoot);
  if (runs.length === 0) {
    console.error(`Aucune archive dans ${displayPath(root, archiveRoot)}.`);
    return 1;
  }

  if (flags.has('--prune')) {
    const removed = pruneArchives(archiveRoot, retentionConfig());
    console.log(
      `Rétention : ${removed.length} run(s) supprimé(s), ${listArchives(archiveRoot).length} conservé(s).`
    );
    for (const name of removed) console.log(`  - ${name}`);
    return 0;
  }

  if (flags.has('--list')) {
    printList(runs);
    return 0;
  }

  if (flags.has('--failed') && selector) {
    console.error('Choisir un run précis ou --failed, pas les deux.');
    return 1;
  }

  if (flags.has('--failed')) {
    const failed = findFailedRun(runs);
    if (!failed) {
      const interrupted = runs.filter(isInterruptedRun).length;
      const note = interrupted
        ? ` (${interrupted} archive(s) interrompue(s) sans meta.json ignorée(s))`
        : '';
      console.error(`Aucun run en échec dans les archives${note}.`);
      return 1;
    }
    return printReport(failed);
  }

  const selection = findArchive(runs, selector);
  if (selection.error) {
    console.error(selection.error);
    for (const name of selection.candidates ?? []) console.error(`  - ${name}`);
    return 1;
  }
  return printReport(selection.run);
}

process.exitCode = main(process.argv.slice(2));

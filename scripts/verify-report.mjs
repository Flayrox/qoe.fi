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

import { readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  findArchive,
  listArchives,
  parseGovulncheck,
  parseGuardSecrets,
  parseTurboTasks,
  pruneArchives,
  retentionConfig,
} from './lib/verify-trace.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const archiveRoot = process.env.QOE_VERIFY_DIR
  ? resolve(root, process.env.QOE_VERIFY_DIR)
  : join(root, '.audit', 'verify');

const WEB_STEPS = ['turbo', 'test-scripts', 'ui-audit', 'ui-catalog', 'guard-secrets'];
const GO_STEPS = ['go-vet', 'govulncheck', 'go-test'];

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
  if (!step) return `  ${name.padEnd(18)} absente`;
  return `  ${name.padEnd(18)} ${exitLabel(step.exitCode).padEnd(7)} ${duration(step.durationMs).padStart(8)}`;
}

function printSteps(meta) {
  const steps = Array.isArray(meta.steps) ? meta.steps : [];
  const byName = new Map(steps.map((step) => [step.name, step]));
  const expected = meta.mode === 'go' ? GO_STEPS : WEB_STEPS;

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

function printStepVerdict(run, meta, { stepName, label, missing, parser }) {
  const steps = Array.isArray(meta.steps) ? meta.steps : [];
  const step = steps.find((entry) => entry.name === stepName);

  if (!step) {
    console.log(`${label.padEnd(9)} — ${missing}`);
    return;
  }

  const text = readText(join(run.path, step.logFile ?? `${stepName}.log`));
  if (text === null) {
    console.log(`${label.padEnd(9)} — journal absent (${exitLabel(step.exitCode)})`);
    return;
  }

  const parsed = parser(text);
  if (!parsed) {
    console.log(`${label.padEnd(9)} — verdict illisible (${exitLabel(step.exitCode)})`);
    return;
  }

  const verdict = parsed.clean
    ? stepName === 'guard-secrets'
      ? `${parsed.files === null ? '?' : count(parsed.files)} fichiers suivis, 0 secret`
      : parsed.verdict
    : stepName === 'guard-secrets'
      ? 'secret(s) signalé(s)'
      : parsed.verdict;
  console.log(`${label.padEnd(9)} ${verdict} (${exitLabel(step.exitCode)})`);
}

function printReport(run) {
  const meta = run.meta;
  if (!meta) {
    console.error(`Archive illisible : ${run.path} (meta.json absent ou invalide).`);
    return 1;
  }

  console.log(`Archive   ${relative(root, run.path)}`);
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
  printStepVerdict(run, meta, {
    stepName: 'govulncheck',
    label: 'Vuln',
    missing: meta.mode === 'go' ? 'absente' : 'non exécuté dans ce run',
    parser: parseGovulncheck,
  });
  printStepVerdict(run, meta, {
    stepName: 'guard-secrets',
    label: 'Secrets',
    missing: meta.mode === 'web' ? 'absente' : 'non exécuté dans ce run',
    parser: parseGuardSecrets,
  });
  return 0;
}

function printList(runs) {
  console.log(`Archives dans ${relative(root, archiveRoot)} (${runs.length}) :`);
  for (const run of runs) {
    console.log(
      `  ${run.name}  ${exitLabel(run.exitCode)}  ${run.meta?.headShort ?? '?'}  ${run.meta?.startedAt ?? '?'}`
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
        '  --failed          dernier run en échec',
        '  --list            liste les archives',
        '  --prune           applique la rétention (QOE_VERIFY_KEEP, QOE_VERIFY_KEEP_FAILED)',
      ].join('\n')
    );
    return 0;
  }

  const runs = listArchives(archiveRoot);
  if (runs.length === 0) {
    console.error(`Aucune archive dans ${relative(root, archiveRoot)}.`);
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
    const failed = runs.find((run) => run.exitCode !== 0);
    if (!failed) {
      console.error('Aucun run en échec dans les archives.');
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

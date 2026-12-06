#!/usr/bin/env node
// =====================================================================
// 🧾 verify-trace — `pnpm verify` et `pnpm verify:go` laissent une preuve
// =====================================================================
// 📖 Chaque run écrit `.audit/verify/<horodatage UTC>-<sha>/` (ignoré par
//    Git, comme tout `.audit/`) :
//      meta.json           commit, branche, propreté, début/fin, étapes
//      <étape>.log         sortie brute encadrée par des heures ISO
//      turbo-summary.json  copie du résumé écrit par `turbo --summarize`
//
//    Objectif : dater un run sans dépendre du journal de session. Le résumé
//    Turbo porte les heures epoch de chaque tâche ; les journaux portent le
//    code de sortie réel de chaque commande.
//
//   pnpm verify        # lint, typecheck, tests, scripts, audit UI, secrets
//   pnpm verify:go     # go vet, govulncheck, go test
//   pnpm verify:ci     # gardes rapides + arch:audit + Turbo + govulncheck
// =====================================================================

import { execFileSync, spawn } from 'node:child_process';
import { appendFileSync, copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  appendTraceSection,
  closeTrace,
  displayPath,
  findTurboSummary,
  formatStepLine,
  listArchives,
  openTrace,
  pruneArchives,
  resolveArchiveRoot,
  retentionConfig,
  runDirectoryName,
  traceFileName,
} from './lib/verify-trace.mjs';
import { ciPlan } from './lib/verify-ci-coverage.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const requestedMode = process.argv[2];
const mode =
  requestedMode === 'go' || requestedMode === 'all' || requestedMode === 'ci'
    ? requestedMode
    : 'web';
const startedAt = new Date();

function git(args) {
  try {
    return execFileSync('git', args, {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return '';
  }
}

/** Version d'un outil, sans faire échouer le run s'il est absent. */
function toolVersion(command, args) {
  try {
    return (
      execFileSync(command, args, {
        cwd: root,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim() || null
    );
  } catch {
    return null;
  }
}

const head = git(['rev-parse', 'HEAD']);
const headShort = git(['rev-parse', '--short=9', 'HEAD']);
const dirtyFiles = git(['status', '--porcelain']).split('\n').filter(Boolean).length;

const runId = runDirectoryName(startedAt, headShort);
const archiveRoot = resolveArchiveRoot(root);
const outDir = join(archiveRoot, runId);
const tracePath = join(outDir, traceFileName(runId));
mkdirSync(outDir, { recursive: true });

/**
 * pnpm via le runtime courant quand le script est lancé par pnpm
 * (`npm_execpath`) : pas de dépendance au PATH, et le même binaire que
 * celui qui a lancé `pnpm verify`. Repli sur `pnpm` en exécution directe.
 */
function pnpmInvocation() {
  const execPath = process.env.npm_execpath;
  if (execPath && existsSync(execPath)) {
    // pnpm peut être un script JS (node l'exécute) ou un binaire natif
    // (npm_execpath pointe alors sur l'exécutable, pas sur du JavaScript).
    if (/\.(?:c|m)?js$/i.test(execPath)) {
      return { command: process.execPath, prefix: [execPath] };
    }
    return { command: execPath, prefix: [] };
  }
  return {
    command: process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm',
    prefix: [],
  };
}

const pnpm = pnpmInvocation();
const pnpmArgs = (args) => [...pnpm.prefix, ...args];

/** Binaire govulncheck installé localement : `$HOME/go/bin/govulncheck`. */
function localGovulncheckBinary() {
  const home = process.env.HOME || process.env.USERPROFILE || '';
  const binary = home
    ? join(home, 'go', 'bin', process.platform === 'win32' ? 'govulncheck.exe' : 'govulncheck')
    : '';
  return binary && existsSync(binary) ? binary : null;
}

/** govulncheck présent sur le PATH (même s'il n'est pas dans `$HOME/go/bin`). */
function govulncheckOnPath() {
  try {
    execFileSync('govulncheck', ['-version'], {
      cwd: root,
      stdio: ['ignore', 'ignore', 'ignore'],
    });
    return true;
  } catch (error) {
    return error.code !== 'ENOENT';
  }
}

/**
 * Étape govulncheck. En mode `ci`, l'outil absent devient une étape
 * « indisponible » (elle ne fait pas échouer la porte) ; pour `verify:go` et
 * `verify:all`, le repli `go run` épinglé reste le comportement historique.
 */
function govulncheckStep({ optional = false } = {}) {
  const api = join(root, 'apps/api');
  const local = localGovulncheckBinary();
  if (local) return { name: 'govulncheck', command: local, args: ['./...'], cwd: api };
  if (govulncheckOnPath()) {
    return { name: 'govulncheck', command: 'govulncheck', args: ['./...'], cwd: api };
  }
  if (optional) {
    return {
      name: 'govulncheck',
      command: 'govulncheck ./...',
      args: [],
      cwd: api,
      unavailable: 'binaire govulncheck introuvable (installer golang.org/x/vuln/cmd/govulncheck)',
    };
  }
  return {
    name: 'govulncheck',
    command: 'go',
    args: ['run', 'golang.org/x/vuln/cmd/govulncheck@v1.10.0', './...'],
    cwd: api,
  };
}

function goSteps() {
  const api = join(root, 'apps/api');
  return [
    { name: 'go-vet', command: 'go', args: ['vet', './...'], cwd: api },
    govulncheckStep(),
    {
      name: 'go-test',
      command: 'go',
      args: ['test', '-p', '1', '-count=1', './...'],
      cwd: api,
    },
  ];
}

function webSteps() {
  return [
    {
      name: 'turbo',
      command: pnpm.command,
      args: pnpmArgs(['exec', 'turbo', 'run', 'lint', 'typecheck', 'test', '--summarize']),
      turbo: true,
    },
    { name: 'test-scripts', command: pnpm.command, args: pnpmArgs(['test:scripts']) },
    { name: 'ui-audit', command: pnpm.command, args: pnpmArgs(['ui:audit']) },
    { name: 'ui-catalog', command: pnpm.command, args: pnpmArgs(['ui:catalog', '--check']) },
    { name: 'guard-secrets', command: pnpm.command, args: pnpmArgs(['guard:secrets']) },
  ];
}

/**
 * Porte CI : le plan de `scripts/lib/verify-ci-coverage.mjs` est la source
 * unique, auditée par `test:scripts`. `go test` reste dans `verify:go`/`:all`.
 */
function ciSteps() {
  return ciPlan().map((control) => {
    if (control.kind === 'turbo') {
      return {
        name: control.name,
        command: pnpm.command,
        args: pnpmArgs(['exec', 'turbo', 'run', 'lint', 'typecheck', 'test', '--summarize']),
        turbo: true,
      };
    }
    if (control.kind === 'govulncheck') return govulncheckStep({ optional: true });
    return {
      name: control.name,
      command: pnpm.command,
      args: pnpmArgs([control.script, ...(control.args ?? [])]),
    };
  });
}

function stepsFor(runMode) {
  if (runMode === 'go') return goSteps();
  if (runMode === 'all') return [...webSteps(), ...goSteps()];
  if (runMode === 'ci') return ciSteps();
  return webSteps();
}

async function runStep(step, tracePath) {
  const logFile = `${step.name}.log`;
  const logPath = join(outDir, logFile);
  const cwd = step.cwd ?? root;
  const commandLine = [step.command, ...step.args].join(' ');
  const stepStart = new Date();

  if (step.unavailable) {
    const now = new Date();
    const stepMeta = {
      name: step.name,
      command: commandLine,
      cwd: relative(root, cwd) || '.',
      logFile,
      startedAt: now.toISOString(),
      finishedAt: now.toISOString(),
      durationMs: 0,
      exitCode: null,
      status: 'indisponible',
      reason: step.unavailable,
    };
    writeFileSync(
      logPath,
      [`# ${step.name}`, '# statut : indisponible', `# raison : ${step.unavailable}`, ''].join('\n')
    );
    process.stdout.write(`\n⊘ ${step.name} — indisponible : ${step.unavailable}\n`);
    appendTraceSection(tracePath, {
      step: stepMeta,
      output: `indisponible : ${step.unavailable}\n`,
    });
    return stepMeta;
  }

  writeFileSync(
    logPath,
    [
      `# ${step.name}`,
      `# commande : ${commandLine}`,
      `# cwd : ${relative(root, cwd) || '.'}`,
      `# début : ${stepStart.toISOString()}`,
      '',
    ].join('\n')
  );
  process.stdout.write(`\n▶ ${step.name} — ${commandLine}\n`);

  const child = spawn(step.command, step.args, {
    cwd,
    env: process.env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const chunks = [];
  child.stdout.on('data', (chunk) => {
    chunks.push(chunk);
    process.stdout.write(chunk);
    appendFileSync(logPath, chunk);
  });
  child.stderr.on('data', (chunk) => {
    chunks.push(chunk);
    process.stderr.write(chunk);
    appendFileSync(logPath, chunk);
  });

  const exitCode = await new Promise((resolvePromise) => {
    let settled = false;
    const settle = (code) => {
      if (settled) return;
      settled = true;
      resolvePromise(code);
    };
    child.once('error', (error) => {
      process.stderr.write(`\n✖ ${step.name} : ${error.message}\n`);
      settle(127);
    });
    child.once('close', (code) => settle(code ?? 1));
  });

  const stepEnd = new Date();
  const stepMeta = {
    name: step.name,
    command: commandLine,
    cwd: relative(root, cwd) || '.',
    logFile,
    startedAt: stepStart.toISOString(),
    finishedAt: stepEnd.toISOString(),
    durationMs: stepEnd.getTime() - stepStart.getTime(),
    exitCode,
    status: exitCode === 0 ? 'ok' : 'échec',
  };
  appendFileSync(
    logPath,
    `\n# fin : ${stepMeta.finishedAt}\n# code de sortie : ${exitCode}\n# durée : ${stepMeta.durationMs} ms\n`
  );
  appendTraceSection(tracePath, {
    step: stepMeta,
    output: Buffer.concat(chunks).toString('utf8'),
  });
  return stepMeta;
}

const meta = {
  schema: 1,
  mode,
  runId,
  command: {
    web: 'pnpm verify',
    go: 'pnpm verify:go',
    all: 'pnpm verify:all',
    ci: 'pnpm verify:ci',
  }[mode],
  head,
  headShort,
  branch: git(['rev-parse', '--abbrev-ref', 'HEAD']),
  dirty: dirtyFiles > 0,
  dirtyFiles,
  node: process.version,
  platform: `${process.platform}-${process.arch}`,
  pnpm: (process.env.npm_config_user_agent ?? '').split(' ')[0] || null,
  go: toolVersion('go', ['version']),
  startedAt: startedAt.toISOString(),
  finishedAt: null,
  durationMs: 0,
  exitCode: 0,
  turboSummary: null,
  steps: [],
};

let turboStartedMs = 0;
let traceOpened = false;
const continueOnFailure = mode === 'ci';
try {
  openTrace(tracePath, meta);
  traceOpened = true;
  for (const step of stepsFor(mode)) {
    if (step.turbo) turboStartedMs = Date.now();
    const result = await runStep(step, tracePath);
    meta.steps.push(result);
    if (typeof result.exitCode === 'number' && result.exitCode !== 0) {
      if (meta.exitCode === 0) meta.exitCode = result.exitCode;
      if (!continueOnFailure) break;
    }
  }
} catch (error) {
  meta.exitCode = 1;
  process.stderr.write(`\n✖ ${error instanceof Error ? error.message : String(error)}\n`);
} finally {
  if (turboStartedMs > 0) {
    const summary = findTurboSummary(join(root, '.turbo', 'runs'), turboStartedMs);
    if (summary) {
      copyFileSync(summary, join(outDir, 'turbo-summary.json'));
      meta.turboSummary = 'turbo-summary.json';
    } else {
      process.stderr.write('\n⚠️  turbo --summarize n’a produit aucun résumé dans .turbo/runs\n');
    }
  }

  const finishedAt = new Date();
  meta.finishedAt = finishedAt.toISOString();
  meta.durationMs = finishedAt.getTime() - startedAt.getTime();
  writeFileSync(join(outDir, 'meta.json'), `${JSON.stringify(meta, null, 2)}\n`);

  if (traceOpened) {
    try {
      closeTrace(tracePath, meta);
    } catch (error) {
      process.stderr.write(
        `\n⚠️  Trace non clôturée : ${error instanceof Error ? error.message : String(error)}\n`
      );
    }
  }

  try {
    const removed = pruneArchives(archiveRoot, retentionConfig(), { protect: [runId] });
    const remaining = listArchives(archiveRoot).length;
    process.stdout.write(
      `\n🧹 Rétention : ${removed.length} supprimé(s), ${remaining} conservé(s)\n`
    );
  } catch (error) {
    process.stderr.write(
      `\n⚠️  Rétention impossible : ${error instanceof Error ? error.message : String(error)}\n`
    );
  }

  process.stdout.write(`\n🧾 Trace archivée : ${displayPath(root, outDir)}\n`);
  if (traceOpened) {
    process.stdout.write(`   trace consolidée : ${displayPath(root, tracePath)}\n`);
  }
  for (const step of meta.steps) process.stdout.write(`${formatStepLine(step)}\n`);
  process.stdout.write(`   exit ${meta.exitCode} — ${meta.durationMs} ms\n`);
  process.stdout.write('   → pnpm verify:report\n');
  process.exitCode = meta.exitCode;
}

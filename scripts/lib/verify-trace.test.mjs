import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  appendTraceSection,
  closeTrace,
  displayPath,
  FAST_GUARDS,
  findArchive,
  findFailedRun,
  findTurboSummary,
  formatStepLine,
  isInterruptedRun,
  listArchives,
  openTrace,
  parseGovulncheck,
  parseGuardSecrets,
  parseTurboTasks,
  pruneArchives,
  resolveArchiveRoot,
  retentionConfig,
  runDirectoryName,
  runStamp,
  selectRunsToPrune,
  traceFileName,
} from './verify-trace.mjs';

const A = '2026-12-06T05-00-00Z-aaaaaaa';
const B = '2026-12-06T05-01-00Z-bbbbbbb';
const C = '2026-12-06T06-00-00Z-ccccccc';

function tempDir() {
  return mkdtempSync(join(tmpdir(), 'qoe-verify-'));
}

function writeRun(dir, name, meta = { exitCode: 0 }, files = {}) {
  const path = join(dir, name);
  mkdirSync(path, { recursive: true });
  if (meta !== null) writeFileSync(join(path, 'meta.json'), JSON.stringify(meta));
  for (const [file, content] of Object.entries(files)) writeFileSync(join(path, file), content);
  return path;
}

test('runStamp est UTC, trié et sans deux-points', () => {
  const stamp = runStamp(new Date('2026-12-06T05:58:12.345Z'));
  assert.equal(stamp, '2026-12-06T05-58-12Z');
  assert.ok(runStamp(new Date('2026-12-06T06:00:00Z')) > stamp);
});

test('runStamp refuse une date invalide', () => {
  assert.throws(() => runStamp(new Date('pas-une-date')), TypeError);
});

test('runDirectoryName garde un sha court et un repli lisible', () => {
  const date = new Date('2026-12-06T05:58:12.000Z');
  assert.equal(runDirectoryName(date, '0ee941f15a7f'), '2026-12-06T05-58-12Z-0ee941f15');
  assert.equal(runDirectoryName(date, ''), '2026-12-06T05-58-12Z-sans-commit');
});

test('la trace consolidée est horodatée et garde la sortie d’une étape en échec', () => {
  const dir = tempDir();
  try {
    const runId = runDirectoryName(new Date('2026-12-06T06:00:00.000Z'), 'abcdef123');
    const path = join(dir, traceFileName(runId));
    const startedAt = '2026-12-06T06:00:00.000Z';

    openTrace(path, {
      runId,
      command: 'pnpm verify:all',
      headShort: 'abcdef123',
      branch: 'dev',
      dirty: false,
      dirtyFiles: 0,
      startedAt,
      node: 'v22.0.0',
      platform: 'darwin-arm64',
    });
    const turboStep = {
      name: 'turbo',
      command: 'pnpm exec turbo run lint typecheck test --summarize',
      cwd: '.',
      startedAt,
      finishedAt: '2026-12-06T06:00:05.000Z',
      durationMs: 5000,
      exitCode: 0,
    };
    appendTraceSection(path, {
      step: turboStep,
      output: 'Tasks:    75 successful, 75 total\n',
    });
    const vulnStep = {
      name: 'govulncheck',
      command: 'govulncheck ./...',
      cwd: 'apps/api',
      startedAt: '2026-12-06T06:00:06.000Z',
      finishedAt: '2026-12-06T06:00:07.000Z',
      durationMs: 1000,
      exitCode: 1,
    };
    appendTraceSection(path, {
      step: vulnStep,
      output: 'Vulnerability #1: GO-2026-0001\n',
    });
    closeTrace(path, {
      steps: [turboStep, vulnStep],
      exitCode: 1,
      finishedAt: '2026-12-06T06:00:08.000Z',
      durationMs: 8000,
    });

    assert.match(path, /2026-12-06T06-00-00Z-abcdef123\.log$/);
    const text = readFileSync(path, 'utf8');
    assert.match(text, /# run\s+: 2026-12-06T06-00-00Z-abcdef123/);
    assert.match(text, /# commande : pnpm verify:all/);
    assert.match(text, /=== turbo — exit 0 — 2026-12-06T06:00:00\.000Z/);
    assert.match(text, /# commande : pnpm exec turbo run lint typecheck test --summarize/);
    assert.match(text, /Tasks:\s+75 successful, 75 total/);
    assert.match(text, /=== govulncheck — exit 1 —/);
    assert.match(text, /Vulnerability #1: GO-2026-0001/);
    assert.match(text, /# Contrôles/);
    assert.match(text, /#   turbo\s+ok \(exit 0\)/);
    assert.match(text, /#   govulncheck\s+échec 1 \(exit 1\)/);
    assert.match(text, /# global\s+: exit 1/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('une étape indisponible est tracée sans échec global', () => {
  const dir = tempDir();
  try {
    const runId = '2026-12-06T06-01-00Z-abcdef123';
    const path = join(dir, traceFileName(runId));
    const step = {
      name: 'govulncheck',
      command: 'govulncheck ./...',
      cwd: 'apps/api',
      startedAt: '2026-12-06T06:01:00.000Z',
      finishedAt: '2026-12-06T06:01:00.000Z',
      durationMs: 0,
      exitCode: null,
      status: 'indisponible',
      reason: 'binaire govulncheck introuvable',
    };

    openTrace(path, {
      runId,
      command: 'pnpm verify:ci',
      headShort: 'abcdef123',
      branch: 'dev',
      dirty: false,
      dirtyFiles: 0,
      startedAt: '2026-12-06T06:01:00.000Z',
      node: 'v22.0.0',
      platform: 'darwin-arm64',
      pnpm: 'pnpm/11.0.0',
      go: 'go version go1.27.4 darwin/arm64',
    });
    appendTraceSection(path, {
      step,
      output: 'indisponible : binaire govulncheck introuvable\n',
    });
    closeTrace(path, {
      steps: [step],
      exitCode: 0,
      finishedAt: '2026-12-06T06:01:00.010Z',
      durationMs: 10,
    });

    const text = readFileSync(path, 'utf8');
    assert.match(text, /=== govulncheck — indisponible —/);
    assert.match(text, /# raison\s+: binaire govulncheck introuvable/);
    assert.match(text, /#   govulncheck\s+indisponible — binaire govulncheck introuvable/);
    assert.match(text, /# global\s+: exit 0/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('FAST_GUARDS est unique, préfixé et contient guard:secrets', () => {
  assert.equal(new Set(FAST_GUARDS).size, FAST_GUARDS.length);
  assert.ok(FAST_GUARDS.every((name) => name.startsWith('guard:')));
  assert.ok(FAST_GUARDS.includes('guard:secrets'));
});

test('findTurboSummary ne retient que les résumés du run courant', () => {
  const dir = tempDir();
  try {
    const old = join(dir, 'old.json');
    const fresh = join(dir, 'fresh.json');
    writeFileSync(old, '{}');
    writeFileSync(fresh, '{}');
    const now = Date.now();
    utimesSync(old, new Date(now - 60_000), new Date(now - 60_000));
    utimesSync(fresh, new Date(now), new Date(now));

    assert.equal(findTurboSummary(dir, now - 1000), fresh);
    assert.equal(findTurboSummary(join(dir, 'absent'), now), null);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('listArchives trie du plus récent et tolère un meta absent', () => {
  const dir = tempDir();
  try {
    writeRun(dir, A, { exitCode: 0 });
    writeRun(dir, B, { exitCode: 1 });
    writeRun(dir, C, null);
    mkdirSync(join(dir, 'notes'));

    const runs = listArchives(dir);
    assert.deepEqual(
      runs.map((run) => run.name),
      [C, B, A]
    );
    assert.equal(runs[0].exitCode, null);
    assert.equal(runs[1].exitCode, 1);
    assert.equal(runs[2].meta.exitCode, 0);
    assert.equal(listArchives(join(dir, 'absent')).length, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('findFailedRun ignore une archive interrompue et retient le vrai échec', () => {
  const interrupted = { name: C, meta: null, exitCode: null };
  const failed = { name: B, meta: { exitCode: 1 }, exitCode: 1 };
  const clean = { name: A, meta: { exitCode: 0 }, exitCode: 0 };

  assert.equal(isInterruptedRun(interrupted), true);
  assert.equal(isInterruptedRun(failed), false);
  assert.equal(findFailedRun([interrupted, failed, clean]).name, B);
  assert.equal(findFailedRun([interrupted, clean]), null);
  assert.equal(findFailedRun([]), null);
});

test('resolveArchiveRoot lit QOE_VERIFY_DIR, sinon .audit/verify', () => {
  assert.equal(resolveArchiveRoot('/repo', {}), join('/repo', '.audit', 'verify'));
  assert.equal(
    resolveArchiveRoot('/repo', { QOE_VERIFY_DIR: 'tmp/archives' }),
    join('/repo', 'tmp', 'archives')
  );
  assert.equal(resolveArchiveRoot('/repo', { QOE_VERIFY_DIR: '/tmp/archives' }), '/tmp/archives');
});

test('displayPath reste relatif dans le dépôt et absolu au-dehors', () => {
  assert.equal(displayPath('/repo', '/repo/.audit/verify'), '.audit/verify');
  assert.equal(displayPath('/repo', '/tmp/archives'), '/tmp/archives');
});

test('selectRunsToPrune garde les récents et les échecs récents', () => {
  const runs = [
    { name: 'a', exitCode: 0 },
    { name: 'b', exitCode: 0 },
    { name: 'c', exitCode: 0 },
    { name: 'd', exitCode: 0 },
    { name: 'e', exitCode: 1 },
    { name: 'f', exitCode: 1 },
  ];
  assert.deepEqual(selectRunsToPrune(runs, { keep: 2, keepFailed: 1 }), ['c', 'd', 'f']);
  assert.deepEqual(selectRunsToPrune([], { keep: 2, keepFailed: 1 }), []);

  // Une archive au code inconnu (interrompue) reste un échec pour la rétention.
  assert.deepEqual(
    selectRunsToPrune(
      [
        { name: 'g', exitCode: 0 },
        { name: 'h', exitCode: 0 },
        { name: 'i', exitCode: null },
      ],
      { keep: 1, keepFailed: 1 }
    ),
    ['h']
  );
});

test('pruneArchives ne supprime que des dossiers de run et protège le run courant', () => {
  const dir = tempDir();
  try {
    writeRun(dir, A, { exitCode: 0 });
    writeRun(dir, B, { exitCode: 0 });
    writeRun(dir, C, { exitCode: 0 });
    writeFileSync(join(dir, 'notes.txt'), 'à garder');

    const removed = pruneArchives(dir, { keep: 1, keepFailed: 0 }, { protect: [A] });
    assert.deepEqual(removed, [B]);
    assert.deepEqual(
      listArchives(dir).map((run) => run.name),
      [C, A]
    );
    assert.equal(listArchives(join(dir, 'absent')).length, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('retentionConfig applique des défauts sûrs', () => {
  assert.deepEqual(retentionConfig({}), { keep: 20, keepFailed: 5 });
  assert.deepEqual(retentionConfig({ QOE_VERIFY_KEEP: '3', QOE_VERIFY_KEEP_FAILED: '1' }), {
    keep: 3,
    keepFailed: 1,
  });
  assert.deepEqual(retentionConfig({ QOE_VERIFY_KEEP: 'abc', QOE_VERIFY_KEEP_FAILED: '-2' }), {
    keep: 20,
    keepFailed: 5,
  });
  assert.deepEqual(retentionConfig({ QOE_VERIFY_KEEP: '0' }), { keep: 1, keepFailed: 5 });
});

test('findArchive accepte le nom exact et le préfixe unique', () => {
  const runs = [{ name: A }, { name: C }];
  assert.equal(findArchive(runs, A).run.name, A);
  assert.equal(findArchive(runs, '2026-12-06T06').run.name, C);
  assert.equal(findArchive(runs, '').run.name, A);
  assert.match(findArchive(runs, '2026').error, /ambigu/);
  assert.match(findArchive(runs, 'zzz').error, /aucune archive/);
  assert.match(findArchive([], '').error, /aucune archive/);
});

test('parseTurboTasks lit le résumé JSON puis le journal', () => {
  const summary = {
    tasks: [{ taskId: '@qoe/admin#lint' }, { taskId: '@qoe/ui#lint' }, { taskId: '@qoe/ui#test' }],
  };
  assert.deepEqual(parseTurboTasks(summary), { total: 3, byTask: { lint: 2, test: 1 } });
  assert.deepEqual(parseTurboTasks(null, 'Tasks:    75 successful, 75 total'), {
    total: 75,
    byTask: null,
  });
  assert.equal(parseTurboTasks(null, 'aucun résumé'), null);
});

test('parseGuardSecrets lit le verdict et la fuite', () => {
  assert.deepEqual(
    parseGuardSecrets(
      '✅ guard-secrets : aucun secret à haute confiance dans 3 488 fichiers suivis.'
    ),
    { clean: true, files: 3488 }
  );
  assert.deepEqual(parseGuardSecrets('❌ guard-secrets : secret potentiel dans un fichier suivi'), {
    clean: false,
    files: null,
  });
  assert.equal(parseGuardSecrets('sortie inconnue'), null);
});

test('parseGovulncheck lit le verdict et les vulnérabilités', () => {
  assert.deepEqual(parseGovulncheck('No vulnerabilities found.'), {
    clean: true,
    verdict: 'No vulnerabilities found.',
  });
  assert.deepEqual(parseGovulncheck('Found 2 vulnerabilities in packages'), {
    clean: false,
    verdict: 'Found 2 vulnerabilities',
  });
  assert.equal(parseGovulncheck('sortie inconnue'), null);
});

test('formatStepLine nomme le journal et le code de sortie', () => {
  const line = formatStepLine({
    name: 'guard-secrets',
    exitCode: 0,
    durationMs: 1234,
    logFile: 'guard-secrets.log',
  });
  assert.match(line, /guard-secrets\s+ok\s+1\.2s\s+guard-secrets\.log/);

  const unavailable = formatStepLine({
    name: 'govulncheck',
    status: 'indisponible',
    durationMs: 0,
    logFile: 'govulncheck.log',
  });
  assert.match(unavailable, /govulncheck\s+indisponible/);
});

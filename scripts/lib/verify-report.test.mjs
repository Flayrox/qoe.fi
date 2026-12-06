import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const CLI = fileURLToPath(new URL('../verify-report.mjs', import.meta.url));

function tempDir() {
  return mkdtempSync(join(tmpdir(), 'qoe-report-'));
}

function runCli(dir, args = []) {
  return spawnSync(process.execPath, [CLI, ...args], {
    env: { ...process.env, QOE_VERIFY_DIR: dir },
    encoding: 'utf8',
  });
}

function step(name, exitCode = 0, durationMs = 1000) {
  return {
    name,
    command: name,
    cwd: '.',
    logFile: `${name}.log`,
    startedAt: '2026-12-06T05:00:00.000Z',
    finishedAt: '2026-12-06T05:00:01.000Z',
    durationMs,
    exitCode,
  };
}

function meta(overrides = {}) {
  return {
    schema: 1,
    mode: 'web',
    command: 'pnpm verify',
    head: 'a'.repeat(40),
    headShort: 'abcdef123',
    branch: 'dev',
    dirty: false,
    dirtyFiles: 0,
    startedAt: '2026-12-06T05:00:00.000Z',
    finishedAt: '2026-12-06T05:00:13.000Z',
    durationMs: 13000,
    exitCode: 0,
    turboSummary: 'turbo-summary.json',
    steps: [],
    ...overrides,
  };
}

function writeArchive(dir, name, data, files = {}) {
  const path = join(dir, name);
  mkdirSync(path, { recursive: true });
  writeFileSync(join(path, 'meta.json'), JSON.stringify(data));
  for (const [file, content] of Object.entries(files)) writeFileSync(join(path, file), content);
  return path;
}

test('archive absente : message clair, code 1, pas de stack', () => {
  const dir = tempDir();
  try {
    const result = runCli(dir);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Aucune archive dans/);
    assert.equal(result.stdout, '');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('run web : commit, étapes, tâches Turbo et garde secrets', () => {
  const dir = tempDir();
  try {
    writeArchive(
      dir,
      '2026-12-06T05-09-00Z-abcdef123',
      meta({
        steps: [
          step('turbo', 0, 1700),
          step('test-scripts', 0, 600),
          step('ui-audit', 0, 1100),
          step('ui-catalog', 0, 4300),
          step('guard-secrets', 0, 3700),
        ],
      }),
      {
        'turbo-summary.json': JSON.stringify({
          tasks: [{ taskId: '@qoe/ui#lint' }, { taskId: '@qoe/ui#test' }],
        }),
        'turbo.log': 'Tasks:    2 successful, 2 total\n',
        'guard-secrets.log':
          '✅ guard-secrets : aucun secret à haute confiance dans 3 488 fichiers suivis.\n',
      }
    );

    const result = runCli(dir);
    assert.equal(result.status, 0);
    assert.match(result.stdout, /Commit\s+abcdef123 \(dev\) — arbre propre/);
    assert.match(result.stdout, /Global\s+exit 0/);
    assert.match(result.stdout, /turbo\s+exit 0\s+1\.7 s/);
    assert.match(result.stdout, /Turbo\s+2 tâches \(1 lint, 1 test\)/);
    assert.match(result.stdout, /Secrets\s+3 488 fichiers suivis, 0 secret \(exit 0\)/);
    assert.match(result.stdout, /Vuln\s+— non exécuté dans ce run/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('run Go : verdict govulncheck et Turbo non exécuté', () => {
  const dir = tempDir();
  try {
    writeArchive(
      dir,
      '2026-12-06T05-10-00Z-abcdef123',
      meta({
        mode: 'go',
        command: 'pnpm verify:go',
        turboSummary: null,
        steps: [step('go-vet', 0, 1100), step('govulncheck', 0, 2300), step('go-test', 0, 286100)],
      }),
      { 'govulncheck.log': 'No vulnerabilities found.\n' }
    );

    const result = runCli(dir);
    assert.equal(result.status, 0);
    assert.match(result.stdout, /Turbo\s+— \(non exécuté dans ce run\)/);
    assert.match(result.stdout, /Vuln\s+No vulnerabilities found\. \(exit 0\)/);
    assert.match(result.stdout, /Secrets\s+— non exécuté dans ce run/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('run complet : les deux suites sur une seule trace', () => {
  const dir = tempDir();
  try {
    const name = '2026-12-06T05-13-00Z-abcdef123';
    writeArchive(
      dir,
      name,
      meta({
        mode: 'all',
        command: 'pnpm verify:all',
        steps: [step('turbo'), step('guard-secrets'), step('govulncheck')],
      }),
      {
        'guard-secrets.log':
          '✅ guard-secrets : aucun secret à haute confiance dans 3 488 fichiers suivis.\n',
        'govulncheck.log': 'No vulnerabilities found.\n',
        [`${name}.log`]: '# trace consolidée\n',
      }
    );

    const result = runCli(dir);
    assert.equal(result.status, 0);
    assert.match(result.stdout, /Trace\s+.*2026-12-06T05-13-00Z-abcdef123\.log/);
    assert.match(result.stdout, /Vuln\s+No vulnerabilities found\. \(exit 0\)/);
    assert.match(result.stdout, /Secrets\s+3 488 fichiers suivis, 0 secret \(exit 0\)/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('run CI : arch, gardes et govulncheck indisponible', () => {
  const dir = tempDir();
  try {
    const name = '2026-12-06T05-14-00Z-abcdef123';
    writeArchive(
      dir,
      name,
      meta({
        mode: 'ci',
        command: 'pnpm verify:ci',
        turboSummary: null,
        steps: [
          step('turbo'),
          step('typecheck-root'),
          {
            ...step('govulncheck'),
            exitCode: null,
            status: 'indisponible',
            reason: 'binaire govulncheck introuvable',
          },
          step('arch-audit'),
          step('guard-secrets'),
        ],
      }),
      {
        'guard-secrets.log':
          '✅ guard-secrets : aucun secret à haute confiance dans 10 fichiers suivis.\n',
      }
    );

    const result = runCli(dir);
    assert.equal(result.status, 0);
    assert.match(result.stdout, /govulncheck\s+indisponible/);
    assert.match(result.stdout, /typecheck-root\s+exit 0/);
    assert.match(result.stdout, /Vuln\s+— indisponible : binaire govulncheck introuvable/);
    assert.match(result.stdout, /arch-audit\s+exit 0/);
    assert.match(result.stdout, /Secrets\s+10 fichiers suivis, 0 secret \(exit 0\)/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('run en échec : --failed, étape absente signalée, code 0 pour le rapport', () => {
  const dir = tempDir();
  try {
    writeArchive(
      dir,
      '2026-12-06T05-11-00Z-abcdef123',
      meta({ exitCode: 1, turboSummary: null, steps: [step('turbo', 1, 800)] })
    );

    const result = runCli(dir, ['--failed']);
    assert.equal(result.status, 0);
    assert.match(result.stdout, /Global\s+exit 1/);
    assert.match(result.stdout, /test-scripts\s+absente/);
    assert.match(result.stdout, /Turbo\s+— \(résumé absent\)/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('--failed ignore une archive interrompue sans meta.json', () => {
  const dir = tempDir();
  try {
    writeArchive(
      dir,
      '2026-12-06T05-11-00Z-abcdef123',
      meta({ exitCode: 1, turboSummary: null, steps: [step('turbo', 1, 800)] })
    );
    // Archive interrompue, plus récente : elle ne doit pas masquer l'échec réel.
    const interrupted = join(dir, '2026-12-06T05-12-00Z-abcdef123');
    mkdirSync(interrupted, { recursive: true });
    writeFileSync(join(interrupted, 'turbo.log'), '# run interrompu\n');

    const result = runCli(dir, ['--failed']);
    assert.equal(result.status, 0);
    assert.match(result.stdout, /2026-12-06T05-11-00Z-abcdef123/);
    assert.match(result.stdout, /Global\s+exit 1/);
    assert.doesNotMatch(result.stdout + result.stderr, /illisible/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('--failed sans échec prouvé : nomme les archives interrompues ignorées', () => {
  const dir = tempDir();
  try {
    mkdirSync(join(dir, '2026-12-06T05-12-00Z-abcdef123'), { recursive: true });

    const result = runCli(dir, ['--failed']);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /Aucun run en échec dans les archives/);
    assert.match(result.stderr, /1 archive\(s\) interrompue\(s\) sans meta\.json ignorée\(s\)/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('run précis : préfixe unique', () => {
  const dir = tempDir();
  try {
    writeArchive(dir, '2026-12-06T05-09-00Z-abcdef123', meta({ steps: [step('turbo')] }));
    writeArchive(dir, '2026-12-06T06-09-00Z-abcdef123', meta({ steps: [step('turbo')] }));

    const result = runCli(dir, ['2026-12-06T05']);
    assert.equal(result.status, 0);
    assert.match(result.stdout, /2026-12-06T05-09-00Z-abcdef123/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('préfixe ambigu : candidats listés, code 1', () => {
  const dir = tempDir();
  try {
    writeArchive(dir, '2026-12-06T05-09-00Z-abcdef123', meta({ steps: [step('turbo')] }));
    writeArchive(dir, '2026-12-06T05-10-00Z-abcdef123', meta({ steps: [step('turbo')] }));

    const result = runCli(dir, ['2026-12-06T05']);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /ambigu/);
    assert.match(result.stderr, /05-09-00Z/);
    assert.match(result.stderr, /05-10-00Z/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('--list inventorie sans ouvrir les journaux', () => {
  const dir = tempDir();
  try {
    writeArchive(dir, '2026-12-06T05-09-00Z-abcdef123', meta({ steps: [] }));
    const result = runCli(dir, ['--list']);
    assert.equal(result.status, 0);
    assert.match(result.stdout, /Archives dans .* \(1\)/);
    assert.match(result.stdout, /2026-12-06T05-09-00Z-abcdef123\s+exit 0/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

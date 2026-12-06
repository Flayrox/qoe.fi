import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  auditVerifyCiCoverage,
  CI_BASELINE_SCRIPTS,
  CI_OUT_OF_SCOPE,
  CI_REQUIRED_KINDS,
  CI_TURBO_SCRIPTS,
  ciPlan,
  extractInvocations,
  extractRunBlocks,
  formatCoverageErrors,
  loadRepoCoverageInputs,
  scriptFilesFromCommand,
} from './verify-ci-coverage.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const repo = loadRepoCoverageInputs(root);

function audit(overrides = {}) {
  return auditVerifyCiCoverage({
    root,
    scripts: repo.scripts,
    workflows: repo.workflows,
    ...overrides,
  });
}

test('verify:ci couvre les scripts guard/arch et les commandes CI', () => {
  const { errors, invocations } = audit();
  assert.deepEqual(errors, [], formatCoverageErrors(errors));

  const keys = new Set(invocations.map((invocation) => invocation.key));
  for (const key of [
    'guard:secrets',
    'arch:audit',
    'typecheck:root',
    'govulncheck',
    'ui:audit',
    'ui:catalog',
    'test',
    'lint',
    'typecheck',
  ]) {
    assert.ok(keys.has(key), `invocation CI absente : ${key}`);
  }
});

test('le plan garde les contrôles de base, les kinds et les scripts requis', () => {
  const plan = ciPlan();
  const names = plan.map((control) => control.name);
  assert.equal(new Set(names).size, names.length, 'noms de contrôle dupliqués');

  for (const script of CI_BASELINE_SCRIPTS) {
    assert.ok(
      plan.some((control) => control.script === script),
      `contrôle de base absent : ${script}`
    );
  }
  for (const kind of CI_REQUIRED_KINDS) {
    assert.ok(
      plan.some((control) => control.kind === kind),
      `kind absent : ${kind}`
    );
  }
  for (const script of CI_TURBO_SCRIPTS) {
    assert.ok(
      plan.some((control) => (control.covers ?? []).includes(script)),
      `tâche Turbo non couverte : ${script}`
    );
  }
  assert.ok(plan.some((control) => control.script === 'typecheck:root'));
  assert.ok(plan.some((control) => control.script === 'arch:audit'));
});

test('un guard ajouté sans le plan est nommé', () => {
  const { errors } = audit({
    scripts: { ...repo.scripts, 'guard:factice': 'node scripts/guard-factice.mjs' },
  });
  assert.ok(
    errors.some((error) => error.includes('guard:factice')),
    formatCoverageErrors(errors)
  );
});

test('retirer un contrôle du plan est nommé', () => {
  const plan = ciPlan().filter((control) => control.name !== 'test-scripts');
  const { errors } = audit({ plan });
  assert.ok(
    errors.some((error) => error.includes('test-scripts')),
    formatCoverageErrors(errors)
  );
});

test('une commande CI non classée est nommée avec son workflow', () => {
  const workflows = [
    {
      name: 'ci-factice.yml',
      text: 'jobs:\n  test:\n    steps:\n      - run: pnpm guard:factice\n',
    },
  ];
  const { errors } = audit({ workflows, outOfScope: [] });
  assert.ok(
    errors.some((error) => error.includes('ci-factice.yml') && error.includes('guard:factice')),
    formatCoverageErrors(errors)
  );
});

test('une commande hors périmètre justifiée ne casse pas la porte', () => {
  const workflows = [
    {
      name: 'ci.yml',
      text: 'jobs:\n  test:\n    steps:\n      - run: pnpm e2e --project=public-web\n',
    },
  ];
  const { errors } = audit({
    workflows,
    outOfScope: [{ key: 'e2e', reason: 'e2e navigateur, job CI dédié.' }],
  });
  assert.deepEqual(errors, [], formatCoverageErrors(errors));
});

test('un hors-périmètre sans justification est refusé', () => {
  const workflows = [
    {
      name: 'ci.yml',
      text: 'jobs:\n  test:\n    steps:\n      - run: pnpm e2e --project=public-web\n',
    },
  ];
  const { errors } = audit({ workflows, outOfScope: [{ key: 'e2e', reason: '  ' }] });
  assert.ok(
    errors.some((error) => error.includes('e2e') && error.includes('justification')),
    formatCoverageErrors(errors)
  );
});

test('le lecteur de workflows lit les blocs run multi-lignes', () => {
  const text = [
    'jobs:',
    '  test:',
    '    steps:',
    '      - name: vérifier',
    '        run: |',
    '          cd apps/api',
    '          go run golang.org/x/vuln/cmd/govulncheck@v1.10.0 ./...',
    '          pnpm --filter @qoe/${{ matrix.pkg }} run test:coverage',
    '          pnpm exec playwright test',
    '          node scripts/guard-factice.mjs',
    '          unformatted=$(gofmt -l .)',
    '',
  ].join('\n');

  const blocks = extractRunBlocks(text);
  assert.equal(blocks.length, 1);
  const keys = extractInvocations(blocks[0]).map((invocation) => invocation.key);
  assert.deepEqual(
    new Set(keys),
    new Set([
      'govulncheck',
      'test:coverage',
      'exec:playwright',
      'script:scripts/guard-factice.mjs',
      'gofmt',
    ])
  );
});

test('un script référencé par le plan mais absent de package.json est nommé', () => {
  const scripts = { ...repo.scripts };
  delete scripts['guard:secrets'];
  const { errors } = audit({ scripts });
  assert.ok(
    errors.some(
      (error) =>
        error.includes('guard-secrets') &&
        error.includes('guard:secrets') &&
        error.includes('package.json')
    ),
    formatCoverageErrors(errors)
  );
});

test('un contrôle dont le fichier de script manque est nommé', () => {
  const scripts = {
    ...repo.scripts,
    'guard:secrets': 'node scripts/guard-secrets-absent.mjs',
  };
  const { errors } = audit({ scripts });
  assert.ok(
    errors.some(
      (error) =>
        error.includes('guard-secrets') &&
        error.includes('scripts/guard-secrets-absent.mjs') &&
        error.includes('fichier absent')
    ),
    formatCoverageErrors(errors)
  );
});

test('une entrée hors périmètre dont le script racine a disparu est nommée', () => {
  const scripts = { ...repo.scripts };
  delete scripts['test:coverage'];
  const { errors } = audit({ scripts });
  assert.ok(
    errors.some(
      (error) =>
        error.includes('hors périmètre') &&
        error.includes('test:coverage') &&
        error.includes('script racine absent')
    ),
    formatCoverageErrors(errors)
  );
});

test('une entrée hors périmètre sans commande CI est signalée obsolète', () => {
  const outOfScope = [
    ...CI_OUT_OF_SCOPE,
    { key: 'e2e:visual', reason: 'e2e visuel, job CI dédié.' },
  ];
  const { errors } = audit({ outOfScope });
  assert.ok(
    errors.some((error) => error.includes('e2e:visual') && error.includes('aucune commande')),
    formatCoverageErrors(errors)
  );
});

test('chaque entrée hors périmètre correspond à une commande CI observée', () => {
  const observed = new Set(audit().invocations.map((invocation) => invocation.key));
  for (const entry of CI_OUT_OF_SCOPE) {
    assert.ok(observed.has(entry.key), `entrée obsolète : ${entry.key}`);
  }
});

test('les fichiers scripts sont extraits des commandes npm', () => {
  assert.deepEqual(scriptFilesFromCommand('node --test scripts/lib/*.test.mjs'), [
    'scripts/lib/*.test.mjs',
  ]);
  assert.deepEqual(scriptFilesFromCommand('bash scripts/guard-x.sh'), ['scripts/guard-x.sh']);
  assert.deepEqual(scriptFilesFromCommand('tsc --noEmit -p tsconfig.json'), []);
});

test('un go run hors migrate/seed reste une commande à classer', () => {
  const keys = extractInvocations('go run ./cmd/check ./...').map((invocation) => invocation.key);
  assert.deepEqual(keys, ['go:run']);
});

test('la liste hors périmètre est explicite, unique et justifiée', () => {
  const keys = CI_OUT_OF_SCOPE.map((entry) => entry.key);
  assert.equal(new Set(keys).size, keys.length, 'clés hors périmètre dupliquées');
  for (const entry of CI_OUT_OF_SCOPE) {
    assert.ok(entry.reason.trim().length > 10, `justification manquante : ${entry.key}`);
  }
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  auditRepoVerifyCiDocs,
  auditVerifyCiDoc,
  findVerifyCiDocMentions,
  listVerifyCiDocFiles,
  loadRepoVerifyCiDocs,
  parseDocNames,
  renderControlsBlock,
  renderOutOfScopeBlock,
  scanVerifyCiDocText,
  scanVerifyCiDocTree,
  updateVerifyCiDoc,
  VERIFY_CI_AMBIGUOUS_CONTROLS,
  VERIFY_CI_DOCS,
} from './verify-ci-doc.mjs';
import { CI_OUT_OF_SCOPE, ciPlan } from './verify-ci-coverage.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const docs = loadRepoVerifyCiDocs(root);
const outOfScopeDoc = docs.find(({ doc }) => doc.outOfScope);

function errorsFor(doc, text) {
  return auditVerifyCiDoc({ text, doc }).errors;
}

function assertError(errors, ...fragments) {
  assert.ok(
    errors.some((error) => fragments.every((fragment) => error.includes(fragment))),
    errors.join('\n')
  );
}

test('le registre couvre plusieurs docs dont la liste est générée', () => {
  assert.ok(VERIFY_CI_DOCS.length >= 2);
  assert.equal(new Set(VERIFY_CI_DOCS.map((doc) => doc.path)).size, VERIFY_CI_DOCS.length);
  assert.deepEqual(auditRepoVerifyCiDocs(root), []);
});

test('le scanner couvre l’arbre livré sans aucune mention libre', () => {
  assert.deepEqual(scanVerifyCiDocTree(root), []);
});

test('le scanner inventorie docs/ et apps/ indépendamment du registre', () => {
  const files = listVerifyCiDocFiles(root).map((file) => relative(root, file));
  assert.ok(files.includes('docs/PROD-READINESS-PLAN.md'));
  assert.ok(files.includes('apps/admin/ADMIN-PLAN.md'));
});

test('une mention libre injectée dans PROD-READINESS-PLAN cite fichier, ligne et nom', () => {
  const path = 'docs/PROD-READINESS-PLAN.md';
  const text = `${readFileSync(resolve(root, path), 'utf8')}\nMention libre : guard-inexistant.\n`;
  const line = text.slice(0, text.indexOf('guard-inexistant')).split('\n').length;
  const errors = scanVerifyCiDocText({ text, path });

  assertError(errors, `doc ${path}:${line}`, 'guard-inexistant', 'hors bloc généré');
});

test('une mention libre injectée dans ADMIN-PLAN cite fichier, ligne et nom', () => {
  const path = 'apps/admin/ADMIN-PLAN.md';
  const text = `${readFileSync(resolve(root, path), 'utf8')}\nLe check guard-inexistant est cité.\n`;
  const line = text.slice(0, text.indexOf('guard-inexistant')).split('\n').length;
  const errors = scanVerifyCiDocText({ text, path });

  assertError(errors, `doc ${path}:${line}`, 'guard-inexistant', 'hors bloc généré');
});

test('les blocs générés restent la seule exception de prose', () => {
  const { doc, text } = docs[0];
  const injected = text.replace(
    doc.controls.end,
    ` 99. guard-secret — injecté dans le bloc généré\n${doc.controls.end}`
  );

  assert.deepEqual(scanVerifyCiDocText({ text: injected, path: doc.path }), []);
});

test('les fences et les commandes inline sont des preuves, pas des listes', () => {
  const text = [
    '```text',
    'pnpm test:api',
    'guard-secret',
    '```',
    'Commande : `pnpm test:coverage` et chemin `scripts/guard-secrets.mjs`.',
  ].join('\n');

  assert.deepEqual(scanVerifyCiDocText({ text, path: 'docs/exemple.md' }), []);
});

test('un nom nu entre backticks reste une mention libre', () => {
  const errors = scanVerifyCiDocText({
    text: 'Liste : `guard-secret`.',
    path: 'docs/exemple.md',
  });

  assertError(errors, 'docs/exemple.md:1', 'guard-secret', 'hors bloc généré');
});

test('les noms ambigus sont déclarés avec une justification et couverts par le plan', () => {
  const planned = new Set([
    ...ciPlan().map((control) => control.name),
    ...CI_OUT_OF_SCOPE.map((entry) => entry.key),
  ]);

  assert.deepEqual(VERIFY_CI_AMBIGUOUS_CONTROLS.map((entry) => entry.name).sort(), [
    'build',
    'e2e',
    'gofmt',
    'turbo',
  ]);
  for (const entry of VERIFY_CI_AMBIGUOUS_CONTROLS) {
    assert.ok(entry.reason.trim().length > 20, entry.name);
    assert.ok(planned.has(entry.name), entry.name);
  }
});

test('un nom ambigu déclaré reste exempté, même dans une doc jusque-là exemptée', () => {
  const path = 'docs/PROD-READINESS-PLAN.md';
  const mentions = VERIFY_CI_AMBIGUOUS_CONTROLS.map(({ name }) => `\`${name}\``).join(', ');
  const text = `${readFileSync(resolve(root, path), 'utf8')}\nMentions ambiguës : ${mentions}.\n`;

  assert.deepEqual(scanVerifyCiDocText({ text, path }), []);
});

test('un nom connu nu entre backticks reste une mention libre', () => {
  const errors = scanVerifyCiDocText({
    text: 'Commande sans préfixe : `test:api`.',
    path: 'docs/exemple.md',
  });

  assertError(errors, 'docs/exemple.md:1', 'test:api', 'hors bloc généré');
});

test('les chemins ne sont pas des noms de contrôle', () => {
  const text = '`scripts/guard-secrets.mjs`, `e2e/studio-auth.spec.ts`, `apps/admin/arch-audit.ts`';
  assert.deepEqual(scanVerifyCiDocText({ text, path: 'docs/exemple.md' }), []);
});

test('une mention connue et une mention inconnue sont toutes deux citées', () => {
  const errors = scanVerifyCiDocText({
    text: '`guard-secret` puis `intl:compile`',
    path: 'docs/exemple.md',
  });

  assertError(errors, 'guard-secret', 'hors bloc généré');
  assertError(errors, 'intl:compile', 'hors bloc généré');
});

test('les blocs générés listent exactement le plan et le hors-périmètre', () => {
  assert.deepEqual(
    parseDocNames(renderControlsBlock(ciPlan())),
    ciPlan().map((control) => control.name)
  );
  assert.deepEqual(
    parseDocNames(renderOutOfScopeBlock(CI_OUT_OF_SCOPE)),
    CI_OUT_OF_SCOPE.map((entry) => entry.key)
  );
});

for (const { doc, text } of docs) {
  test(`${doc.path} : la doc livrée est alignée sur ciPlan`, () => {
    assert.deepEqual(errorsFor(doc, text), []);
  });

  test(`${doc.path} : la régénération est idempotente et répare une ligne retirée`, () => {
    assert.equal(updateVerifyCiDoc(text, { doc }), text);

    const withoutGuard = text.replace(/^\s*\d+\. guard-secrets .*\n/m, '');
    assert.notEqual(withoutGuard, text);
    assert.equal(updateVerifyCiDoc(withoutGuard, { doc }), text);
  });

  test(`${doc.path} : un contrôle absent est nommé avec le fichier`, () => {
    const withoutGuard = text.replace(/^\s*\d+\. guard-secrets .*\n/m, '');
    const errors = errorsFor(doc, withoutGuard);
    assertError(errors, 'guard-secrets', doc.path, 'absent de la section');
  });

  test(`${doc.path} : une ligne obsolète est nommée avec le fichier`, () => {
    const withObsolete = text.replace(
      /(\n\s*\d+\. guard-sqlc [^\n]*)/,
      '$1\n 99. guard-inexistant — ligne obsolète'
    );
    const errors = errorsFor(doc, withObsolete);
    assertError(errors, 'guard-inexistant', doc.path, 'ligne obsolète');
  });

  test(`${doc.path} : un nom divergent est signalé avec les deux noms`, () => {
    const renamed = text.replace(/^(\s*\d+\. )guard-secrets( —)/m, '$1guard-secret$2');
    const errors = errorsFor(doc, renamed);
    assertError(errors, 'nom divergent', 'guard-secret', 'guard-secrets', doc.path);
  });

  test(`${doc.path} : un marqueur de fin de contrôles manquant est signalé`, () => {
    const withoutEnd = text.replace(doc.controls.end, '');
    const errors = errorsFor(doc, withoutEnd);
    assertError(errors, 'bloc « contrôles » introuvable', doc.path);
  });
}

if (outOfScopeDoc) {
  const { doc, text } = outOfScopeDoc;

  test(`${doc.path} : une entrée hors périmètre absente est nommée`, () => {
    const withoutAuditGuard = text.replace(/^\s*\d+\. audit:guard .*\n/m, '');
    const errors = errorsFor(doc, withoutAuditGuard);
    assertError(errors, 'audit:guard', 'hors périmètre', 'absent de la section', doc.path);
  });

  test(`${doc.path} : une ligne hors périmètre obsolète est nommée`, () => {
    const withObsolete = text.replace(
      /(\n\s*\d+\. audit:guard [^\n]*)/,
      '$1\n 99. e2e:visual — ligne obsolète'
    );
    const errors = errorsFor(doc, withObsolete);
    assertError(errors, 'e2e:visual', 'hors périmètre', 'ligne obsolète', doc.path);
  });

  test(`${doc.path} : un nom hors périmètre divergent est signalé`, () => {
    const renamed = text.replace(/^(\s*\d+\. )audit:guard( —)/m, '$1audit:guards$2');
    const errors = errorsFor(doc, renamed);
    assertError(errors, 'nom divergent', 'audit:guards', 'audit:guard', doc.path);
  });

  test(`${doc.path} : un marqueur de fin hors périmètre manquant est signalé`, () => {
    const withoutEnd = text.replace(doc.outOfScope.end, '');
    const errors = errorsFor(doc, withoutEnd);
    assertError(errors, 'bloc « hors périmètre » introuvable', doc.path);
  });
}

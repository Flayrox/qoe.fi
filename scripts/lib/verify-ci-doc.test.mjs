import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  auditRepoVerifyCiDocs,
  auditVerifyCiDoc,
  loadRepoVerifyCiDocs,
  parseDocNames,
  renderControlsBlock,
  renderOutOfScopeBlock,
  updateVerifyCiDoc,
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

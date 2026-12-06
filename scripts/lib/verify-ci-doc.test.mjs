import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  auditVerifyCiDoc,
  loadRepoVerifyCiDoc,
  parseDocNames,
  renderControlsBlock,
  renderOutOfScopeBlock,
  updateVerifyCiDoc,
  VERIFY_CI_DOC_MARKERS,
  VERIFY_CI_DOC_PATH,
} from './verify-ci-doc.mjs';
import { CI_OUT_OF_SCOPE, ciPlan } from './verify-ci-coverage.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const doc = loadRepoVerifyCiDoc(root);

function errorsOf(text) {
  return auditVerifyCiDoc({ text, path: VERIFY_CI_DOC_PATH }).errors;
}

function assertError(errors, ...fragments) {
  assert.ok(
    errors.some((error) => fragments.every((fragment) => error.includes(fragment))),
    errors.join('\n')
  );
}

test('la doc livrée est alignée sur ciPlan et CI_OUT_OF_SCOPE', () => {
  assert.deepEqual(errorsOf(doc), []);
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

test('la régénération est idempotente et répare une ligne retirée', () => {
  assert.equal(updateVerifyCiDoc(doc), doc);

  const withoutGuard = doc.replace(/^\s*\d+\. guard-secrets .*\n/m, '');
  assert.notEqual(withoutGuard, doc);
  assert.equal(updateVerifyCiDoc(withoutGuard), doc);
});

test('un contrôle du plan absent de la doc est nommé avec le fichier', () => {
  const withoutGuard = doc.replace(/^\s*\d+\. guard-secrets .*\n/m, '');
  const errors = errorsOf(withoutGuard);
  assertError(errors, 'guard-secrets', VERIFY_CI_DOC_PATH, 'absent de la section');
});

test('une ligne de doc obsolète est nommée avec le fichier', () => {
  const withObsolete = doc.replace(
    /(\n\s*\d+\. guard-sqlc [^\n]*)/,
    '$1\n 99. guard-inexistant — ligne obsolète'
  );
  const errors = errorsOf(withObsolete);
  assertError(errors, 'guard-inexistant', VERIFY_CI_DOC_PATH, 'ligne obsolète');
});

test('un nom de contrôle divergent est signalé avec les deux noms', () => {
  const renamed = doc.replace(/^(\s*\d+\. )guard-secrets( —)/m, '$1guard-secret$2');
  const errors = errorsOf(renamed);
  assertError(errors, 'nom divergent', 'guard-secret', 'guard-secrets', VERIFY_CI_DOC_PATH);
});

test('une entrée hors périmètre absente de la doc est nommée', () => {
  const withoutAuditGuard = doc.replace(/^\s*\d+\. audit:guard .*\n/m, '');
  const errors = errorsOf(withoutAuditGuard);
  assertError(errors, 'audit:guard', 'hors périmètre', 'absent de la section');
});

test('une ligne hors périmètre obsolète est nommée', () => {
  const withObsolete = doc.replace(
    /(\n\s*\d+\. audit:guard [^\n]*)/,
    '$1\n 99. e2e:visual — ligne obsolète'
  );
  const errors = errorsOf(withObsolete);
  assertError(errors, 'e2e:visual', 'hors périmètre', 'ligne obsolète');
});

test('un nom hors périmètre divergent est signalé avec les deux noms', () => {
  const renamed = doc.replace(/^(\s*\d+\. )audit:guard( —)/m, '$1audit:guards$2');
  const errors = errorsOf(renamed);
  assertError(errors, 'nom divergent', 'audit:guards', 'audit:guard');
});

test('un marqueur de fin manquant est signalé', () => {
  const withoutEnd = doc.replace(VERIFY_CI_DOC_MARKERS.controlsEnd, '');
  const errors = errorsOf(withoutEnd);
  assertError(errors, 'bloc « contrôles » introuvable', VERIFY_CI_DOC_PATH);
});

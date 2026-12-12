import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';

import { ROOT, stripComments, unusedPrimitives, walk } from './ui-scan.mjs';

test('retire un commentaire de ligne, y compris en fin de ligne', () => {
  assert.equal(stripComments('// <button>\nconst a = 1; // <button>\n'), '\nconst a = 1; \n');
});

test('retire un commentaire de bloc', () => {
  assert.equal(stripComments('/* <button> */\nconst a = 1;\n'), '\nconst a = 1;\n');
});

test('préserve les chaînes, leurs URL et leurs échappements', () => {
  const code = 'const url = "https://qoe.fi"; const text = \'// <button>\';';
  assert.equal(stripComments(code), code);
});

test('laisse un vrai bouton intact', () => {
  assert.equal(stripComments('<button type="button" />'), '<button type="button" />');
});

test('laisse une URL non quotée intacte', () => {
  assert.equal(
    stripComments('https://qoe.fi <button type="button" />'),
    'https://qoe.fi <button type="button" />'
  );
});

test('unusedPrimitives couvre les deux couches du design system', () => {
  // Le garde affichait 0 tant qu'il ne lisait que `src/ui` : neuf primitives
  // du contrat n'étaient montées par aucun écran. Revenir à une seule couche
  // ferait retomber le total sous le plafond, sans bruit.
  const legacy = walk(join(ROOT, 'packages/ui/src/ui')).length;
  const contract = walk(join(ROOT, 'packages/ui/src/primitives')).length;

  assert.equal(unusedPrimitives().total, legacy + contract);
});

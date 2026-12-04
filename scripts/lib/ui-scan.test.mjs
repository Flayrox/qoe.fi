import { test } from 'node:test';
import assert from 'node:assert/strict';

import { stripComments } from './ui-scan.mjs';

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

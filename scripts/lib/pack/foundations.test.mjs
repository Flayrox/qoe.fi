// Garde des fondations : elles sont lues, pas recopiées.
//
// Mesuré le 2026-12-11 : si un token ajouté dans `tokens.css` n'arrive pas
// jusqu'au registre, la page `/ui/fondations` ment sans qu'aucune autre
// garde ne s'en aperçoive.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { parseContract, parseTokens, readFoundations } from './foundations.mjs';

describe('lecture de tokens.css', () => {
  it('un token ajouté dans le CSS apparaît, rangé par sa règle', () => {
    const tokens = parseTokens(`
      :root {
        --zinc-777: #123456;
        --radius-demo: 3px;
        --control-h-demo: 44px;
        --demo-padding: calc(1rem + 2px);
      }
    `);
    const names = tokens.map((token) => token.name);
    for (const name of ['--zinc-777', '--radius-demo', '--control-h-demo', '--demo-padding']) {
      assert.ok(names.includes(name), `${name} absent du registre`);
    }
    assert.equal(tokens.find((t) => t.name === '--zinc-777').family, 'colors');
    assert.equal(tokens.find((t) => t.name === '--radius-demo').family, 'radius');
    assert.equal(tokens.find((t) => t.name === '--control-h-demo').family, 'density');
    // Une longueur inconnue n'est jamais cachée : elle tombe dans `sizes`.
    assert.equal(tokens.find((t) => t.name === '--demo-padding').family, 'sizes');
  });

  it('résout var(--x) pour classer un rôle de couleur', () => {
    const tokens = parseTokens(':root { --zinc-950: #09090b; --foreground: var(--zinc-950); }');
    assert.equal(tokens.find((t) => t.name === '--foreground').family, 'colors');
    assert.equal(tokens.find((t) => t.name === '--foreground').layer, 'semantic');
    assert.equal(tokens.find((t) => t.name === '--zinc-950').layer, 'palette');
  });

  it('garde la valeur entière d’une ombre sur plusieurs lignes', () => {
    const [shadow] = parseTokens(
      ':root { --shadow-demo:\n 0 1px 2px rgba(0, 0, 0, 0.01),\n 0 8px 16px rgba(0, 0, 0, 0.02); }'
    );
    assert.equal(shadow.family, 'shadow');
    assert.match(shadow.value, /^0 1px 2px rgba\(0, 0, 0, 0\.01\), 0 8px 16px/);
  });
});

describe('lecture de contract.ts', () => {
  it('extrait les types, les tables `as const` et les règles concaténées', () => {
    const contract = parseContract(`
      export const SIZES = { sm: 'h-7', md: 'h-8' } as const;
      export type Size = 'sm' | 'md';
      export const RING = 'ring-2 ' + 'ring-offset-2';
    `);
    assert.deepEqual(contract.types, [{ name: 'Size', doc: null, members: ['sm', 'md'] }]);
    assert.deepEqual(contract.records[0].rows, [
      { key: 'sm', value: 'h-7' },
      { key: 'md', value: 'h-8' },
    ]);
    assert.equal(contract.rules[0].value, 'ring-2 ring-offset-2');
  });

  it('les sources réelles donnent le focus, les densités et les tailles', () => {
    const { tokens, contract } = readFoundations();
    assert.ok(tokens.length > 100, `seulement ${tokens.length} tokens lus`);
    assert.ok(contract.records.some((record) => record.name === 'SIZE_CLASSES'));
    assert.ok(contract.records.find((record) => record.name === 'ICON_SIZES').rows.length === 5);
    assert.match(
      contract.rules.find((rule) => rule.name === 'FOCUS_RING').value,
      /focus-visible:ring-2/
    );
  });

  it('deux lectures rendent le même contenu', () => {
    assert.deepEqual(readFoundations(), readFoundations());
  });
});

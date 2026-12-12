// Garde du registre : il est déterministe, et `--check` refuse un fichier
// retouché à la main.
//
// Mesuré le 2026-12-10 : sans cette preuve, un `index.json` édité pour faire
// plaisir au site resterait vert jusqu'au prochain passage de la CI.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { diffRegistry, generateRegistry, serializeRegistry } from './generate.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const DIR = mkdtempSync(path.join(tmpdir(), 'qoe-registry-'));
after(() => rmSync(DIR, { recursive: true, force: true }));

const entry = (id) => ({ id, title: `Titre ${id}`, status: 'stable' });
const fixture = (entries) => ({ schema: 1, taxonomy: { kinds: ['primitive'] }, entries });

describe('génération du registre', () => {
  it('deux générations au même commit rendent le même octet', async () => {
    const first = await generateRegistry();
    const second = await generateRegistry();
    assert.equal(serializeRegistry(first.registry), serializeRegistry(second.registry));
    assert.ok(first.registry.entries.length > 0, 'aucune entrée générée');
    assert.equal(first.missing.length, 0, `dossiers sans meta : ${first.missing.join(', ')}`);
  });

  it('chaque entrée porte une provenance mesurée', async () => {
    const { registry } = await generateRegistry();
    for (const item of registry.entries) {
      assert.match(item.source.sha256, /^[0-9a-f]{64}$/, `${item.id} sans hash de source`);
      assert.ok(item.exports.length > 0, `${item.id} sans export mesuré`);
      assert.ok(item.weight.js > 0, `${item.id} sans poids mesuré`);
      assert.ok(item.files.length > 0, `${item.id} sans fichier`);
      assert.ok(item.category, `${item.id} sans catégorie`);
    }
  });
});

describe('diff du registre', () => {
  it('un registre absent est une erreur, pas un succès', () => {
    assert.deepEqual(diffRegistry(null, fixture([])), [
      'registre absent : lancer `pnpm ui:pack --generate`',
    ]);
  });

  it('une entrée retouchée est vue comme périmée', () => {
    const committed = fixture([entry('button')]);
    const fresh = fixture([{ ...entry('button'), title: 'Autre titre' }]);
    assert.deepEqual(diffRegistry(committed, fresh), ['entrée périmée : button']);
  });

  it('une entrée en trop et une manquante sont nommées', () => {
    assert.deepEqual(diffRegistry(fixture([entry('a'), entry('b')]), fixture([entry('a')])), [
      'entrée en trop : b',
    ]);
    assert.deepEqual(diffRegistry(fixture([entry('a')]), fixture([entry('a'), entry('b')])), [
      'entrée manquante : b',
    ]);
  });

  it('une taxonomie différente est une erreur', () => {
    const committed = { ...fixture([entry('a')]), taxonomy: { kinds: ['primitive', 'block'] } };
    assert.deepEqual(diffRegistry(committed, fixture([entry('a')])), [
      'taxonomie différente du code',
    ]);
  });
});

describe('mode --check', () => {
  it('échoue sur un registre modifié à la main', async () => {
    const { registry } = await generateRegistry();
    registry.entries[0].title = `${registry.entries[0].title} (retouché)`;

    const tampered = path.join(DIR, 'index.json');
    writeFileSync(tampered, serializeRegistry(registry));

    let status = 0;
    let output = '';
    try {
      execFileSync('node', ['scripts/ui-pack.mjs', '--check', '--registry', tampered], {
        cwd: ROOT,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (error) {
      status = error.status;
      output = `${error.stdout ?? ''}${error.stderr ?? ''}`;
    }

    assert.equal(status, 1, '--check a accepté un registre retouché');
    assert.match(output, /périmé|modifié/);
  });
});

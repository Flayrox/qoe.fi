// Garde des blocs : ils viennent de leurs fichiers, pas d'une table.
//
// Mesuré le 2026-12-11 : un bloc ajouté sans `meta.json` doit quand même
// apparaître, sinon le site et la source divergent en silence.

import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';

import { BLOCKS_DIR, blockFiles, blockIdOf, buildBlockEntries, headerSummary } from './blocks.mjs';
import { EXTERNALS } from './generate.mjs';

const DIR = mkdtempSync(path.join(tmpdir(), 'qoe-blocks-'));
after(() => rmSync(DIR, { recursive: true, force: true }));

describe('noms des blocs', () => {
  it('retire le suffixe Block et garde les mots du nom', () => {
    assert.equal(blockIdOf('HeroBlock'), 'hero');
    assert.equal(blockIdOf('ArticleStreamBlock'), 'article-stream');
    assert.equal(blockIdOf('PersonCard'), 'person-card');
    assert.equal(blockIdOf('AboutPageContent'), 'about-page-content');
  });

  it('lit la première phrase d’un en-tête', () => {
    const source =
      '// HeroBlock.tsx — Section bannière\n// Supporte 4 styles.\n\nexport function HeroBlock() {}';
    assert.equal(headerSummary(source), 'Section bannière');
  });
});

describe('entrées de blocs', () => {
  it('un fichier ajouté devient une entrée, même sans meta', async () => {
    writeFileSync(
      path.join(DIR, 'ProofBlock.tsx'),
      '// ProofBlock.tsx — Bloc de preuve\n\nexport interface ProofBlockProps { title: string }\nexport function ProofBlock({ title }: ProofBlockProps) { return title; }\n'
    );
    const { entries, missing } = await buildBlockEntries({ sources: [], externals: [], dir: DIR });
    assert.equal(entries.length, 1);
    assert.equal(entries[0].id, 'proof');
    assert.equal(entries[0].title, 'Proof');
    assert.equal(entries[0].summary, 'Bloc de preuve');
    assert.equal(entries[0].category, 'composition');
    assert.equal(entries[0].status, 'beta');
    assert.equal(entries[0].usages, 0);
    assert.deepEqual(missing, ['proof']);
  });

  it('le registre couvre chaque fichier réel du dépôt', () => {
    const files = blockFiles();
    assert.ok(files.length >= 18, `seulement ${files.length} blocs`);
    const ids = new Set(files.map((file) => blockIdOf(file.replace(/\.tsx$/, ''))));
    assert.equal(ids.size, files.length, 'deux blocs portent le même id');
  });

  it('chaque entrée réelle porte un fichier, un hash et un poids', async () => {
    const { entries } = await buildBlockEntries({ sources: [], externals: EXTERNALS });
    for (const entry of entries) {
      assert.match(entry.path, /^packages\/ui\/src\/templates\/blocks\/[A-Za-z]+\.tsx$/);
      assert.match(entry.source.sha256, /^[0-9a-f]{64}$/);
      assert.ok(entry.weight.js > 0, `${entry.id} sans poids`);
      assert.ok(entry.exports.length > 0, `${entry.id} sans export`);
    }
    assert.ok(BLOCKS_DIR.endsWith('templates/blocks'));
  });
});

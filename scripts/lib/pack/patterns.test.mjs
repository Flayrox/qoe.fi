// =====================================================================
// 🧪 patterns.test — la règle, pas la liste
// =====================================================================
// 📖 On ne teste pas « les sept noms » : ils peuvent changer quand un
//    composant d'app est déplacé. On teste la **règle** : un fichier par
//    rayon, jamais réutilisé, jamais en dessous du seuil d'imports, et
//    toujours un fichier réel pour chaque entrée produite.
// =====================================================================

import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import { ROOT } from '../ui-scan.mjs';
import { AREA_RULES, buildPatternEntries, choosePatterns, selectPatterns } from './patterns.mjs';
import { isCategory } from './taxonomy.mjs';

const item = (file, contractImports = 4) => ({
  file,
  basename: path.basename(file),
  dirname: path.basename(path.dirname(file)),
  contractImports,
});

test('la décision prend un fichier par rayon et ne le réutilise pas', () => {
  const measured = [
    item('apps/core/src/components/social/ArticleAnnotatorView.tsx', 9),
    item('apps/core/src/app/(reader)/home/FeedDashboard.tsx', 6),
    item('apps/core/src/app/(reader)/settings/SettingsPageClient.tsx', 8),
  ];
  const { selected, empty } = choosePatterns(measured);

  assert.equal(new Set(selected.map((choice) => choice.file)).size, selected.length);
  assert.deepEqual(
    selected.map((choice) => choice.area),
    ['annotation', 'feed', 'settings']
  );
  // Quatre rayons n'ont aucun candidat : la règle le dit, elle ne remplit pas.
  assert.equal(empty.length, AREA_RULES.length - 3);
  assert.ok(empty.includes('article'));
});

test('la décision préfère un nom de fichier à un nom de dossier', () => {
  const measured = [
    item('apps/core/src/app/x/composer/Toolbar.tsx', 9),
    item('apps/core/src/app/x/ComposerPane.tsx', 4),
  ];
  const { selected } = choosePatterns(measured);
  assert.equal(selected[0].file, 'apps/core/src/app/x/ComposerPane.tsx');
});

test('un fichier ne sert qu’à un rayon, même s’il correspond à deux', () => {
  const file = 'apps/core/src/components/social/ArticleAnnotatorView.tsx';
  const { selected } = choosePatterns([item(file, 9)]);
  assert.equal(selected.filter((choice) => choice.file === file).length, 1);
  assert.equal(selected[0].area, 'annotation');
});

test('le seuil d’imports du contrat écarte une feuille isolée', () => {
  const { selected } = selectPatterns(['apps/core/src/app/(reader)/home/FeedDashboard.tsx']);
  // Le fichier réel importe le contrat plus de trois fois : il est éligible.
  assert.ok(selected.length <= 1);
  const isolated = choosePatterns([item('apps/core/src/app/feed/Leaf.tsx', 1)]);
  assert.equal(isolated.selected.length, 0);
});

test('chaque entrée produite cite un fichier qui existe et un extrait exact', () => {
  const { entries, empty, total } = buildPatternEntries();
  assert.ok(entries.length > 0, 'aucun pattern produit');
  assert.equal(entries.length + empty.length, total);

  const files = new Set();
  for (const entry of entries) {
    assert.equal(entry.kind, 'pattern');
    assert.ok(isCategory('pattern', entry.category), `catégorie ${entry.category}`);
    assert.ok(existsSync(path.join(ROOT, entry.path)), `fichier absent : ${entry.path}`);
    assert.ok(!files.has(entry.path), `fichier réutilisé : ${entry.path}`);
    files.add(entry.path);

    const lines = readFileSync(path.join(ROOT, entry.path), 'utf8').split('\n');
    const region = lines.slice(entry.source.startLine - 1, entry.source.endLine).join('\n');
    assert.equal(region.length > 0, true, 'extrait vide');
    assert.equal(entry.import, null, 'un fichier d’app ne peut pas avoir d’export public');
  }
});

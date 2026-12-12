// =====================================================================
// 🧪 screens.test — la règle des écrans, pas la liste
// =====================================================================
// 📖 Un écran sans fichier de route n'existe pas. On teste donc : chaque
//    entrée cite un `page.tsx` présent, la route est déduite du chemin, les
//    cinq familles sont demandées, et une famille vide est rendue vide.
// =====================================================================

import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import { ROOT } from '../ui-scan.mjs';
import { SCREEN_FAMILIES, buildScreenEntries, copyOf, idOf } from './screens.mjs';
import { isCategory } from './taxonomy.mjs';

test('chaque écran cite un fichier de route qui existe', () => {
  const { entries, empty, total } = buildScreenEntries();
  assert.ok(entries.length > 0, 'aucun écran produit');
  assert.equal(entries.length + empty.length >= total, true);

  const files = new Set();
  for (const entry of entries) {
    assert.equal(entry.kind, 'screen');
    assert.ok(isCategory('screen', entry.category), `catégorie ${entry.category}`);
    assert.ok(entry.route.startsWith('/'), `route ${entry.route}`);
    assert.equal(path.basename(entry.path), 'page.tsx');
    assert.ok(existsSync(path.join(ROOT, entry.path)), `fichier absent : ${entry.path}`);
    assert.ok(!files.has(entry.path), `fichier réutilisé : ${entry.path}`);
    files.add(entry.path);
    assert.equal(entry.import, null);
  }
});

test('la route vient du chemin, groupes de routes retirés', () => {
  const { entries } = buildScreenEntries();
  const admin = entries.find((entry) => entry.path.includes('/(admin)/admin/health/page.tsx'));
  assert.ok(admin, 'écran /admin/health absent');
  assert.equal(admin.route, '/admin/health');
  assert.equal(admin.category, 'admin');

  const tenant = entries.find((entry) => entry.path.includes('tenant/[domain]/about/page.tsx'));
  assert.ok(tenant, 'écran tenant about absent');
  assert.equal(tenant.route, '/tenant/[domain]/about');
});

test('les cinq familles du plan sont demandées', () => {
  assert.deepEqual(
    SCREEN_FAMILIES.map((family) => family.id),
    ['reader', 'studio', 'admin', 'tenants', 'marketing']
  );
});

test('le titre vient de la bannière, jamais d’un cas « introuvable »', () => {
  const fromRoute = copyOf(
    '// =====================================================================\n// 🩺 /admin/health — la preuve chiffrée avant d’armer le refus\n// =====================================================================\n'
  );
  assert.equal(fromRoute.title, '/admin/health');
  assert.equal(fromRoute.summary, 'la preuve chiffrée avant d’armer le refus');

  const fromName = copyOf(
    '// =====================================================================\n// 🛡️ File de revue anti-abus — verdicts automatiques\n// =====================================================================\n'
  );
  assert.equal(fromName.title, 'File de revue anti-abus');
  assert.equal(fromName.summary, 'verdicts automatiques');

  const silent = copyOf("export const metadata = { title: 'Introuvable' };\n");
  assert.equal(silent.title, null);
});

test('les identifiants restent uniques quand deux routes se ressemblent', () => {
  const taken = new Set();
  const first = idOf('admin', ['admin', 'access', 'people', '[userID]'], taken);
  taken.add(first);
  const second = idOf('admin', ['admin', 'access', 'people', '[userID]'], taken);
  assert.notEqual(first, second);
  assert.ok(second.startsWith(first));
});

test('aucun écran de la section /ui du pack n’est documenté', () => {
  const { entries } = buildScreenEntries();
  assert.equal(entries.filter((entry) => entry.path.includes('/src/app/(ui)/')).length, 0);
  const region = readFileSync(path.join(ROOT, entries[0].path), 'utf8').split('\n');
  assert.ok(region.slice(0, entries[0].source.endLine).join('\n').length > 0);
});

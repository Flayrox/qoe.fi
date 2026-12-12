// =====================================================================
// 🧪 publish.test — le paquet est prêt à sortir du monorepo
// =====================================================================
// 📖 Un tarball ne se vérifie pas en lisant le manifeste : on vérifie ici
//    ce qui casse une installation réelle, et rien de plus.
//
//    - une licence déclarée et un fichier de licence présent ;
//    - des motifs `files` qui excluent tests et stories ;
//    - chaque cible d'`exports` présente sur le disque ;
//    - `./toast` servi par un fichier du pack, pas par `src/ui/` ;
//    - aucun import du barillet `@qoe/utils`, qui tire `@qoe/config` et
//      évalue l'environnement de l'app au chargement (mesuré : un bouton
//      importé hors monorepo levait « Invalid environment variables »).
// =====================================================================

import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import { ROOT } from '../ui-scan.mjs';

const UI_DIR = path.join(ROOT, 'packages/ui');
const pkg = JSON.parse(readFileSync(path.join(UI_DIR, 'package.json'), 'utf8'));

test('le paquet déclare une licence, et le fichier de licence est là', () => {
  assert.equal(typeof pkg.license, 'string');
  assert.match(pkg.license, /^[A-Za-z0-9.+-]+$/);
  assert.ok(existsSync(path.join(ROOT, 'LICENSE')), 'LICENSE absent de la racine');
  assert.ok(existsSync(path.join(UI_DIR, 'LICENSE')), 'LICENSE absent du paquet');
  const text = readFileSync(path.join(ROOT, 'LICENSE'), 'utf8');
  assert.match(text, /MIT License/);
});

test('les fichiers publiés excluent tests et stories', () => {
  assert.ok(Array.isArray(pkg.files) && pkg.files.length > 0);
  for (const needed of ['src', 'registry']) {
    assert.ok(pkg.files.includes(needed), `${needed} absent de files`);
  }
  const excluded = pkg.files.filter((pattern) => pattern.startsWith('!'));
  assert.ok(
    excluded.some((pattern) => pattern.includes('__tests__')),
    'aucun motif ne retire __tests__'
  );
  assert.ok(
    excluded.some((pattern) => pattern.includes('.test.')),
    'aucun motif ne retire les fichiers .test.'
  );
});

test('chaque export public pointe un fichier présent', () => {
  for (const [key, target] of Object.entries(pkg.exports)) {
    if (key.includes('*') || typeof target !== 'string') continue;
    assert.ok(target.startsWith('./'), `${key} ne part pas du paquet`);
    assert.ok(existsSync(path.join(UI_DIR, target)), `${key} → ${target} absent`);
  }
});

test('toast est servi par le primitif, pas par src/ui', () => {
  assert.equal(pkg.exports['./toast'], './src/primitives/toast/toast.tsx');
  assert.ok(!String(pkg.exports['./toast']).includes('/src/ui/'));
});

test('aucun fichier du pack n’importe le barillet @qoe/utils', () => {
  const offenders = [];
  const stack = [path.join(UI_DIR, 'src')];
  while (stack.length > 0) {
    const dir = stack.pop();
    for (const name of readdirSync(dir)) {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) {
        if (name !== '__tests__') stack.push(full);
        continue;
      }
      if (!/\.(ts|tsx)$/.test(name)) continue;
      const code = readFileSync(full, 'utf8');
      if (/from\s+'@qoe\/utils'/.test(code)) offenders.push(path.relative(ROOT, full));
    }
  }
  assert.deepEqual(offenders, []);
});

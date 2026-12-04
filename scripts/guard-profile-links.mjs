#!/usr/bin/env node
// =====================================================================
// 🔗 Garde CI — plus aucun lien de profil en `/@pseudo`
// =====================================================================
// 📖 Le Core sert le profil public sur `/{username}`. La forme `/@pseudo`
//    n'est pas une route : elle produit un 404 silencieux, et elle a déjà
//    été réintroduite deux fois (NotificationItem F134, PersonCard R59).
//
// 🎯 Le garde échoue dès qu'un fichier applicatif fabrique `/@…` dans une
//    chaîne ou une URL absolue `qoe.fi/@…`. Les commentaires qui décrivent
//    le piège restent autorisés.
// =====================================================================

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOTS = [
  'packages/ui/src',
  'packages/sdk/src',
  'apps/core/src',
  'apps/studio/src',
  'apps/admin/src',
  'apps/tenants/src',
];

const SKIP_DIRS = new Set(['node_modules', '.next', 'dist', '__tests__', '__snapshots__']);
const SKIP_FILE = /(\.test\.|\.spec\.|\.stories\.)/;
/** Le stage studio est en pause : il sera migré avec le reste de l'atelier. */
const SKIP_PREFIXES = ['apps/studio/src/features/stage/'];

/** Motifs interdits : chaîne `/@…` et hôte en dur. */
const FORBIDDEN = [
  {
    regex: /["'`]\/@[A-Za-z0-9_${-]/,
    label: 'chemin `/@pseudo` (le profil vit sur `/{pseudo}`)',
  },
  {
    regex: /qoe\.fi\/@/,
    label: 'URL absolue `qoe.fi/@pseudo`',
  },
];

const violations = [];

function walk(dir) {
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return;
  }
  for (const entry of entries) {
    if (SKIP_DIRS.has(entry)) continue;
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) {
      walk(path);
      continue;
    }
    if (!/\.(ts|tsx|js|jsx|mjs)$/.test(entry) || SKIP_FILE.test(entry)) continue;
    scan(path);
  }
}

function scan(path) {
  const rel = relative(process.cwd(), path);
  if (SKIP_PREFIXES.some((prefix) => rel.startsWith(prefix))) return;
  const content = readFileSync(path, 'utf8');
  content.split('\n').forEach((line, index) => {
    // Les commentaires décrivent le piège sans le générer.
    if (/^\s*\??\s*(\{\s*)?(\*|\/\/|\/\*)/.test(line)) return;
    for (const { regex, label } of FORBIDDEN) {
      if (regex.test(line)) {
        violations.push({ rel, line: index + 1, label, excerpt: line.trim().slice(0, 120) });
      }
    }
  });
}

for (const root of ROOTS) walk(root);

if (violations.length > 0) {
  console.error('\n❌ guard:profile-links — lien de profil invalide détecté\n');
  for (const v of violations) {
    console.error(`  ${v.rel}:${v.line} — ${v.label}`);
    console.error(`    ${v.excerpt}`);
  }
  console.error(
    '\nUn profil se lie avec `/${username}` (ou son domaine pour un média),\n' +
      'jamais avec `/@${username}` : cette route n’existe pas.\n'
  );
  process.exit(1);
}

console.log('✅ guard:profile-links — aucun lien `/@pseudo`.');

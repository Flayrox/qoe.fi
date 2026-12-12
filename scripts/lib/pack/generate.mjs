// =====================================================================
// 🏗️ generate.mjs — le registre, produit par le dépôt
// =====================================================================
// 📖 Entrée : le code (packages/ui), les `meta.json` écrits à côté, et les
//    apps (usages réels). Sortie : `packages/ui/registry/index.json`.
//
// 🎯 Déterministe : entrées triées, clés triées, aucun horodatage. Deux
//    exécutions au même commit produisent le même octet — c'est ce qui
//    permet à `--check` de comparer un fichier commité à une régénération.
//
// ⚠️ Seul champ variable : `sourceCommit`. Il dit d'où vient le fichier et
//    il est ignoré par la comparaison (sinon chaque commit rendrait le
//    registre « périmé »).
// =====================================================================

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';

import { ROOT, getAppSources, read, walk } from '../ui-scan.mjs';
import { buildBlockEntries } from './blocks.mjs';
import { buildPatternEntries } from './patterns.mjs';
import { buildScreenEntries } from './screens.mjs';
import { readFoundations } from './foundations.mjs';
import { CATEGORIES, KINDS, SECTION_OF_KIND } from './taxonomy.mjs';
import { findUsage, measureCss, measureJs, parseModule, sha256 } from './inspect.mjs';

export const REGISTRY_PATH = path.join(ROOT, 'packages/ui/registry/index.json');
const PRIMITIVES = path.join(ROOT, 'packages/ui/src/primitives');
const UI_PACKAGE = path.join(ROOT, 'packages/ui/package.json');
const SNIPPET_LINES = 40;

const uiPackage = JSON.parse(read(UI_PACKAGE));
/** Clé `exports` → spécifieur importable : `./button` → `@qoe/ui/button`. */
export const specifierOf = (key) => (key === '.' ? '@qoe/ui' : `@qoe/ui${key.slice(1)}`);

export const SPECIFIERS = Object.keys(uiPackage.exports ?? {}).map(specifierOf);
export const EXTERNALS = [
  ...Object.keys(uiPackage.dependencies ?? {}),
  ...Object.keys(uiPackage.peerDependencies ?? {}),
  'react',
  'react-dom',
  'react/jsx-runtime',
  'react-dom/client',
];

/** Fichiers d'une primitive, triés : un dossier, plusieurs modules. */
export function filesOf(dir) {
  return walk(dir)
    .filter((file) => file.endsWith('.tsx') || file.endsWith('.ts'))
    .sort();
}

/** Spécifieurs publics qui pointent un fichier ou un dossier. */
function specifiersOf(dirRel) {
  const wanted = new Set();
  for (const [key, target] of Object.entries(uiPackage.exports ?? {})) {
    if (typeof target !== 'string') continue;
    if (target.startsWith(`./${dirRel}/`)) wanted.add(specifierOf(key));
  }
  return [...wanted].sort();
}

function headCommit() {
  try {
    return execFileSync('git', ['-c', 'core.fsmonitor=false', 'rev-parse', 'HEAD'], {
      cwd: ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return null;
  }
}

function readMeta(dir, id) {
  const file = path.join(dir, `${id}.meta.json`);
  if (!existsSync(file)) return null;
  return JSON.parse(readFileSync(file, 'utf8'));
}

/** Entrée d'une primitive : mesures + `meta.json` + usage réel. */
async function buildEntry(dir, id, sources) {
  const meta = readMeta(dir, id);
  if (!meta) return null;

  const files = filesOf(dir);
  // Les valeurs d'`exports` sont relatives à `packages/ui` (`./src/...`),
  // pas à la racine du dépôt.
  const relDir = path.relative(path.join(ROOT, 'packages/ui'), dir).split(path.sep).join('/');
  const specifiers = specifiersOf(relDir);

  const modules = files.map((file) => ({
    file: relativePath(file),
    ...parseModule(read(file), file),
  }));

  const exports = [...new Set(modules.flatMap((module) => module.exports))].sort();
  const names = exports.filter((name) => !name.endsWith('Props'));
  const props = modules.flatMap((module) =>
    module.props.map((prop) => ({ ...prop, file: module.file }))
  );
  const tokens = [...new Set(modules.flatMap((module) => module.tokens))].sort();
  const main = files.find((file) => path.basename(file, '.tsx') === id) ?? files[0];

  let js = 0;
  let css = 0;
  for (const file of files) {
    js += await measureJs(file, EXTERNALS);
    css += measureCss(file, read(file));
  }

  // Même source que l'exemple : les apps. Un composant monté seulement dans
  // le Lab compte zéro, sinon `beta` contredirait le compteur.
  const { usage, count: usages } = findUsage({ specifiers, names, sources });
  const mainLines = read(main).split('\n');
  const endLine = Math.min(mainLines.length, SNIPPET_LINES);

  return {
    id,
    kind: 'primitive',
    category: meta.category,
    status: meta.status,
    title: meta.title,
    summary: meta.summary,
    rules: meta.rules ?? [],
    a11y: meta.a11y ?? null,
    aliases: meta.aliases ?? [],
    related: meta.related ?? [],
    path: relativePath(main),
    files: files.map(relativePath),
    // `null` quand aucun export public ne pointe le module : le site doit le
    // dire, pas afficher un import qui chargerait autre chose.
    import: specifiers.find((specifier) => specifier === `@qoe/ui/${id}`) ?? specifiers[0] ?? null,
    specifiers,
    exports,
    props,
    tokens,
    weight: { js, css },
    usages,
    source: {
      path: relativePath(main),
      startLine: 1,
      endLine,
      sha256: sha256(mainLines.slice(0, endLine).join('\n')),
    },
    examples: usage
      ? [
          {
            id: `${id}-usage`,
            path: usage.path,
            startLine: usage.startLine,
            endLine: usage.endLine,
            sha256: usage.sha256,
            text: usage.text,
          },
        ]
      : [],
  };
}

const relativePath = (file) => path.relative(ROOT, file).split(path.sep).join('/');

/**
 * Construit le registre complet. `lines` sert au test de déterminisme :
 * deux appels au même commit rendent la même chaîne.
 */
export async function generateRegistry() {
  const sources = getAppSources();
  const dirs = readdirSync(PRIMITIVES, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name !== '__tests__')
    .map((entry) => entry.name)
    .sort();

  const entries = [];
  const missing = [];
  for (const id of dirs) {
    const entry = await buildEntry(path.join(PRIMITIVES, id), id, sources);
    if (entry) entries.push(entry);
    else missing.push(id);
  }

  // Les blocs viennent de leurs fichiers, pas d'un dossier par bloc : un
  // fichier ajouté dans `templates/blocks` est une entrée de plus.
  const blocks = await buildBlockEntries({ sources, externals: EXTERNALS });
  entries.push(...blocks.entries);

  // Les patterns ne viennent pas d'un dossier de composants : ils sont
  // choisis par une règle sur l'inventaire des apps (`patterns.mjs`). Un
  // rayon sans candidat reste vide — la sortie le dit.
  const patterns = buildPatternEntries();
  entries.push(...patterns.entries);

  // Les écrans sont les `page.tsx` des cinq apps : la route est mesurée,
  // le titre vient de la bannière du fichier.
  const screens = buildScreenEntries();
  entries.push(...screens.entries);

  entries.sort((a, b) => a.id.localeCompare(b.id));

  const registry = {
    schema: 1,
    sourceCommit: headCommit(),
    foundations: readFoundations(),
    taxonomy: {
      kinds: KINDS,
      sections: SECTION_OF_KIND,
      categories: CATEGORIES,
    },
    entries,
  };

  return {
    registry,
    missing,
    missingBlocks: blocks.missing,
    patterns: { empty: patterns.empty, total: patterns.total },
    screens: { empty: screens.empty, total: screens.total },
    total: dirs.length,
  };
}

export const serializeRegistry = (registry) => `${JSON.stringify(registry, null, 2)}\n`;

export function readRegistry(file = REGISTRY_PATH) {
  if (!existsSync(file)) return null;
  return JSON.parse(readFileSync(file, 'utf8'));
}

export function writeRegistry(registry, file = REGISTRY_PATH) {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, serializeRegistry(registry), 'utf8');
}

/**
 * Compare deux registres sur ce qui compte : la taxonomie et les entrées.
 * `sourceCommit` est une note d'origine, pas une donnée : il change à chaque
 * commit et ferait échouer le garde pour rien.
 */
export function diffRegistry(committed, fresh) {
  const issues = [];
  if (!committed) {
    issues.push('registre absent : lancer `pnpm ui:pack --generate`');
    return issues;
  }
  if (JSON.stringify(committed.taxonomy) !== JSON.stringify(fresh.taxonomy)) {
    issues.push('taxonomie différente du code');
  }

  const byId = new Map((committed.entries ?? []).map((entry) => [entry.id, entry]));
  for (const entry of fresh.entries) {
    const previous = byId.get(entry.id);
    if (!previous) issues.push(`entrée manquante : ${entry.id}`);
    else if (JSON.stringify(previous) !== JSON.stringify(entry)) {
      issues.push(`entrée périmée : ${entry.id}`);
    }
    byId.delete(entry.id);
  }
  for (const id of byId.keys()) issues.push(`entrée en trop : ${id}`);
  return issues;
}

// =====================================================================
// 🧱 blocks.mjs — les blocs, documentés depuis leur fichier réel
// =====================================================================
// 📖 D6 : un bloc n'a pas d'exemple fabriqué, il pointe son fichier. On lit
//    donc `packages/ui/src/templates/blocks/*.tsx` : exports, props, tokens,
//    poids, extrait et hash.
//
// 🎯 Un fichier ajouté apparaît sans toucher au site. Le `meta.json` voisin
//    ne sert qu'à préciser ce que le code ne dit pas (titre, résumé, rayon) ;
//    s'il manque, le bloc est quand même listé, avec un titre déduit du nom
//    du fichier et la première phrase de son en-tête.
//
// ⚠️ Le barillet `@qoe/ui/templates` est le seul point d'entrée : un bloc
//    absent de `templates/index.ts` n'a pas de spécifieur public, et le site
//    doit le dire au lieu d'afficher un import qui ne chargerait rien.
// =====================================================================

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

import { ROOT, read, walk } from '../ui-scan.mjs';
import { findUsage, measureCss, measureJs, parseModule, sha256 } from './inspect.mjs';

export const BLOCKS_DIR = path.join(ROOT, 'packages/ui/src/templates/blocks');
export const BLOCK_SPECIFIER = '@qoe/ui/templates';
const TEMPLATES_INDEX = path.join(ROOT, 'packages/ui/src/templates/index.ts');
const SNIPPET_LINES = 40;

const kebab = (name) =>
  name
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1-$2')
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .toLowerCase();

/** `HeroBlock` → `hero`, `ArticleCard` → `article-card`. */
export const blockIdOf = (basename) => kebab(basename.replace(/Block$/, ''));

/** Fichiers de bloc, triés : la liste vient du disque, pas d'une table. */
export function blockFiles(dir = BLOCKS_DIR) {
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.tsx'))
    .map((entry) => entry.name)
    .sort();
}

/** Titre de repli : `ArticleStreamBlock` → `Article stream`. */
function fallbackTitle(basename) {
  const words = basename
    .replace(/Block$/, '')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(' ');
  return words
    .map((word, index) => (index === 0 ? word[0].toUpperCase() + word.slice(1) : word))
    .join(' ');
}

/**
 * Première phrase de l'en-tête du fichier, quand elle existe.
 * `// HeroBlock.tsx — Section bannière` rend `Section bannière`.
 */
export function headerSummary(source) {
  const lines = [];
  for (const line of source.split('\n')) {
    if (!line.trim().startsWith('//')) {
      if (lines.length > 0) break;
      continue;
    }
    lines.push(line.replace(/^\s*\/\/\s?/, ''));
  }
  // Une seule phrase : la ligne qui porte le tiret, ou la première ligne.
  const dashed = lines.find((line) => line.includes('—'));
  const text = dashed ? dashed.slice(dashed.indexOf('—') + 1) : (lines[0] ?? '');
  const candidate = text.split('. ')[0].replace(/\s+/g, ' ').trim();
  return candidate.length > 3 ? candidate.replace(/\.$/, '') : '';
}

function readBlockMeta(basename, dir = BLOCKS_DIR) {
  const file = path.join(dir, `${basename}.meta.json`);
  if (!existsSync(file)) return null;
  return JSON.parse(readFileSync(file, 'utf8'));
}

/** Noms de blocs réexportés par `@qoe/ui/templates`. */
function barrelNames() {
  if (!existsSync(TEMPLATES_INDEX)) return new Set();
  const source = read(TEMPLATES_INDEX);
  const names = new Set();
  for (const match of source.matchAll(/export\s+\*\s+from\s+['"]\.\/blocks\/([^'"]+)['"]/g)) {
    names.add(match[1]);
  }
  return names;
}

const relativePath = (file) => path.relative(ROOT, file).split(path.sep).join('/');

/**
 * Entrées de blocs : une par fichier réel.
 * @param {{ sources: ReturnType<typeof import('../ui-scan.mjs').getAppSources>, externals: string[] }} options
 */
export async function buildBlockEntries({ sources, externals, dir = BLOCKS_DIR }) {
  const exported = barrelNames();
  const entries = [];
  const missing = [];

  for (const filename of blockFiles(dir)) {
    const file = path.join(dir, filename);
    const source = read(file);
    const basename = filename.replace(/\.tsx$/, '');
    const id = blockIdOf(basename);
    const meta = readBlockMeta(basename, dir);
    if (!meta) missing.push(id);

    const module = { ...parseModule(source, file) };
    const exports = [...module.exports].sort();
    const names = exports.filter((name) => !name.endsWith('Props'));
    const isPublic = exported.has(basename);

    let js = 0;
    let css = 0;
    js += await measureJs(file, externals);
    css += measureCss(file, source);

    // Le barillet ne compte que s'il importe ce bloc par son nom : un
    // `findUsage` par spécifieur donnerait le même total à tous les blocs.
    const { usage, count: usages } = isPublic
      ? findUsage({ specifiers: [], names, sources, nameSpecifier: BLOCK_SPECIFIER })
      : { usage: null, count: 0 };

    const lines = source.split('\n');
    const endLine = Math.min(lines.length, SNIPPET_LINES);

    entries.push({
      id,
      kind: 'block',
      category: meta?.category ?? 'composition',
      // Un bloc monté nulle part hors du Lab est `beta` : V4 exige un exemple
      // pour tout ce qui se dit stable.
      status: usages > 0 ? 'stable' : 'beta',
      title: meta?.title ?? fallbackTitle(basename),
      summary: meta?.summary ?? headerSummary(source),
      rules: meta?.rules ?? [],
      a11y: meta?.a11y ?? null,
      aliases: meta?.aliases ?? [],
      related: meta?.related ?? [],
      path: relativePath(file),
      files: [relativePath(file)],
      import: isPublic ? BLOCK_SPECIFIER : null,
      specifiers: isPublic ? [BLOCK_SPECIFIER] : [],
      exports,
      props: module.props.map((prop) => ({ ...prop, file: relativePath(file) })),
      tokens: [...new Set(module.tokens)].sort(),
      weight: { js, css },
      usages,
      source: {
        path: relativePath(file),
        startLine: 1,
        endLine,
        sha256: sha256(lines.slice(0, endLine).join('\n')),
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
    });
  }

  return { entries, missing };
}

/** Fichiers de bloc, pour V1 côté `ui-pack`. */
export function blockModuleFiles() {
  return walk(BLOCKS_DIR).filter((file) => file.endsWith('.tsx'));
}

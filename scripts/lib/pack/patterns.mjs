// =====================================================================
// 🧩 patterns.mjs — les patterns, choisis par une règle sur les apps
// =====================================================================
// 📖 Le plan ne nomme aucun dossier : il nomme **sept rayons** (composition,
//    fil, article, annotations, réglages, CMS, lecture) et dit « apps ». La
//    règle ci-dessous transforme cette intention en liste mesurée :
//
//    1. On parcourt `apps/studio`, `apps/core`, `apps/tenants` (hors Lab
//       `src/app/dev`, hors tests), fichiers `.tsx` seulement.
//    2. Un fichier est candidat pour un rayon si son **nom** ou son **dossier
//       parent** contient un mot-clé du rayon (`composer|editor`, `feed`,
//       `reader|ebook`, `annotat|highlight`, `settings`, `cms|dashboard|
//       publish`, `article`).
//    3. Il doit importer au moins 3 spécifieurs distincts de `@qoe/ui` :
//       un pattern compose le contrat, ce n'est pas une feuille isolée.
//    4. Un fichier ne sert qu'à un rayon. Les rayons sont examinés dans
//       l'ordre annotations → fil → lecture → composition → CMS → réglages →
//       article ; le premier fichier libre gagne (nom avant dossier, puis
//       nombre d'imports `@qoe/ui` décroissant, puis chemin).
//
// 🎯 Un rayon sans candidat reste vide et l'est dit dans la sortie. La règle
//    ne complète jamais la liste pour atteindre sept.
//
// ⚠️ Ces fichiers vivent dans les apps : ils n'ont pas d'export public, donc
//    pas de spécifieur. La fiche le dit, et le `meta.json` voisin ne porte que
//    la copie (titre, résumé), jamais le rayon.
// =====================================================================

import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { ROOT, countUsages, importsOf, read, walk } from '../ui-scan.mjs';
import { measureCss, parseModule, sha256 } from './inspect.mjs';

/** Apps lues par la règle, dans l'ordre de l'inventaire. */
export const PATTERN_APPS = ['apps/studio/src', 'apps/core/src', 'apps/tenants/src'];

/**
 * Rayons du plan, dans l'ordre de décision. `id` est la catégorie de la
 * taxonomie (`annotation`, pas `annotations`).
 */
export const AREA_RULES = [
  { id: 'annotation', keywords: /annotat|highlight/i },
  { id: 'feed', keywords: /feed|stream/i },
  { id: 'reading', keywords: /reader|reading|ebook/i },
  { id: 'composition', keywords: /composer|compose|editor/i },
  { id: 'cms', keywords: /cms|dashboard|publish/i },
  { id: 'settings', keywords: /settings?/i },
  { id: 'article', keywords: /article/i },
];

/** Un pattern compose au moins trois portes du contrat. */
const MIN_CONTRACT_IMPORTS = 3;
const SNIPPET_LINES = 40;

const relativePath = (file) => path.relative(ROOT, file).split(path.sep).join('/');

const kebab = (name) =>
  name
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1-$2')
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .toLowerCase();

/** Titre de repli : `ArticleAnnotatorView` → `Article annotator view`. */
function fallbackTitle(basename) {
  const words = basename
    .replace(/\.tsx$/, '')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(' ');
  return words.map((word, i) => (i === 0 ? word[0].toUpperCase() + word.slice(1) : word)).join(' ');
}

/** Première phrase de l'en-tête `// …`, quand le fichier en a un. */
export function headerSummary(source) {
  const lines = [];
  for (const line of source.split('\n')) {
    if (!line.trim().startsWith('//')) {
      if (lines.length > 0) break;
      continue;
    }
    lines.push(line.replace(/^\s*\/\/\s?/, ''));
  }
  const text = lines.join(' ').replace(/\s+/g, ' ').trim();
  const candidate = text.split('. ')[0];
  return candidate.length > 3 ? candidate.replace(/\.$/, '') : '';
}

function readMeta(file) {
  const meta = file.replace(/\.tsx$/, '.meta.json');
  if (!existsSync(meta)) return null;
  return JSON.parse(readFileSync(meta, 'utf8'));
}

/** Inventaire réel : fichiers `.tsx` des trois apps, Lab et tests exclus. */
export function inventory() {
  return PATTERN_APPS.flatMap((dir) => walk(path.join(ROOT, dir)))
    .map(relativePath)
    .filter((file) => file.endsWith('.tsx'))
    .filter((file) => !file.includes('/src/app/dev/'))
    .filter((file) => !/\.(test|spec)\.tsx$/.test(file))
    .sort();
}

/** Mesure un fichier pour la règle : nom, dossier, imports du contrat. */
function inspectFile(file) {
  const abs = path.join(ROOT, file);
  const source = read(abs);
  const uiSpecs = new Set(
    importsOf(source)
      .map((item) => item.spec)
      .filter((spec) => spec.startsWith('@qoe/ui'))
  );
  return {
    file,
    basename: path.basename(file),
    dirname: path.basename(path.dirname(file)),
    contractImports: uiSpecs.size,
  };
}

/**
 * Choisit un fichier par rayon, sans jamais réutiliser le même fichier.
 * Rend aussi les rayons vides : la sortie doit pouvoir dire « 5 sur 7 ».
 */
/**
 * Décision pure : prend des fichiers déjà mesurés (`contractImports`,
 * `basename`, `dirname`) et rend un choix par rayon. Séparée du disque pour
 * être testable sans écrire dans le dépôt.
 */
export function choosePatterns(measured) {
  // Le seuil fait partie de la décision, pas de l'appelant : une feuille
  // sous trois imports du contrat n'est jamais un pattern.
  const eligible = measured.filter((item) => item.contractImports >= MIN_CONTRACT_IMPORTS);
  const used = new Set();
  const selected = [];
  const empty = [];

  for (const area of AREA_RULES) {
    const candidates = eligible
      .filter((item) => !used.has(item.file))
      .filter((item) => area.keywords.test(item.basename) || area.keywords.test(item.dirname))
      .sort((a, b) => {
        const aName = area.keywords.test(a.basename) ? 0 : 1;
        const bName = area.keywords.test(b.basename) ? 0 : 1;
        return (
          aName - bName || b.contractImports - a.contractImports || a.file.localeCompare(b.file)
        );
      });

    if (candidates.length === 0) {
      empty.push(area.id);
      continue;
    }
    const [chosen] = candidates;
    used.add(chosen.file);
    selected.push({ area: area.id, ...chosen });
  }

  return { selected, empty };
}

/** Mesure l'inventaire, puis applique la décision. */
export function selectPatterns(files = inventory()) {
  return choosePatterns(files.map(inspectFile));
}

/** Entrées de patterns, prêtes pour le registre. */
export function buildPatternEntries({ files } = {}) {
  const { selected, empty } = selectPatterns(files);

  const entries = selected.map((choice) => {
    const file = path.join(ROOT, choice.file);
    const source = read(file);
    const meta = readMeta(file);
    const module = parseModule(source, file);
    const lines = source.split('\n');
    const endLine = Math.min(lines.length, SNIPPET_LINES);
    const id = kebab(choice.basename.replace(/\.tsx$/, ''));

    return {
      id,
      kind: 'pattern',
      category: choice.area,
      // Un fichier d'app n'a pas d'export public : « stable » demanderait un
      // exemple importable (V4), donc tout pattern reste `beta` tant qu'il
      // n'est pas livré par le paquet.
      status: 'beta',
      title: meta?.title ?? fallbackTitle(choice.basename),
      summary: meta?.summary ?? headerSummary(source),
      rules: meta?.rules ?? [],
      a11y: meta?.a11y ?? null,
      aliases: meta?.aliases ?? [],
      related: meta?.related ?? [],
      path: choice.file,
      files: [choice.file],
      import: null,
      specifiers: [],
      exports: [...module.exports].sort(),
      props: module.props.map((prop) => ({ ...prop, file: choice.file })),
      tokens: [...new Set(module.tokens)].sort(),
      // Pas de bundle : un fichier d'app tire Next, les alias `@/…` et les
      // actions serveur. La mesure honnête est la taille de la source.
      weight: { js: Buffer.byteLength(source), css: measureCss(file, source) },
      usages: countUsages(file),
      source: {
        path: choice.file,
        startLine: 1,
        endLine,
        sha256: sha256(lines.slice(0, endLine).join('\n')),
      },
      examples: [],
      area: choice.area,
    };
  });

  return { entries, empty, total: AREA_RULES.length };
}

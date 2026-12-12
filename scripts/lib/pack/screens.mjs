// =====================================================================
// 🖥️ screens.mjs — les écrans, lus dans les routes réelles des apps
// =====================================================================
// 📖 Le plan nomme cinq familles (lecteur, studio, admin, publications,
//    vitrine) et aucune liste. La règle ci-dessous produit la liste :
//
//    1. Une famille = une app : `core` → lecteur, `studio` → studio,
//       `admin` → admin, `tenants` → publications, `hi` → vitrine.
//    2. Un écran = un fichier `page.tsx` sous `apps/<app>/src/app`, hors
//       Lab (`dev`), hors section `/ui` du pack (le site ne se documente pas
//       lui-même) et hors écrans `not_found` (un repli n'est pas un écran).
//    3. La route est le chemin du fichier, groupes de routes `(reader)`
//       retirés : c'est l'URL servie, paramètres compris.
//    4. Le titre vient du fichier : en-tête `// …` de la bannière, sinon
//       `metadata.title`, sinon la route elle-même. Le résumé suit la même
//       cascade. Rien n'est écrit à la main.
//
// 🎯 Une famille sans écran reste vide et la commande l'imprime. Un écran
//    n'existe jamais sans son fichier de route : le chemin est mesuré, pas
//    déclaré.
// =====================================================================

import path from 'node:path';

import { ROOT, countUsages, read, walk } from '../ui-scan.mjs';
import { measureCss, parseModule, sha256 } from './inspect.mjs';
import { categoryLabel } from './taxonomy.mjs';

/** Familles du plan → app qui les sert. L'ordre est celui du plan. */
export const SCREEN_FAMILIES = [
  { id: 'reader', app: 'core' },
  { id: 'studio', app: 'studio' },
  { id: 'admin', app: 'admin' },
  { id: 'tenants', app: 'tenants' },
  { id: 'marketing', app: 'hi' },
];

const SNIPPET_LINES = 40;

const relativePath = (file) => path.relative(ROOT, file).split(path.sep).join('/');

const cleanSegment = (segment) =>
  segment
    .replace(/^\[+\.{0,3}/, '')
    .replace(/\]+$/, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .toLowerCase()
    .replace(/^-|-$/g, '');

/** Chemin de route d'un `page.tsx`, groupes `(…)` retirés. */
function routeOf(app, file) {
  const root = path.join(ROOT, 'apps', app, 'src/app');
  const directory = path.relative(root, path.dirname(file)).split(path.sep).join('/');
  const segments = directory.split('/').filter((segment) => segment && !segment.startsWith('('));
  return { segments, url: `/${segments.join('/')}` };
}

/**
 * Titre et résumé lus dans le fichier. La bannière en tête est la
 * convention du dépôt : `// 🩺 /admin/health — la preuve chiffrée`.
 */
export function copyOf(source) {
  const lines = source.split('\n');
  const banner = [];
  for (let i = 0; i < Math.min(lines.length, 12); i++) {
    const line = lines[i].trim();
    if (!line.startsWith('//')) {
      if (banner.length > 0) break;
      continue;
    }
    banner.push(line.replace(/^\/\/\s?/, ''));
  }

  const body = banner
    .map((line) => line.replace(/[—-]{1,}/g, ' ').trim())
    .filter((line) => line && !/^={3,}$/.test(line.replace(/\s/g, '')));

  let title = null;
  let summary = null;

  // Ligne de bannière : « 🩺 /admin/health — … » ou « File anti-abus — … ».
  // Un titre précédé d'une route (« /admin/health — … ») décrit l'écran par
  // son adresse : le texte qui suit est un résumé, pas un nom.
  const headline = banner.find((line) => /—/.test(line) && !/^=+$/.test(line.trim()));
  if (headline) {
    const withoutEmoji = headline.replace(/^[^\p{L}\p{N}/[(]+/u, '').trim();
    const [left, right] = withoutEmoji.split(/\s+—\s+/);
    if (left.startsWith('/')) {
      title = left.trim();
      summary = right?.trim() ?? null;
    } else {
      title = left?.trim() || null;
      summary = right?.trim() ?? null;
    }
  }

  // Pas de repli sur `metadata.title` : beaucoup de pages y mettent le
  // titre de leur cas « introuvable », pas leur propre nom. La bannière est
  // la seule copie écrite pour l'écran lui-même.
  if (!summary) {
    const paragraph = body.filter((line) => !/^=+$/.test(line) && !/—/.test(line)).slice(0, 2);
    const text = paragraph.join(' ').trim();
    summary = text.length > 10 ? text.split(/\.\s/)[0].replace(/\.$/, '') : null;
  }

  return { title, summary };
}

/** Écrans candidats : les `page.tsx` réels des cinq familles. */
export function inventory() {
  const screens = [];
  const empty = [];

  for (const { id: family, app } of SCREEN_FAMILIES) {
    const files = walk(path.join(ROOT, 'apps', app, 'src/app'))
      .filter((file) => path.basename(file) === 'page.tsx')
      // Le filtre porte sur le chemin réel : les groupes `(ui)` disparaissent
      // de la route, donc le contrôle doit se faire avant le nettoyage.
      .filter((file) => !path.relative(ROOT, file).split(path.sep).includes('(ui)'))
      .map((file) => ({ file, ...routeOf(app, file) }))
      .filter(({ segments }) => !segments.includes('dev'))
      .filter(({ segments }) => !segments.some((segment) => segment.startsWith('[...not_found')))
      .sort((a, b) => a.url.localeCompare(b.url));

    if (files.length === 0) empty.push(family);
    for (const screen of files) screens.push({ family, app, ...screen });
  }

  return { screens, empty };
}

/** Identifiant stable : famille + route, sans crochets. */
export function idOf(family, segments, taken) {
  const base = [family, ...segments.map(cleanSegment).filter(Boolean)].join('-');
  const id = base === family ? `${family}-root` : base;
  if (!taken.has(id)) return id;
  let index = 2;
  while (taken.has(`${id}-${index}`)) index++;
  return `${id}-${index}`;
}

/** Entrées d'écrans, prêtes pour le registre. */
export function buildScreenEntries() {
  const { screens, empty } = inventory();
  const taken = new Set();

  const entries = screens.map((screen) => {
    const abs = screen.file;
    const file = relativePath(abs);
    const source = read(abs);
    const copy = copyOf(source);
    const module = parseModule(source, abs);
    const lines = source.split('\n');
    const endLine = Math.min(lines.length, SNIPPET_LINES);
    const id = idOf(screen.family, screen.segments, taken);
    taken.add(id);

    return {
      id,
      kind: 'screen',
      category: screen.family,
      // Un écran n'a pas d'export public et ne peut pas être monté hors de
      // son routeur : il reste `beta`, comme les patterns.
      status: 'beta',
      // Une racine sans bannière se nomme par sa famille (« Lecteur · / »).
      title:
        copy.title ??
        (screen.url === '/' ? `${categoryLabel('screen', screen.family)} · /` : screen.url),
      summary: copy.summary ?? '',
      rules: [],
      a11y: null,
      aliases: [],
      related: [],
      path: file,
      files: [file],
      import: null,
      specifiers: [],
      exports: [...module.exports].sort(),
      props: module.props.map((prop) => ({ ...prop, file })),
      tokens: [...new Set(module.tokens)].sort(),
      // Pas de bundle : un `page.tsx` tire Next, les alias `@/…` et les
      // actions serveur. La mesure honnête est la taille de la source.
      weight: { js: Buffer.byteLength(source), css: measureCss(abs, source) },
      usages: countUsages(abs),
      source: {
        path: file,
        startLine: 1,
        endLine,
        sha256: sha256(lines.slice(0, endLine).join('\n')),
      },
      examples: [],
      route: screen.url,
    };
  });

  return { entries, empty, total: SCREEN_FAMILIES.length };
}

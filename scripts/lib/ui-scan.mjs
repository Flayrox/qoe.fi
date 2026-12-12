// =====================================================================
// 🔎 ui-scan.mjs — une seule vérité sur « combien de dette UI »
// =====================================================================
// 📖 Module partagé par `ui-catalog.mjs` (inventaire) et `ui-audit.mjs`
//    (plafonds de dette). Les deux DOIVENT compter la même chose : si
//    l'inventaire dit 735 boutons et l'audit dit 741, plus personne ne
//    croit aux chiffres et le garde-fou est mort.
//
// 🎯 Aucune dépendance : node:fs uniquement, pas de glob, pas d'AST.
//    Les motifs ci-dessous sont volontairement grossiers — ils mesurent
//    une tendance, pas une sémantique. Un faux positif coûte une ligne ;
//    un faux négatif coûte la crédibilité du ratchet.
// =====================================================================

import { readdirSync, statSync, existsSync, readFileSync } from 'node:fs';
import { join, relative, basename, extname, dirname, resolve as resolvePath } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');

// ─── Lecture / parcours ──────────────────────────────────────────────
export const read = (file) => readFileSync(file, 'utf8');

/**
 * Dossiers qu'on ne scanne jamais : tests, vendor, builds, dépendances,
 * et le natif mobile (Pods/Xcode : des dizaines de milliers de fichiers,
 * et des liens symboliques cassés qui font échouer le parcours).
 */
export const SKIP_DIR =
  /(__tests__|vendor|node_modules|\.next|dist|\.turbo|Pods|ios|android|\.xcworkspace|\.xcodeproj)/;

/**
 * Fichiers qu'on ne scanne jamais : tests, types, barrels, et le contrat
 * partagé (`contract.ts` n'est pas un composant, il ne doit pas apparaître
 * dans l'inventaire comme une primitive à 0 usage).
 */
export const SKIP_FILE = /(\.test\.|\.spec\.|\.d\.ts$|^index\.tsx?$|^contract\.tsx?$)/;

export function walk(dir, acc = [], { skipLab = false } = {}) {
  if (!existsSync(dir)) return acc;
  for (const entry of readdirSync(dir)) {
    if (SKIP_DIR.test(entry)) continue;
    const full = join(dir, entry);
    if (skipLab && relative(ROOT, full).includes('src/app/dev')) continue;
    let st;
    // Un lien symbolique cassé (Pods, monorepo partagé) ne doit pas tuer
    // l'audit : on l'ignore et on continue.
    try {
      st = statSync(full);
    } catch {
      continue;
    }
    if (st.isDirectory()) walk(full, acc, { skipLab });
    else if (['.tsx', '.ts'].includes(extname(entry)) && !SKIP_FILE.test(entry)) acc.push(full);
  }
  return acc;
}

/** Nombre de lignes d'un fichier (métrique de volume, pas de qualité). */
export const linesOf = (file) => read(file).split('\n').length;

// ─── Parsing d'imports (volontairement simple, pas d'AST) ────────────
/** Extrait `{ spec, names }` de chaque import statique d'un fichier. */
export function importsOf(code) {
  const out = [];
  const re = /import\s+(?:type\s+)?(?:\{([^}]*)\}|(\w+))?\s*from\s*'([^']+)'/gs;
  for (const match of code.matchAll(re)) {
    out.push({
      spec: match[3],
      names: (match[1] ?? '')
        .split(',')
        .map(
          (part) =>
            part
              .trim()
              .replace(/^type\s+/, '')
              .split(/\s+as\s+/)[0]
        )
        .filter(Boolean),
    });
  }
  return out;
}

/** Noms exportés publiquement par un fichier (pour résoudre `import { X } from '@qoe/ui'`). */
export function exportedNames(file) {
  const code = read(file);
  const names = new Set();
  for (const m of code.matchAll(/export (?:function|const|class) (\w+)/g)) names.add(m[1]);
  for (const m of code.matchAll(/export \{([^}]+)\}/g)) {
    for (const part of m[1].split(',')) {
      const name = part
        .trim()
        .split(/\s+as\s+/)
        .pop();
      if (name) names.add(name);
    }
  }
  return names;
}

// ─── Correspondance point d'entrée ↔ module ──────────────────────────
// `@qoe/ui/toast` -> `toast`, pour attribuer un usage au bon module.
const packageExports = JSON.parse(read(join(ROOT, 'packages/ui/package.json'))).exports;

const BARREL = 'packages/ui/src/index.ts';

/**
 * Résolution `specifier → fichier réel`.
 *
 * Compter les usages par nom de fichier ne marche pas : `src/ui/button.tsx`
 * (hérité) et `src/primitives/button/button.tsx` (contrat) s'appellent tous
 * les deux `button`. On résout donc chaque import vers le fichier qu'il
 * charge vraiment, y compris pour les exports à joker (`./ui/*`).
 */
const EXACT_SPECS = new Map();
const WILDCARD_SPECS = [];
for (const [key, target] of Object.entries(packageExports)) {
  // Les cibles du `exports` sont relatives au package (`src/...`), pas au
  // dépôt.
  const clean = 'packages/ui/' + String(target).replace(/^\.\//, '');
  if (key.includes('*')) {
    // `key` vaut `./ui/*` : on retire le `.` de tête (comme pour les clés
    // exactes) avant de composer le specifier, sinon le préfixe devient
    // `@qoe/ui./ui/` et ne matche aucun import réel.
    WILDCARD_SPECS.push({
      specPrefix: '@qoe/ui' + key.slice(1).replace('*', ''),
      targetPrefix: clean.replace(/\*$/, ''),
    });
  } else {
    EXACT_SPECS.set('@qoe/ui' + key.slice(1), clean);
  }
}

const CANDIDATE_SUFFIXES = ['.tsx', '.ts', '/index.tsx', '/index.ts'];

/** Chemin du fichier chargé par `spec`, ou `null` si le spec n'est pas à nous. */
export function resolveSpec(spec) {
  const exact = EXACT_SPECS.get(spec);
  if (exact) return exact;

  for (const { specPrefix, targetPrefix } of WILDCARD_SPECS) {
    if (!spec.startsWith(specPrefix)) continue;
    const rest = spec.slice(specPrefix.length);
    for (const suffix of CANDIDATE_SUFFIXES) {
      const candidate = `${targetPrefix}${rest}${suffix}`;
      if (existsSync(join(ROOT, candidate))) return candidate;
    }
  }
  return null;
}

// ─── Sources applicatives (le produit, hors lab) ─────────────────────
export const APP_DIRS = [
  'apps/studio/src',
  'apps/core/src',
  'apps/tenants/src',
  'apps/hi/src',
  'apps/admin/src',
];

/**
 * Sources des apps, avec imports déjà parsés et lab exclu (on ne se mesure
 * pas nous-mêmes).
 *
 * Le parcours est paresseux : plusieurs tests importent ce module pour une
 * seule fonction pure (`stripComments`) et n'ont pas à payer un scan complet
 * du dépôt. Sur un poste à IO lente (Google Drive/FileProvider), ce scan à
 * l'import faisait expirer le test avant même son premier `assert`.
 */
let appSourcesCache;
export function getAppSources() {
  appSourcesCache ??= APP_DIRS.flatMap((dir) => walk(join(ROOT, dir)))
    .map((file) => {
      const code = read(file);
      return { path: relative(ROOT, file), code, imports: importsOf(code) };
    })
    .filter((source) => !source.path.includes('/src/app/dev/'));
  return appSourcesCache;
}

/**
 * Sources des templates partagés (`packages/ui/src/templates/**`).
 *
 * Elles sont livrées aux lecteurs via `@qoe/ui/templates` (apps/tenants,
 * apps/studio) : une primitive importée par un template est donc utilisée en
 * production, même si aucune app ne l'importe directement. Sans ces sources,
 * `CraftSidebarDrawer` était compté « jamais importé » alors qu'il compose
 * `MinimalCraftShell`, monté par `TenantPageShell`.
 */
let templateSourcesCache;
function getTemplateSources() {
  templateSourcesCache ??= walk(join(ROOT, 'packages/ui/src/templates')).map((file) => {
    const code = read(file);
    return { path: relative(ROOT, file), code, imports: importsOf(code) };
  });
  return templateSourcesCache;
}

/**
 * Sources internes de `packages/ui` (hors tests et barrels, cf. `SKIP_FILE`).
 *
 * Une primitive composée par le design system lui-même est **utilisée** :
 * `TextParser` est monté par `social/ThoughtBody.tsx`, `hover-card` par
 * `social/ProfileHoverCard.tsx`, `time-picker-utils` par `time-picker-input`.
 * Les ignorer faisait passer des briques centrales pour des fichiers morts.
 */
let internalSourcesCache;
function getInternalSources() {
  internalSourcesCache ??= walk(join(ROOT, 'packages/ui/src')).map((file) => {
    const code = read(file);
    return { path: relative(ROOT, file), code, imports: importsOf(code) };
  });
  return internalSourcesCache;
}

/**
 * Composants partagés hors primitives : un `<button>` brut y est de la
 * dette. Les primitives elles-mêmes (Button, IconButton…) sont l'endroit
 * où le `<button>` est légitime ; les exclure évite de compter le contrat
 * comme une violation de lui-même.
 */
export function getSharedSources() {
  return getInternalSources().filter(
    (source) => !source.path.includes('/primitives/') && !source.path.includes('/devtools/')
  );
}

/** Résout un import relatif (`'../../../ui/button'`) vers un fichier du dépôt. */
function resolveRelativeSpec(spec, fromFile) {
  if (!spec.startsWith('.')) return null;
  const base = resolvePath(ROOT, dirname(fromFile), spec);
  for (const suffix of CANDIDATE_SUFFIXES) {
    const candidate = base + suffix;
    if (existsSync(candidate)) return relative(ROOT, candidate);
  }
  return null;
}

/** Toutes les sources du repo (apps + packages), pour les fuites de moteur. */
export function repoSources() {
  return [...walk(join(ROOT, 'apps')), ...walk(join(ROOT, 'packages'))].map((file) => {
    const code = read(file);
    return { path: relative(ROOT, file), code };
  });
}

/**
 * Cible d'un fichier qui ne fait que ré-exporter un autre module.
 *
 * `packages/ui/src/ui/input.tsx` n'est que `export { Input, … } from
 * '../primitives/input/input'` : c'est une façade historique, pas une
 * primitive. Compter ses usages à part faisait apparaître `input` comme
 * « jamais importé » dès qu'une app passait par le point d'entrée canonique
 * (`@qoe/ui/input`), alors que le composant était chargé plus que jamais.
 */
function reexportTarget(moduleFile) {
  const code = read(moduleFile);
  if (/export\s+(?:default\s+)?(?:function|const|class|let|var)\s/.test(code)) return null;
  const specs = [
    ...code.matchAll(/export\s+(?:\*(?:\s+as\s+\w+)?|\{[^}]*\})\s*from\s*'([^']+)'/gs),
  ].map((m) => m[1]);
  if (specs.length !== 1) return null;
  const target = resolveRelativeSpec(specs[0], moduleFile);
  return target && target !== relative(ROOT, moduleFile) ? target : null;
}

/**
 * Combien de fichiers d'app importent réellement ce module partagé.
 * C'est la seule mesure honnête de « est-ce qu'on s'en sert » : elle se
 * calcule depuis le code, elle ne se déclare pas.
 */
// Le catalogue demande les usages des 86 primitives, puis `unusedPrimitives()`
// les redemande : sans ce mémo, le design system était analysé deux fois par
// `ui:catalog` (mesuré le 2026-12-08). Un run lit un disque immobile, donc le
// résultat d'un fichier ne peut pas changer entre deux appels.
const usageCache = new Map();

export function countUsages(moduleFile) {
  const cacheKey = relative(ROOT, moduleFile);
  const cached = usageCache.get(cacheKey);
  if (cached !== undefined) return cached;

  // Une façade de ré-export compte comme sa cible : deux chemins, un module.
  const rel = reexportTarget(moduleFile) ?? relative(ROOT, moduleFile);
  const names = exportedNames(moduleFile);
  const self = relative(ROOT, moduleFile);

  /** Une façade `export … from '<spec>'` charge le module : c'est un usage. */
  const reexports = (code) =>
    [...code.matchAll(/export\s+(?:\*(?:\s+as\s+\w+)?|\{[^}]*\})\s*from\s*'([^']+)'/gs)].map(
      (match) => match[1]
    );

  const importsIt = (source, spec) => {
    const target = resolveSpec(spec) ?? resolveRelativeSpec(spec, source.path);
    // Import ciblé (`@qoe/ui/input`, `@qoe/ui/ui/input`) : c'est le fichier
    // réellement chargé qui marque l'usage.
    if (target && target !== BARREL) return target === rel;
    return false;
  };

  const count = [...getAppSources(), ...getTemplateSources(), ...getInternalSources()]
    .filter((source) => source.path !== self)
    .filter((source) => {
      if (reexports(source.code).some((spec) => importsIt(source, spec))) return true;
      return source.imports.some(({ spec, names: imported }) => {
        if (importsIt(source, spec)) return true;
        // Import par le barrel (`import { X } from '@qoe/ui'`) : on retombe sur
        // les noms exportés, faute de pouvoir attribuer autrement.
        const target = resolveSpec(spec) ?? resolveRelativeSpec(spec, source.path);
        if (target === BARREL || spec === '@qoe/ui')
          return imported.some((name) => names.has(name));
        return false;
      });
    }).length;

  usageCache.set(cacheKey, count);
  return count;
}

// ─── Mesures de dette ────────────────────────────────────────────────
// ⚠️ Piège : un RegExp portant le drapeau `g` est *stateful*. Réutiliser
// `re.test()` sur N fichiers fait avancer `lastIndex` et sous-compte
// silencieusement (mesuré : 125 au lieu de 142 fichiers). On retire donc
// systématiquement le drapeau `g` pour les tests d'existence.
const countFilesMatching = (sources, pattern) => {
  const stateless = new RegExp(pattern.source, pattern.flags.replace('g', ''));
  return sources.filter((s) => stateless.test(s.code)).length;
};
const countAllMatching = (sources, pattern) =>
  sources.reduce((sum, s) => sum + (s.code.match(pattern)?.length ?? 0), 0);

/**
 * Primitives réinventées : un composant local qui porte le nom d'une primitive
 * **sans importer** celle du design system.
 *
 * ⚠️ Le suffixe seul ne suffit pas : `PromptDialog` compose `@qoe/ui/dialog`
 * (même famille, autre contrat) — c'est une composition, pas une réinvention,
 * et la compter comme dette poussait à renommer une bonne abstraction.
 */
const PRIMITIVE_FAMILY = {
  Button: 'button',
  Card: 'card',
  Modal: 'dialog',
  Select: 'select',
  Input: 'input',
  Menu: 'menu',
  Dialog: 'dialog',
  Popover: 'popover',
};

// ⚠️ Nom **exact** : `ComposerModal`, `ThoughtCard` ou `GlobalCommandMenu` sont
// des composants métier, pas des copies de primitive. Le suffixe seul les
// comptait comme dette alors qu'ils importent le contrat (`Dialog`, `CmdK*`).
const LOCAL_PRIMITIVE =
  /export (?:default )?function (Button|Card|Modal|Select|Input|Menu|Dialog|Popover)\s*[(<]/g;

/** Le contrat est-il importé, par n'importe laquelle de ses portes ? */
function importsFamily(code, family, symbol) {
  if (new RegExp(`from '@qoe/ui/(?:ui/)?${family}'`).test(code)) return true;
  // Barrel : `import { Card, Dialog } from '@qoe/ui'` charge la primitive.
  return new RegExp(`import\\s*\\{[^}]*\\b${symbol}\\b[^}]*\\}\\s*from\\s*'@qoe/ui'`, 's').test(
    code
  );
}

function countLocalPrimitives(sources) {
  return sources.filter((source) =>
    [...source.code.matchAll(LOCAL_PRIMITIVE)].some(
      (match) => !importsFamily(source.code, PRIMITIVE_FAMILY[match[1]], match[1])
    )
  ).length;
}

/**
 * Espacements de densité recopiés dans un contrôle `size="auto"`.
 *
 * Après la migration `size="auto"`, chaque écran reportait à la main le
 * `gap-*`/`px-*` (et `py-*` pour une zone de texte) d'une densité : changer
 * l'espacement de `md` dans le contrat ne touchait plus ces écrans. La prop
 * `spacing` existe pour ça ; ce compteur interdit d'y revenir. Il mesure les
 * occurrences, pas les fichiers : recopier un tuple dans un deuxième bouton
 * du même écran est une deuxième dette.
 */
// Les tuples sont lus dans `contract.ts`, jamais recopiés : si l'échelle
// change, le garde suit au lieu de devenir aveugle (ou de crier sur du code
// intact). Un contrat illisible échoue bruyamment plutôt que de mesurer 0.
const SPACING_FAMILIES = {
  Button: 'CONTROL_SPACING',
  Input: 'FIELD_SPACING',
  Textarea: 'TEXTAREA_SPACING',
};

function readSpacingTuples() {
  const contract = read(join(ROOT, 'packages/ui/src/primitives/contract.ts'));
  const tuples = {};
  for (const [family, constant] of Object.entries(SPACING_FAMILIES)) {
    const block = contract.match(
      new RegExp(`export const ${constant}[^=]*= \\{([\\s\\S]*?)\\n\\}`)
    )?.[1];
    const steps = [...(block ?? '').matchAll(/^\s*\w+:\s*'([^']+)',?$/gm)].map((match) =>
      match[1].split(/\s+/).filter(Boolean)
    );
    // Les quatre pas, pas « au moins un » : un commentaire en fin de ligne
    // ou un reformatage qui mange un pas rendrait le garde aveugle en
    // silence au lieu d'échouer.
    if (steps.length !== 4) {
      throw new Error(
        `ui-scan: ${constant} — 4 pas attendus dans contract.ts, ${steps.length} lus`
      );
    }
    tuples[family] = steps;
  }
  return tuples;
}

const COPIED_SPACING = readSpacingTuples();

function countCopiedControlSpacing(sources) {
  let count = 0;
  for (const source of sources) {
    const code = source.code;
    const re = /size="auto"/g;
    let match;
    while ((match = re.exec(code))) {
      const start = code.lastIndexOf('<', match.index);
      const name = (code.slice(start, match.index).match(/^<([A-Za-z][\w.]*)/) ?? [])[1];
      const family = /Textarea/.test(name ?? '')
        ? 'Textarea'
        : /Input/.test(name ?? '')
          ? 'Input'
          : 'Button';
      let depth = 0;
      let end = match.index;
      for (let i = match.index; i < code.length; i++) {
        const char = code[i];
        if (char === '{') depth++;
        else if (char === '}') depth--;
        else if (char === '>' && depth === 0) {
          end = i;
          break;
        }
      }
      const body = code.slice(start, end + 1);
      const classes = [...body.matchAll(/className=(?:"([^"]*)"|\{`([^`]*)`\}|\{([^}]*)\})/gs)]
        .map((m) => m[1] ?? m[2] ?? m[3] ?? '')
        .join(' ');
      const tokens = new Set(classes.split(/[\s'"`${}()\[\],;:?&|=+*/<>]+/));
      if (COPIED_SPACING[family].some((tuple) => tuple.every((token) => tokens.has(token)))) {
        count++;
      }
    }
  }
  return count;
}

// ─── Dette hors budget historique ───────────────────────────────────
// Ces compteurs couvrent ce que les métriques d'origine ne voyaient pas :
// un contrôle `auto` sans `spacing`, les `!` qui neutralisent une primitive,
// la typographie recopiée en px, la palette brute, les couches `z-*`
// littérales et les cibles cliquables non clavier.
//
// ⚠️ Ils mesurent les apps **et** les composants partagés hors primitives
// (`getSharedSources`) : une régression dans `packages/ui/src/social/**`
// échappait entièrement au ratchet, qui ne lisait que `apps/*/src`.

/** Corps de la balise qui contient `index` (attribut), accolades équilibrées. */
function tagAt(code, index) {
  const start = code.lastIndexOf('<', index);
  if (start < 0) return null;
  const name = (code.slice(start, index).match(/^<([A-Za-z][\w.]*)/) ?? [])[1] ?? '';
  let depth = 0;
  let end = index;
  for (let i = index; i < code.length; i++) {
    const char = code[i];
    if (char === '{') depth++;
    else if (char === '}') depth--;
    else if (char === '>' && depth === 0) {
      end = i;
      break;
    }
  }
  return { start, end, name, body: code.slice(start, end + 1) };
}

/** Apps + composants partagés, commentaires retirés (un exemple cité n'est pas un usage). */
function getDebtSources(appSources) {
  return [...appSources, ...getSharedSources()].map((source) => ({
    ...source,
    code: stripComments(source.code),
  }));
}

/**
 * Contrôles `size="auto"` sans `spacing` : leur padding et leur gouttière
 * viennent donc du point d'appel, pas du contrat. C'est le reliquat nommé
 * (166 au 2026-12-06) — sans ce compteur, il pouvait grossir en silence.
 */
function countAutoWithoutSpacing(sources) {
  let count = 0;
  for (const source of sources) {
    const re = /size=(?:"auto"|\{\s*['"]auto['"]\s*\})/g;
    let match;
    while ((match = re.exec(source.code))) {
      const tag = tagAt(source.code, match.index);
      if (!tag || /\bspacing=/.test(tag.body)) continue;
      count++;
    }
  }
  return count;
}

/**
 * Contrôles qui déclarent une raison de ne pas prendre de padding.
 *
 * `flush` (posé sur une bordure), `inset` (padding asymétrique venu d'une
 * classe) et `free` (forme libre) sont des décisions légitimes, mais chacune
 * est aussi une sortie de secours facile : sans plafond, tout nouveau
 * contrôle `auto` pourrait l'écrire et `autoWithoutSpacing` resterait à 0 sans
 * qu'aucune densité ne soit décidée.
 *
 * Trois compteurs et non un : une poussée de `free` ne se cache plus dans un
 * total unique, et la raison lue dans le code dit l'intention du site.
 */
const SPACING_REASON = /spacing=(?:"(flush|inset|free)"|\{\s*['"](flush|inset|free)['"]\s*\})/g;

function countSpacingReasons(sources) {
  const counts = { spacingFlush: 0, spacingInset: 0, spacingFree: 0 };
  for (const source of sources) {
    const re = new RegExp(SPACING_REASON.source, 'g');
    let match;
    while ((match = re.exec(source.code))) {
      if (!tagAt(source.code, match.index)) continue;
      const reason = match[1] ?? match[2];
      counts[`spacing${reason[0].toUpperCase()}${reason.slice(1)}`]++;
    }
  }
  return counts;
}

/**
 * Utilitaires `!important` (syntaxe suffixe de Tailwind v4). Sur un contrôle
 * `size="auto"`, `h-auto!`, `text-xs!`, `font-semibold!` ou
 * `whitespace-normal!` sont redondants : `buttonClasses('auto')` n'émet ni
 * hauteur, ni typographie, ni `nowrap`. Le `!` ne sert donc qu'à empêcher un
 * futur pas de densité de reprendre la main.
 */
// ⚠️ Un tiret est exigé dans le jeton. Sans lui, deux faux positifs étaient
// comptés : l'assertion TypeScript `post.repost!` (un `.` n'est pas une classe)
// et la prose `Basta!` dans une chaîne. Toutes les utilitaires réellement
// surchargées ici portent un tiret (`h-3!`, `size-4!`, `whitespace-normal!`) ;
// une classe sans tiret (`hidden!`) échapperait au compte, ce qui ne crée pas
// de dette silencieuse — seulement une mesure plus basse.
const IMPORTANT_UTILITY =
  /(?:^|[\s"'`])([a-zA-Z][a-zA-Z0-9:./%\[\]$-]*-[a-zA-Z0-9:./%\[\]$-]*!)(?=[\s"'`])/g;
const countImportantUtilities = (sources) =>
  sources.reduce((sum, s) => sum + (s.code.match(IMPORTANT_UTILITY)?.length ?? 0), 0);

/** Tailles de texte écrites en px (`text-[11px]`) : l'échelle typographique recopiée. */
const ARBITRARY_TEXT_SIZE = /text-\[\d+(?:\.\d+)?px\]/g;
const countArbitraryTextSizes = (sources) =>
  sources.reduce((sum, s) => sum + (s.code.match(ARBITRARY_TEXT_SIZE)?.length ?? 0), 0);

/** Couleurs de palette brutes : elles court-circuitent les tokens du thème. */
const PALETTE_CLASS =
  /\b(?:bg|text|border|border-[xytrbl]|ring|ring-offset|fill|stroke|from|via|to|divide|outline|shadow|decoration|caret|accent)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|white|black)(?:-\d{2,3})?\b/g;
const countPaletteClasses = (sources) =>
  sources.reduce((sum, s) => sum + (s.code.match(PALETTE_CLASS)?.length ?? 0), 0);

/** Couches `z-*` littérales : sans échelle, l'ordre d'empilement se décide au site. */
const Z_LITERAL = /\bz-(?:10|20|30|40|50)\b|\bz-\[[^\]]+\]/g;
const countHardcodedZIndex = (sources) =>
  sources.reduce((sum, s) => sum + (s.code.match(Z_LITERAL)?.length ?? 0), 0);

/** `<div onClick>` sans rôle : une cible de clic invisible au clavier. */
function countClickableDivs(sources) {
  let count = 0;
  for (const source of sources) {
    const re = /<div\b/g;
    let match;
    while ((match = re.exec(source.code))) {
      const tag = tagAt(source.code, match.index);
      if (tag && /\bonClick=/.test(tag.body) && !/\brole=/.test(tag.body)) count++;
    }
  }
  return count;
}

/** Verrou de scroll écrit à la main : le dialogue partagé le fait déjà. */
const MANUAL_SCROLL_LOCK = /document\.body\.style\.overflow/g;
const countManualScrollLock = (sources) =>
  sources.reduce((sum, s) => sum + (s.code.match(MANUAL_SCROLL_LOCK)?.length ?? 0), 0);

/**
 * Dette « HTML brut » : du markup qui réimplémente une primitive.
 *
 * On mesure les occurrences ET les fichiers : une baisse de fichiers avec
 * une hausse d'occurrences (une page qui empile 30 `<button>`) doit être
 * visible, sinon on optimise la mauvaise métrique.
 */
export function measure(rawSources) {
  const sources = rawSources ?? getAppSources();
  const debt = getDebtSources(sources);
  return {
    rawButtons: countAllMatching(sources, /<button/g),
    rawButtonFiles: countFilesMatching(sources, /<button/g),
    // Un lien-bouton se déclare avec `<Button asChild>` ; importer les
    // classes brutes depuis un écran, c'est réimplémenter le bouton local.
    buttonClassFiles: countFilesMatching(sources, /buttonClasses\s*\(/),
    rawInputs: countAllMatching(sources, /<input\b/g),
    rawInputFiles: countFilesMatching(sources, /<input\b/g),
    rawSelects: countAllMatching(sources, /<select\b/g),
    rawSelectFiles: countFilesMatching(sources, /<select\b/g),
    rawTables: countAllMatching(sources, /<table\b/g),
    rawTableFiles: countFilesMatching(sources, /<table\b/g),
    // Un overlay fait main = un piège à focus, un piège à scroll, un piège à Esc.
    handRolledOverlays: countFilesMatching(sources, /fixed inset-0/),
    localPrimitives: countLocalPrimitives(sources),
    // Surcharges !important qui détournent une primitive (@qoe/ui/button, etc.)
    importantOverrideFiles: countFilesMatching(
      sources,
      /(?:h-auto|leading-\[inherit\]|\[font-size:inherit\]|\[font-weight:inherit\])!/
    ),
    copiedControlSpacing: countCopiedControlSpacing(sources),
    autoWithoutSpacing: countAutoWithoutSpacing(debt),
    ...countSpacingReasons(debt),
    importantUtilities: countImportantUtilities(debt),
    arbitraryTextSizes: countArbitraryTextSizes(debt),
    paletteClasses: countPaletteClasses(debt),
    hardcodedZIndex: countHardcodedZIndex(debt),
    clickableDivs: countClickableDivs(debt),
    manualScrollLock: countManualScrollLock(debt),
  };
}

/**
 * Retire les commentaires d'un source, sans toucher aux chaînes.
 *
 * Un `<button>` cité dans un commentaire n'est pas un bouton rendu ; à
 * l'inverse, une chaîne qui contient `//` (une URL, par exemple) ne doit pas
 * couper la fin de la ligne. Le scan reste volontairement textuel : ce
 * mini-lexeur suffit pour les commentaires `//` (même en fin de ligne) et
 * `/* … *\/`, et il préserve les échappements des chaînes.
 */
export function stripComments(code) {
  let out = '';
  let quote = null;

  for (let i = 0; i < code.length; i++) {
    const char = code[i];
    const next = code[i + 1];

    if (quote) {
      out += char;
      if (char === '\\') {
        const escaped = code[++i];
        if (escaped !== undefined) out += escaped;
      } else if (char === quote) {
        quote = null;
      }
      continue;
    }

    if (char === '"' || char === "'" || char === '`') {
      quote = char;
      out += char;
      continue;
    }

    if (char === '/' && next === '*') {
      i += 2;
      while (i < code.length && !(code[i] === '*' && code[i + 1] === '/')) i++;
      i++;
      continue;
    }

    // `https://` non quoté dans du JSX n'est pas un commentaire : sans ce
    // garde, la fin de la ligne (et un éventuel <button>) disparaîtrait.
    if (char === '/' && next === '/' && code.slice(i - 1, i + 2) === '://') {
      out += '//';
      i++;
      continue;
    }

    if (char === '/' && next === '/') {
      while (i < code.length && code[i] !== '\n') i++;
      out += '\n';
      continue;
    }

    out += char;
  }

  return out;
}

/** Dette HTML des composants partagés (hors primitives). */
export function measureShared() {
  const sources = getSharedSources().map((source) => ({
    ...source,
    code: stripComments(source.code),
  }));
  return {
    sharedRawButtons: countAllMatching(sources, /<button/g),
    sharedRawButtonFiles: countFilesMatching(sources, /<button/g),
  };
}

/**
 * Fuites de moteur : ce qui doit rester confiné à `packages/ui`.
 * Mesuré à part de la dette HTML, parce que la correction est différente
 * (on ne migre pas du markup, on retire une dépendance).
 */
export function measureEngine() {
  const sources = repoSources();
  return {
    baseUiImports: countFilesMatching(sources, /from '@base-ui\/react/),
    herouiImportsOutsideUi: sources.filter(
      (s) => !s.path.startsWith('packages/ui/') && /from '@heroui\//.test(s.code)
    ).length,
  };
}

/**
 * Primitives réellement mortes : fichiers du design system que **personne** ne
 * charge — ni une app, ni un template, ni le paquet lui-même. Doit décroître
 * vague après vague, jamais croître.
 *
 * ⚠️ Les **deux** couches comptent : `src/ui/` (héritage) et
 * `src/primitives/` (contrat). Ne mesurer que l'héritage affichait « 0 »
 * alors que neuf primitives du contrat n'étaient montées par aucun écran
 * (mesuré le 2026-12-08) — le ratchet félicitait un système que personne
 * n'utilisait.
 *
 * Le UI Lab ne compte pas : il rend chaque primitive par construction, donc
 * l'inclure rendrait le compteur toujours nul et le garde décoratif. Un
 * usage compté ici est un usage produit.
 */
export function unusedPrimitives() {
  const files = [
    ...walk(join(ROOT, 'packages/ui/src/ui')),
    ...walk(join(ROOT, 'packages/ui/src/primitives')),
  ];
  const unused = files.filter((file) => countUsages(file) === 0);
  return {
    total: files.length,
    unused: unused.length,
    files: unused.map((f) => relative(ROOT, f)),
  };
}

export { countFilesMatching, countAllMatching };

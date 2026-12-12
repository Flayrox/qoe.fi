// =====================================================================
// 🛡️ rules.mjs — les douze règles du « rien n'est inventé »
// =====================================================================
// 📖 Chaque règle prend un objet `pack` (ce que le scan a trouvé) et rend
//    des violations nommées. Aucune règle n'écrit de fichier : elles
//    mesurent. C'est `ui-pack.mjs` qui imprime, et plus tard qui refuse.
//
// 🎯 Une règle sans test qui échoue est un commentaire. Chaque V* a son
//    cas rouge dans `rules.test.mjs`.
//
// ⚠️ V6 (compilation des exemples) est déléguée à `pnpm typecheck` : ici on
//    vérifie seulement que chaque exemple existe et n'est pas vide.
// =====================================================================

import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';

import { isCategory } from './taxonomy.mjs';

export const RULES = [
  { id: 'V1', label: 'tout export a une entrée de pack' },
  { id: 'V2', label: "l'entrée exporte bien ce qu'elle annonce" },
  { id: 'V3', label: 'la catégorie existe dans la taxonomie' },
  { id: 'V4', label: 'une entrée stable a un exemple' },
  { id: 'V5', label: "l'exemple importe le spécifieur public" },
  { id: 'V6', label: "l'exemple existe et compile (typecheck délégué)" },
  { id: 'V7', label: 'un snippet affiché correspond au fichier (hash)' },
  { id: 'V8', label: 'aucun compte tapé dans la prose' },
  { id: 'V9', label: "l'import affiché existe dans les exports" },
  { id: 'V10', label: 'tout id cité existe' },
  { id: 'V11', label: 'le registre note le commit qui l’a produit' },
  { id: 'V12', label: 'en public : rien d’interne (apps, héritage, privé)' },
];

/**
 * Noms exportés d'un fichier TS/TSX. Volontairement grossier, comme
 * `ui-scan.mjs` : on mesure une surface TypeScript, on ne la compile pas.
 * Limite connue : `export const a = 1, b = 2` ne rend que `a`.
 */
export function parseExports(source) {
  const names = new Set();
  // `async` et `default` peuvent venir dans les deux ordres :
  // `export default async function Page` n'était pas reconnu, et V2
  // déclarait alors l'export absent d'un fichier qui le contient.
  const decl =
    /^export\s+(?:(?:async|default)\s+)*(?:const|let|var|function|class|type|interface|enum)\s+([A-Za-z_$][\w$]*)/gm;
  // `export type { … }` est une surface valide : sans ce préfixe, V2
  // déclarait absent un type ré-exporté (`CheckboxPrimitiveProps`).
  const braces = /^export\s+(?:type\s+)?\{([^}]*)\}/gm;
  for (const match of source.matchAll(decl)) names.add(match[1]);
  for (const match of source.matchAll(braces)) {
    for (const part of match[1].split(',')) {
      const name = part
        .trim()
        .split(/\s+as\s+/)
        .pop()
        ?.trim();
      if (name) names.add(name);
    }
  }
  return [...names];
}

export const snippetHash = (text) => createHash('sha256').update(text).digest('hex');

/** Vrai si le texte importe réellement le spécifieur (guillemets simples ou doubles). */
function importsFrom(source, specifier) {
  const escaped = specifier.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`from\\s+['"]${escaped}['"]`).test(source);
}

/** Vrai si le fichier importe `name` depuis `specifier` (barillet compris). */
function importsNameFrom(source, specifier, name) {
  const escaped = specifier.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`import\\s*\\{([^}]*)\\}\\s*from\\s*['"]${escaped}['"]`, 'g');
  for (const match of source.matchAll(pattern)) {
    const found = match[1].split(',').map((part) =>
      part
        .trim()
        .replace(/^type\s+/, '')
        .split(/\s+as\s+/)
        .pop()
    );
    if (found.includes(name)) return true;
  }
  return false;
}

const COUNT_IN_PROSE = /\b\d+\s+(composants?|usages?|tests?|primitives?|fiches?|blocs?|lignes?)\b/i;

const HEX40 = /^[0-9a-f]{40}$/;

/**
 * @param {object} pack
 * @param {Array<{id:string,path:string,exports?:string[],entryId?:string|null}>} pack.modules
 * @param {Array<object>} pack.entries
 * @param {string[]} pack.specifiers            clés d'`exports` du package
 * @param {Record<string,string>} pack.exampleFiles   id ou chemin → source du fichier hôte (V5, V6)
 * @param {Record<string,string>} [pack.exampleSnippets] id → extrait affiché (V12)
 * @param {Array<{slug:string,uiUsed?:string[]}>} pack.projects
 * @param {Array<{file:string,startLine:number,endLine:number,sha256:string}>} pack.snippets
 * @param {string[]} pack.prose                  textes libres à contrôler (V8)
 * @param {'internal'|'public'} pack.mode
 * @param {boolean} pack.privateManifest
 * @param {string} [pack.registrySha]
 * @param {string} [pack.headSha]
 */
export function runRules(pack) {
  const entries = pack.entries ?? [];
  const entryIds = new Set(entries.map((e) => e.id));
  const violations = [];
  const add = (rule, subject, message) => violations.push({ rule, subject, message });

  // V1 — un module exporté sans entrée est une fiche manquante.
  for (const mod of pack.modules ?? []) {
    if (!mod.entryId) add('V1', mod.id, 'module exporté sans entrée de pack');
  }

  for (const entry of entries) {
    // V2 — l'entrée ne peut pas annoncer un export qui n'existe pas.
    const declaredFiles = (entry.files ?? [entry.path]).filter(Boolean);
    const actual = declaredFiles
      .filter((file) => existsSync(file))
      .flatMap((file) => parseExports(readFileSync(file, 'utf8')));
    if (actual.length > 0) {
      for (const name of entry.exports ?? []) {
        if (!actual.includes(name))
          add('V2', entry.id, `export « ${name} » absent de ${entry.path}`);
      }
    }

    // V3 — catégorie dans l'enum, casse comprise.
    if (!isCategory(entry.kind, entry.category)) {
      add('V3', entry.id, `catégorie « ${entry.kind}/${entry.category} » inconnue`);
    }

    // V4 — une fiche stable sans exemple n'apprend rien.
    if (entry.status === 'stable' && (entry.examples ?? []).length === 0) {
      add('V4', entry.id, 'entrée stable sans exemple');
    }

    for (const exampleId of entry.examples ?? []) {
      const source = pack.exampleFiles?.[exampleId];
      // V6 — l'exemple doit exister (la compilation est celle de typecheck).
      if (source == null) {
        add('V6', entry.id, `exemple « ${exampleId} » introuvable`);
        continue;
      }
      // V5 — l'exemple passe par le même chemin qu'un client.
      const accepted = entry.specifiers?.length ? entry.specifiers : [entry.import].filter(Boolean);
      // Le barillet `@qoe/ui` reste un point d'entrée public : il compte s'il
      // importe le composant par son nom.
      const named = (entry.exports ?? [])
        .filter((name) => !name.endsWith('Props'))
        .some((name) => importsNameFrom(source, '@qoe/ui', name));
      if (
        accepted.length > 0 &&
        !accepted.some((specifier) => importsFrom(source, specifier)) &&
        !named
      ) {
        add('V5', entry.id, `exemple « ${exampleId} » n'importe pas ${accepted[0]}`);
      }
      // V12 — un exemple public ne peut pas tirer du code d'application.
      // On lit l'extrait affiché, pas le fichier hôte : un écran d'app qui
      // importe un voisin en relatif (`../`) reste un exemple valable quand
      // la région montrée ne contient aucun import interne.
      const shown = pack.exampleSnippets?.[exampleId] ?? source;
      if (pack.mode === 'public' && /from\s+['"](?:apps\/|\.\.\/)/.test(shown)) {
        add('V12', entry.id, `exemple « ${exampleId} » importe un chemin interne`);
      }
    }

    // V9 — on n'affiche pas un import que le paquet ne sert pas.
    if (entry.import && pack.specifiers && !pack.specifiers.includes(entry.import)) {
      add('V9', entry.id, `spécifieur « ${entry.import} » absent des exports`);
    }
  }

  // V7 — le code affiché est le fichier, pas une copie.
  for (const snippet of pack.snippets ?? []) {
    if (!existsSync(snippet.file)) {
      add('V7', snippet.file, 'fichier du snippet introuvable');
      continue;
    }
    const lines = readFileSync(snippet.file, 'utf8').split('\n');
    const region = lines.slice(snippet.startLine - 1, snippet.endLine).join('\n');
    if (snippetHash(region) !== snippet.sha256) {
      add(
        'V7',
        snippet.file,
        `hash du snippet différent (lignes ${snippet.startLine}-${snippet.endLine})`
      );
    }
  }

  // V8 — un compte tapé dérive ; il doit être une liaison de donnée.
  for (const text of pack.prose ?? []) {
    const match = COUNT_IN_PROSE.exec(text);
    if (match) add('V8', 'prose', `compte en dur : « ${match[0]} »`);
  }

  // V10 — pas de lien vers un id qui n'existe pas.
  for (const entry of entries) {
    for (const related of entry.related ?? []) {
      if (!entryIds.has(related)) add('V10', entry.id, `id lié inconnu : « ${related} »`);
    }
    for (const alias of entry.aliases ?? []) {
      if (entryIds.has(alias)) add('V10', entry.id, `alias « ${alias} » déjà pris par une entrée`);
    }
  }
  for (const project of pack.projects ?? []) {
    for (const id of project.uiUsed ?? []) {
      if (!entryIds.has(id)) add('V10', project.slug, `composant cité inconnu : « ${id} »`);
    }
  }

  // V11 — une page doit pouvoir dire « à jour au commit X ».
  if (pack.registrySha != null) {
    if (!HEX40.test(pack.registrySha)) add('V11', 'registre', 'sha de registre invalide');
    else if (pack.requireHead && pack.headSha && pack.registrySha !== pack.headSha) {
      add(
        'V11',
        'registre',
        `registre produit au ${pack.registrySha.slice(0, 8)}, HEAD ${pack.headSha.slice(0, 8)}`
      );
    }
  }

  // V12 — le mode public ne sert pas ce qu'on ne livre pas.
  if (pack.mode === 'public') {
    if (pack.privateManifest) add('V12', 'package.json', '`private: true` encore présent');
    for (const entry of entries) {
      if (entry.status === 'legacy' || /(^|\/)src\/ui\//.test(entry.path ?? '')) {
        add('V12', entry.id, 'module hérité dans un pack public');
      }
    }
  }

  const results = RULES.map(({ id, label }) => ({
    id,
    label,
    violations: violations.filter((v) => v.rule === id),
  }));

  return { ok: violations.length === 0, results, violations };
}

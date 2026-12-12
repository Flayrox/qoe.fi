// =====================================================================
// 🔬 inspect.mjs — ce que le code dit de lui-même
// =====================================================================
// 📖 Trois mesures, aucune liste écrite à la main :
//    - les exports et les props, lus par le parseur TypeScript (même
//      parseur que `tsc`, donc pas de regex sur des génériques) ;
//    - les tokens consommés (variables CSS + utilitaires du contrat) ;
//    - le poids JS réel, mesuré par esbuild, plus le CSS importé.
//
// 🎯 Pourquoi le parseur TypeScript et pas des expressions régulières :
//    `interface TabsProps extends Omit<AriaTabsProps, 'children'>` casse
//    toute regex naïve. L'AST ne se trompe pas sur les accolades.
//
// ⚠️ On ne type-check pas : `createSourceFile` lit la syntaxe. La preuve
//    de compilation reste `pnpm typecheck`.
// =====================================================================

import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { build } from 'esbuild';
import ts from 'typescript';

export const sha256 = (text) => createHash('sha256').update(text).digest('hex');

const EXPORT_MODIFIERS = new Set([ts.SyntaxKind.ExportKeyword, ts.SyntaxKind.DefaultKeyword]);

const hasExport = (node) =>
  node.modifiers?.some((modifier) => EXPORT_MODIFIERS.has(modifier.kind)) ?? false;

function membersOf(members, sourceFile) {
  return members
    .filter((member) => ts.isPropertySignature(member) || ts.isMethodSignature(member))
    .map((member) => ({
      name: member.name.getText(sourceFile),
      type: member.type ? member.type.getText(sourceFile) : '',
      optional: Boolean(member.questionToken),
    }));
}

/**
 * Surface d'un module : exports triés, props des interfaces `*Props`,
 * tokens consommés. Déterministe : deux appels rendent le même objet.
 */
export function parseModule(source, fileName = 'module.tsx') {
  const sourceFile = ts.createSourceFile(
    fileName,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX
  );

  const exports = new Set();
  const props = [];

  for (const node of sourceFile.statements) {
    if (ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node)) {
      if (!hasExport(node)) continue;
      const name = node.name.getText(sourceFile);
      exports.add(name);
      if (!name.endsWith('Props')) continue;

      const members = ts.isInterfaceDeclaration(node) ? membersOf(node.members, sourceFile) : [];
      const heritage = ts.isInterfaceDeclaration(node) ? (node.heritageClauses ?? []) : [];
      props.push({
        interface: name,
        extends: heritage.flatMap((clause) => clause.types.map((type) => type.getText(sourceFile))),
        members: ts.isTypeAliasDeclaration(node) ? [] : members,
        alias: ts.isTypeAliasDeclaration(node) ? node.type.getText(sourceFile) : null,
      });
      continue;
    }

    // Ré-export d'une route (`export { default } from '…'`) : le nom
    // exporté est `default`, et c'est bien une surface mesurée. Un
    // `ExportDeclaration` ne porte pas de modificateur : il se traite avant
    // le garde `hasExport`.
    if (ts.isExportDeclaration(node)) {
      const clause = node.exportClause;
      if (clause && ts.isNamedExports(clause)) {
        for (const element of clause.elements) exports.add(element.name.getText(sourceFile));
      } else if (clause && ts.isNamespaceExport(clause)) {
        exports.add('*');
      }
      continue;
    }

    if (ts.isExportAssignment(node)) {
      exports.add('default');
      continue;
    }

    if (!hasExport(node)) continue;

    if (ts.isFunctionDeclaration(node) && node.name) exports.add(node.name.getText(sourceFile));
    else if (ts.isClassDeclaration(node) && node.name) exports.add(node.name.getText(sourceFile));
    else if (ts.isVariableStatement(node)) {
      for (const declaration of node.declarationList.declarations) {
        if (ts.isIdentifier(declaration.name)) exports.add(declaration.name.getText(sourceFile));
      }
    }
  }

  return {
    exports: [...exports].sort(),
    props: props.sort((a, b) => a.interface.localeCompare(b.interface)),
    tokens: extractTokens(source),
  };
}

/**
 * Tokens consommés : variables CSS (`var(--x)`, `'--x'`) et utilitaires du
 * contrat (`type-control-*`, `z-*` sans chiffre). Volontairement étroit :
 * un token inventé dans un commentaire ne compte pas, un token utilisé oui.
 */
export function extractTokens(source) {
  const found = new Set();
  for (const match of source.matchAll(/--[a-z][a-z0-9-]{2,}/g)) found.add(match[0]);
  for (const match of source.matchAll(/\btype-(?:control|body|label|title)-[a-z0-9-]+/g)) {
    found.add(match[0]);
  }
  for (const match of source.matchAll(/\bz-[a-z][a-z0-9-]*/g)) found.add(match[0]);
  return [...found].sort();
}

/** CSS importés par le module (nos primitives n'en ont pas ; on mesure, on ne suppose pas). */
export function measureCss(file, source) {
  let bytes = 0;
  for (const match of source.matchAll(/(?:import\s+['"]|from\s+['"])([^'"]+\.css)['"]/g)) {
    const target = path.resolve(path.dirname(file), match[1]);
    if (existsSync(target)) bytes += readFileSync(target).byteLength;
  }
  return bytes;
}

/**
 * Poids JS minifié du module, dépendances externes exclues. C'est le coût
 * du code qu'on livre, pas celui de React.
 */
export async function measureJs(file, externals) {
  const result = await build({
    entryPoints: [file],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'browser',
    jsx: 'automatic',
    minify: true,
    external: externals,
    loader: { '.css': 'empty' },
    logLevel: 'silent',
  });
  return result.outputFiles.reduce((sum, output) => sum + output.contents.byteLength, 0);
}

/**
 * Premier usage réel du module dans les apps. Ce n'est pas un exemple
 * inventé : c'est du code de production, déjà compilé par `typecheck`.
 */
export function findUsage({ specifiers, names, sources, nameSpecifier = '@qoe/ui' }) {
  const wanted = (name) => names.includes(name);
  const candidates = [];

  for (const source of sources) {
    const hit = source.imports.find(
      (item) =>
        specifiers.includes(item.spec) ||
        // Un barillet compte seulement s'il importe le nom : sinon chaque
        // bloc du barillet hériterait du même compteur.
        (item.spec === nameSpecifier && (item.names ?? []).some(wanted))
    );
    if (hit) candidates.push({ source, deep: specifiers.includes(hit.spec) });
  }

  if (candidates.length === 0) return { usage: null, count: 0 };
  // Un import profond prouve le spécifieur public ; on le préfère.
  candidates.sort(
    (a, b) => Number(b.deep) - Number(a.deep) || a.source.path.localeCompare(b.source.path)
  );

  const { source } = candidates[0];
  const lines = source.code.split('\n');
  const needle = new RegExp(`<(${names.map(escapeRe).join('|')})\\b`);
  const tagIndex = lines.findIndex((line) => needle.test(line));
  const importIndex = lines.findIndex((line) => line.includes('@qoe/ui'));

  const anchor = tagIndex >= 0 ? tagIndex : importIndex >= 0 ? importIndex : 0;
  const startLine = Math.max(1, anchor - 1);
  const endLine = Math.min(lines.length, anchor + 7);

  const text = lines.slice(startLine - 1, endLine).join('\n');
  return {
    usage: { path: source.path, startLine, endLine, sha256: sha256(text), text },
    count: candidates.length,
  };
}

function escapeRe(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

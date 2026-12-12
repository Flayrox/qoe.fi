// =====================================================================
// 🧱 foundations.mjs — les fondations, lues dans leur source
// =====================================================================
// 📖 Deux entrées, aucune liste écrite à la main :
//    - `tokens.css` : chaque `--token: valeur;` est extrait tel quel,
//      puis rangé par famille selon son préfixe ou la nature de sa valeur ;
//    - `contract.ts` : types exportés (unions de littéraux), tables
//      `Record<Size, string>` et règles en une chaîne.
//
// 🎯 Ajouter un token dans le CSS le fait apparaître dans le registre, donc
//    sur la page, sans toucher au site. C'est la promesse de F3.
//
// ⚠️ Le classement par famille est une règle de préfixe, pas une liste de
//    noms : `--radius-*` est un rayon, `--shadow-*` une ombre, une valeur
//    qui ressemble à une couleur est une couleur. Un token inconnu tombe
//    dans `sizes` : il est affiché, jamais caché.
// =====================================================================

import { readFileSync } from 'node:fs';
import path from 'node:path';

import ts from 'typescript';

import { ROOT } from '../ui-scan.mjs';

const TOKENS_CSS = path.join(ROOT, 'packages/theme/src/styles/tokens.css');
const CONTRACT_TS = path.join(ROOT, 'packages/ui/src/primitives/contract.ts');

const COLOR_VALUE = /^(#[0-9a-f]{3,8}\b|rgba?\(|oklch\(|hsl\(|color\()/i;

/** Une primitive de palette porte ces préfixes ; le reste est un rôle. */
const PALETTE_NAME = /^--(zinc|vermillion|brand-vivid|danger|ok|neural|chart|qoe-|highlight)/;

/** Tokens d'une feuille CSS, dans l'ordre du fichier. */
export function parseTokens(css) {
  const raw = [];
  const seen = new Set();
  for (const match of css.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)) {
    if (seen.has(match[1])) continue;
    seen.add(match[1]);
    raw.push({ name: match[1], value: match[2].replace(/\s+/g, ' ').trim() });
  }

  const byName = new Map(raw.map((token) => [token.name, token.value]));
  return raw.map((token) => {
    const family = familyOf(token.name, token.value, byName);
    return {
      ...token,
      family,
      layer: family === 'colors' ? (PALETTE_NAME.test(token.name) ? 'palette' : 'semantic') : null,
      hint: hintOf(token.name),
    };
  });
}

/** Résout `var(--x)` en chaîne, avec un garde contre les cycles. */
function resolve(value, byName, depth = 0) {
  if (depth > 5) return value;
  const match = /^var\((--[a-z0-9-]+)(?:\s*,[^)]*)?\)$/.exec(value.trim());
  if (!match) return value;
  const next = byName.get(match[1]);
  return next ? resolve(next, byName, depth + 1) : value;
}

function familyOf(name, value, byName) {
  if (/^--radius/.test(name)) return 'radius';
  if (/^--shadow/.test(name)) return 'shadow';
  if (/^--control-h/.test(name)) return 'density';
  if (/^--layer/.test(name)) return 'layers';
  if (/^--(spring|ease|duration)/.test(name)) return 'motion';
  if (/^--(text|font|tracking|leading)/.test(name)) return 'type';
  if (COLOR_VALUE.test(resolve(value, byName))) return 'colors';
  return 'sizes';
}

/** Un token de typographie peut être une taille, une interligne ou une famille. */
function hintOf(name) {
  if (/^--font/.test(name)) return 'family';
  if (/-lh$/.test(name)) return 'line-height';
  if (/^--text/.test(name)) return 'size';
  return 'value';
}

function docOf(node) {
  const comments = ts.getJSDocCommentsAndTags(node);
  const text = comments
    .map((comment) => {
      if (typeof comment.comment === 'string') return comment.comment;
      return comment.comment ? comment.comment.map((part) => part.text ?? '').join('') : '';
    })
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
  return text || null;
}

function unionMembers(typeNode) {
  if (!typeNode) return [];
  if (!ts.isUnionTypeNode(typeNode)) return [];
  return typeNode.types
    .map((member) => (ts.isLiteralTypeNode(member) ? member.literal.text : null))
    .filter((member) => typeof member === 'string');
}

/** `x as const` décrit la même valeur : on regarde l'expression. */
function unwrap(node) {
  if (!node) return node;
  return ts.isAsExpression(node) ||
    ts.isParenthesizedExpression(node) ||
    ts.isSatisfiesExpression(node)
    ? unwrap(node.expression)
    : node;
}

function stringValue(node) {
  const value = unwrap(node);
  if (!value) return null;
  if (ts.isStringLiteral(value) || ts.isNoSubstitutionTemplateLiteral(value)) return value.text;
  // FOCUS_RING est deux littéraux concaténés : la règle reste une chaîne.
  if (ts.isBinaryExpression(value) && value.operatorToken.kind === ts.SyntaxKind.PlusToken) {
    const left = stringValue(value.left);
    const right = stringValue(value.right);
    return left !== null && right !== null ? left + right : null;
  }
  return null;
}

function recordValue(node) {
  const value = unwrap(node);
  if (!value || !ts.isObjectLiteralExpression(value)) return null;
  node = value;
  const rows = [];
  for (const property of node.properties) {
    if (!ts.isPropertyAssignment(property)) continue;
    const key = property.name.getText();
    const value = stringValue(property.initializer) ?? property.initializer.getText();
    rows.push({ key: key.replace(/^['"]|['"]$/g, ''), value });
  }
  return rows.length > 0 ? rows : null;
}

/** Types, tables et règles de `contract.ts`. */
export function parseContract(source) {
  const file = ts.createSourceFile(
    'contract.ts',
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );

  const types = [];
  const records = [];
  const rules = [];

  for (const node of file.statements) {
    const exported =
      node.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword) ?? false;
    if (!exported) continue;

    if (ts.isTypeAliasDeclaration(node)) {
      const members = unionMembers(node.type);
      if (members.length > 0) types.push({ name: node.name.text, doc: docOf(node), members });
      continue;
    }

    if (!ts.isVariableStatement(node)) continue;
    for (const declaration of node.declarationList.declarations) {
      if (!ts.isIdentifier(declaration.name)) continue;
      const name = declaration.name.text;
      const rows = recordValue(declaration.initializer);
      if (rows) {
        records.push({ name, doc: docOf(node), rows });
        continue;
      }
      const value = declaration.initializer ? stringValue(declaration.initializer) : null;
      if (value) rules.push({ name, doc: docOf(node), value });
    }
  }

  return { types, records, rules };
}

/** Les fondations complètes, prêtes pour le registre. */
export function readFoundations() {
  return {
    tokens: parseTokens(readFileSync(TOKENS_CSS, 'utf8')),
    contract: parseContract(readFileSync(CONTRACT_TS, 'utf8')),
  };
}

// =====================================================================
// 📚 verify-ci-doc.mjs — la doc des contrôles, générée et vérifiée
// =====================================================================
// 📖 La liste publiée dans `docs/CYBER-SECURITY.md` ne doit pas dériver du
//    plan réel. Ce module rend les deux blocs (contrôles exécutés et
//    hors-périmètre) depuis `ciPlan()` / `CI_OUT_OF_SCOPE`, les réécrit avec
//    `pnpm verify:ci:doc`, et audite la doc dans les deux sens :
//      - un contrôle du plan absent de la doc est signalé ;
//      - une ligne de doc qui n'existe plus dans le plan est signalée ;
//      - un nom divergent est signalé avec les deux noms.
//    Le plan reste la source unique, dans `verify-ci-coverage.mjs`.
// =====================================================================

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { CI_OUT_OF_SCOPE, ciPlan } from './verify-ci-coverage.mjs';

export const VERIFY_CI_DOC_PATH = 'docs/CYBER-SECURITY.md';

export const VERIFY_CI_DOC_MARKERS = {
  controlsStart: '<!-- verify-ci-controls:start -->',
  controlsEnd: '<!-- verify-ci-controls:end -->',
  outOfScopeStart: '<!-- verify-ci-out-of-scope:start -->',
  outOfScopeEnd: '<!-- verify-ci-out-of-scope:end -->',
};

function describeControl(control) {
  if (control.kind === 'turbo') return 'Turbo lint, typecheck, test (--summarize)';
  if (control.kind === 'govulncheck') return 'binaire govulncheck ./... (indisponible toléré)';
  const args = control.args?.length ? ` ${control.args.join(' ')}` : '';
  return `script ${control.script}${args}`;
}

/** Bloc complet (marqueurs compris) des contrôles exécutés. */
export function renderControlsBlock(plan = ciPlan()) {
  return [
    VERIFY_CI_DOC_MARKERS.controlsStart,
    '',
    '```text',
    `Contrôles exécutés (${plan.length}) — généré par pnpm verify:ci:doc ; ne pas éditer à la main.`,
    ...plan.map(
      (control, index) =>
        ` ${String(index + 1).padStart(2, ' ')}. ${control.name} — ${describeControl(control)}`
    ),
    '```',
    '',
    VERIFY_CI_DOC_MARKERS.controlsEnd,
  ].join('\n');
}

/** Bloc complet (marqueurs compris) des commandes CI hors périmètre. */
export function renderOutOfScopeBlock(entries = CI_OUT_OF_SCOPE) {
  return [
    VERIFY_CI_DOC_MARKERS.outOfScopeStart,
    '',
    '```text',
    `Hors périmètre (${entries.length}) — généré par pnpm verify:ci:doc ; ne pas éditer à la main.`,
    ...entries.map(
      (entry, index) => ` ${String(index + 1).padStart(2, ' ')}. ${entry.key} — ${entry.reason}`
    ),
    '```',
    '',
    VERIFY_CI_DOC_MARKERS.outOfScopeEnd,
  ].join('\n');
}

/** Extrait le bloc entre deux marqueurs, marqueurs compris ; null si absent. */
export function extractDocBlock(text, start, end) {
  const startIndex = text.indexOf(start);
  if (startIndex === -1) return null;
  const endIndex = text.indexOf(end, startIndex + start.length);
  if (endIndex === -1) return null;
  return text.slice(startIndex, endIndex + end.length);
}

/** Noms des lignes numérotées d'un bloc généré. */
export function parseDocNames(block = '') {
  return [...block.matchAll(/^\s*\d+\.\s+(\S+)/gm)].map((match) => match[1]);
}

function levenshtein(left, right) {
  const rows = Array.from({ length: left.length + 1 }, () => Array(right.length + 1).fill(0));
  for (let index = 0; index <= left.length; index++) rows[index][0] = index;
  for (let index = 0; index <= right.length; index++) rows[0][index] = index;

  for (let leftIndex = 1; leftIndex <= left.length; leftIndex++) {
    for (let rightIndex = 1; rightIndex <= right.length; rightIndex++) {
      rows[leftIndex][rightIndex] = Math.min(
        rows[leftIndex - 1][rightIndex] + 1,
        rows[leftIndex][rightIndex - 1] + 1,
        rows[leftIndex - 1][rightIndex - 1] +
          (left[leftIndex - 1] === right[rightIndex - 1] ? 0 : 1)
      );
    }
  }
  return rows[left.length][right.length];
}

function compareDocNames({ docNames, expectedNames, label, path, source }) {
  const errors = [];
  const docSet = new Set(docNames);
  const expectedSet = new Set(expectedNames);
  const missing = expectedNames.filter((name) => !docSet.has(name));
  const extra = docNames.filter((name) => !expectedSet.has(name));
  const pairedMissing = new Set();

  for (const extraName of extra) {
    let best = null;
    for (const missingName of missing) {
      if (pairedMissing.has(missingName)) continue;
      const distance = levenshtein(extraName, missingName);
      if (distance <= 3 && (!best || distance < best.distance)) {
        best = { missingName, distance };
      }
    }

    if (best) {
      pairedMissing.add(best.missingName);
      errors.push(
        `doc ${path} : nom divergent dans « ${label} » : la doc déclare « ${extraName} » alors que ${source} déclare « ${best.missingName} » (corriger ou régénérer avec pnpm verify:ci:doc)`
      );
    } else {
      errors.push(
        `doc ${path} : ligne obsolète « ${extraName} » dans « ${label} » (aucun contrôle de ce nom dans ${source} ; retirer ou régénérer avec pnpm verify:ci:doc)`
      );
    }
  }

  for (const missingName of missing) {
    if (pairedMissing.has(missingName)) continue;
    errors.push(
      `doc ${path} : contrôle « ${missingName} » absent de la section « ${label} » (régénérer avec pnpm verify:ci:doc)`
    );
  }

  const seen = new Set();
  for (const name of docNames) {
    if (seen.has(name)) {
      errors.push(`doc ${path} : contrôle « ${name} » dupliqué dans « ${label} »`);
    }
    seen.add(name);
  }

  return { errors, namesAlign: missing.length === 0 && extra.length === 0 };
}

/**
 * Audit de la doc contre le plan et le hors-périmètre. `path` sert seulement
 * aux messages ; l'appelant fournit le texte lu depuis ce fichier.
 */
export function auditVerifyCiDoc({
  text,
  path = VERIFY_CI_DOC_PATH,
  plan = ciPlan(),
  outOfScope = CI_OUT_OF_SCOPE,
} = {}) {
  const errors = [];

  const controlsBlock = extractDocBlock(
    text,
    VERIFY_CI_DOC_MARKERS.controlsStart,
    VERIFY_CI_DOC_MARKERS.controlsEnd
  );
  if (!controlsBlock) {
    errors.push(
      `doc ${path} : bloc « contrôles » introuvable (marqueurs ${VERIFY_CI_DOC_MARKERS.controlsStart} / ${VERIFY_CI_DOC_MARKERS.controlsEnd})`
    );
  } else {
    const comparison = compareDocNames({
      docNames: parseDocNames(controlsBlock),
      expectedNames: plan.map((control) => control.name),
      label: 'contrôles',
      path,
      source: 'ciPlan()',
    });
    errors.push(...comparison.errors);
    if (comparison.namesAlign && controlsBlock.trim() !== renderControlsBlock(plan).trim()) {
      errors.push(
        `doc ${path} : contenu de la section « contrôles » divergent de ciPlan() (ordre, compteur ou description modifié ; régénérer avec pnpm verify:ci:doc)`
      );
    }
  }

  const outBlock = extractDocBlock(
    text,
    VERIFY_CI_DOC_MARKERS.outOfScopeStart,
    VERIFY_CI_DOC_MARKERS.outOfScopeEnd
  );
  if (!outBlock) {
    errors.push(
      `doc ${path} : bloc « hors périmètre » introuvable (marqueurs ${VERIFY_CI_DOC_MARKERS.outOfScopeStart} / ${VERIFY_CI_DOC_MARKERS.outOfScopeEnd})`
    );
  } else {
    const comparison = compareDocNames({
      docNames: parseDocNames(outBlock),
      expectedNames: outOfScope.map((entry) => entry.key),
      label: 'hors périmètre',
      path,
      source: 'CI_OUT_OF_SCOPE',
    });
    errors.push(...comparison.errors);
    if (comparison.namesAlign && outBlock.trim() !== renderOutOfScopeBlock(outOfScope).trim()) {
      errors.push(
        `doc ${path} : contenu de la section « hors périmètre » divergent de CI_OUT_OF_SCOPE (ordre, compteur ou justification modifié ; régénérer avec pnpm verify:ci:doc)`
      );
    }
  }

  return { errors };
}

function replaceDocBlock(text, start, end, block) {
  const startIndex = text.indexOf(start);
  if (startIndex === -1) throw new Error(`marqueur absent : ${start}`);
  const endIndex = text.indexOf(end, startIndex + start.length);
  if (endIndex === -1) throw new Error(`marqueur absent : ${end}`);
  return `${text.slice(0, startIndex)}${block}${text.slice(endIndex + end.length)}`;
}

/** Réécrit les deux blocs depuis le plan ; conserve tout le reste du fichier. */
export function updateVerifyCiDoc(text, { plan = ciPlan(), outOfScope = CI_OUT_OF_SCOPE } = {}) {
  let next = replaceDocBlock(
    text,
    VERIFY_CI_DOC_MARKERS.controlsStart,
    VERIFY_CI_DOC_MARKERS.controlsEnd,
    renderControlsBlock(plan)
  );
  next = replaceDocBlock(
    next,
    VERIFY_CI_DOC_MARKERS.outOfScopeStart,
    VERIFY_CI_DOC_MARKERS.outOfScopeEnd,
    renderOutOfScopeBlock(outOfScope)
  );
  return next;
}

/** Lit la doc de vérification depuis la racine du dépôt. */
export function loadRepoVerifyCiDoc(root) {
  return readFileSync(join(root, VERIFY_CI_DOC_PATH), 'utf8');
}

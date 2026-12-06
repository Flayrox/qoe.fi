#!/usr/bin/env node
// =====================================================================
// 📚 sync-verify-ci-doc — réécrit la liste des contrôles dans la doc
// =====================================================================
//   pnpm verify:ci:doc          # met à jour docs/CYBER-SECURITY.md
//   pnpm verify:ci:doc --check  # vérifie sans écrire
//
// Le plan reste la source unique dans `scripts/lib/verify-ci-coverage.mjs`.
// Ce script ne touche qu'aux deux blocs délimités par les marqueurs
// `<!-- verify-ci-controls:* -->` et `<!-- verify-ci-out-of-scope:* -->`.
// =====================================================================

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { auditVerifyCiDoc, updateVerifyCiDoc, VERIFY_CI_DOC_PATH } from './lib/verify-ci-doc.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const path = join(root, VERIFY_CI_DOC_PATH);
const before = readFileSync(path, 'utf8');
const checkOnly = process.argv.includes('--check');

try {
  if (checkOnly) {
    const { errors } = auditVerifyCiDoc({ text: before, path: VERIFY_CI_DOC_PATH });
    if (errors.length > 0) {
      console.error(
        ['Doc de vérification non alignée :', ...errors.map((error) => `- ${error}`)].join('\n')
      );
      process.exitCode = 1;
    } else {
      console.log(`Doc de vérification alignée : ${VERIFY_CI_DOC_PATH}`);
    }
  } else {
    const after = updateVerifyCiDoc(before);
    if (after === before) {
      console.log(`Doc de vérification déjà alignée : ${VERIFY_CI_DOC_PATH}`);
    } else {
      writeFileSync(path, after);
      console.log(`Doc de vérification mise à jour : ${VERIFY_CI_DOC_PATH}`);
    }
  }
} catch (error) {
  console.error(
    `Doc de vérification non mise à jour : ${error instanceof Error ? error.message : String(error)}`
  );
  process.exitCode = 1;
}

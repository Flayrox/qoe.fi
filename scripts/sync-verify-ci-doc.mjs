#!/usr/bin/env node
// =====================================================================
// 📚 sync-verify-ci-doc — réécrit les listes de contrôles dans les docs
// =====================================================================
//   pnpm verify:ci:doc          # met à jour toutes les docs couvertes
//   pnpm verify:ci:doc --check  # vérifie sans écrire
//
// Le plan reste la source unique dans `scripts/lib/verify-ci-coverage.mjs`.
// Les docs et leurs marqueurs sont déclarés dans
// `scripts/lib/verify-ci-doc.mjs` (`VERIFY_CI_DOCS`).
// =====================================================================

import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  auditRepoVerifyCiDocs,
  updateRepoVerifyCiDocs,
  VERIFY_CI_DOCS,
} from './lib/verify-ci-doc.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const checkOnly = process.argv.includes('--check');
const labels = VERIFY_CI_DOCS.map((doc) => doc.path).join(', ');

try {
  if (checkOnly) {
    const errors = auditRepoVerifyCiDocs(root);
    if (errors.length > 0) {
      console.error(
        ['Docs de vérification non alignées :', ...errors.map((error) => `- ${error}`)].join('\n')
      );
      process.exitCode = 1;
    } else {
      console.log(`Docs de vérification alignées : ${labels}`);
    }
  } else {
    const changed = updateRepoVerifyCiDocs(root);
    if (changed.length > 0) {
      console.log(`Docs de vérification mis à jour : ${changed.join(', ')}`);
    } else {
      console.log(`Docs de vérification déjà alignés : ${labels}`);
    }
  }
} catch (error) {
  console.error(
    `Docs de vérification non mis à jour : ${error instanceof Error ? error.message : String(error)}`
  );
  process.exitCode = 1;
}

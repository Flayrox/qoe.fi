#!/usr/bin/env node
// =====================================================================
// 📦 ui-pack.mjs — génère et vérifie le registre du pack
// =====================================================================
// 📖 Un seul outil, trois modes :
//    - défaut      : rapport (mesure, ne modifie rien) ;
//    - --generate  : écrit `packages/ui/registry/index.json` ;
//    - --check     : régénère en mémoire et échoue si le fichier commité
//                    diverge ou si une règle casse (mode CI).
//
// 🎯 La génération ne déclare rien : elle inspecte. Les exports et les props
//    viennent du parseur TypeScript, le poids d'esbuild, les usages des apps
//    réelles. Le seul texte écrit à la main est `meta.json`, et il est du
//    JSON pur : il ne peut ni importer ni calculer.
//
// 🔧 Usage :
//    node scripts/ui-pack.mjs                  # rapport
//    node scripts/ui-pack.mjs --generate       # (ré)écrit le registre
//    node scripts/ui-pack.mjs --check          # garde CI
//    node scripts/ui-pack.mjs --check --registry /tmp/x.json
// =====================================================================

import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import path from 'node:path';

import { ROOT, read, walk } from './lib/ui-scan.mjs';
import { blockModuleFiles } from './lib/pack/blocks.mjs';
import { KINDS, SECTION_OF_KIND, categoriesOf, taxonomyIssues } from './lib/pack/taxonomy.mjs';
import { runRules } from './lib/pack/rules.mjs';
import {
  REGISTRY_PATH,
  SPECIFIERS,
  diffRegistry,
  generateRegistry,
  readRegistry,
  writeRegistry,
} from './lib/pack/generate.mjs';

const argv = process.argv.slice(2);
const MODE = argv.includes('--check')
  ? 'check'
  : argv.includes('--generate')
    ? 'generate'
    : 'report';
const registryFlag = argv.indexOf('--registry');
const REGISTRY_FILE = registryFlag >= 0 ? path.resolve(argv[registryFlag + 1]) : REGISTRY_PATH;
const MODE_PACK = process.env.QOE_PACK === 'public' ? 'public' : 'internal';
const PRIMITIVES = path.join(ROOT, 'packages/ui/src/primitives');

function headCommit() {
  try {
    return execFileSync('git', ['-c', 'core.fsmonitor=false', 'rev-parse', 'HEAD'], {
      cwd: ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return null;
  }
}

/**
 * Modules réels du dépôt, avec l'entrée qui les couvre. Un fichier absent
 * des `files` d'une entrée est une fiche manquante : c'est V1.
 */
function modulesOf(registry) {
  const owner = new Map();
  for (const entry of registry.entries) {
    for (const file of entry.files ?? [entry.path]) owner.set(file, entry.id);
  }

  const modules = [];
  for (const dir of readdirSync(PRIMITIVES, { withFileTypes: true })) {
    if (!dir.isDirectory() || dir.name === '__tests__') continue;
    for (const file of walk(path.join(PRIMITIVES, dir.name))) {
      if (!file.endsWith('.tsx')) continue;
      const rel = path.relative(ROOT, file).split(path.sep).join('/');
      modules.push({ id: dir.name, path: rel, entryId: owner.get(rel) ?? null });
    }
  }
  // Un fichier de bloc est un module exporté : sans entrée, c'est V1.
  for (const file of blockModuleFiles()) {
    const rel = path.relative(ROOT, file).split(path.sep).join('/');
    modules.push({ id: path.basename(file, '.tsx'), path: rel, entryId: owner.get(rel) ?? null });
  }
  return modules;
}

function packOf(registry) {
  const exampleFiles = {};
  // Le fichier hôte sert à V5 (l'import public est en tête de fichier) ;
  // l'extrait affiché sert à V12 (c'est ce que le public voit).
  const exampleSnippets = {};
  for (const entry of registry.entries) {
    for (const example of entry.examples) {
      exampleFiles[example.id] = read(path.join(ROOT, example.path));
      exampleSnippets[example.id] = example.text;
    }
  }

  return {
    mode: MODE_PACK,
    privateManifest: JSON.parse(read(path.join(ROOT, 'packages/ui/package.json'))).private === true,
    modules: modulesOf(registry),
    // Le registre porte des exemples complets ; les règles attendent des ids
    // et un index `exampleFiles`.
    entries: registry.entries.map((entry) => ({
      ...entry,
      examples: entry.examples.map((example) => example.id),
    })),
    specifiers: SPECIFIERS,
    exampleFiles,
    exampleSnippets,
    projects: [],
    snippets: registry.entries.flatMap((entry) => [
      { file: entry.source.path, ...entry.source },
      ...entry.examples.map((example) => ({ file: example.path, ...example })),
    ]),
    prose: registry.entries.flatMap((entry) =>
      [entry.summary, entry.a11y, ...(entry.rules ?? [])].filter(Boolean)
    ),
    registrySha: registry.sourceCommit,
    headSha: headCommit(),
  };
}

function printRules(result) {
  for (const { id, label, violations } of result.results) {
    const mark = violations.length === 0 ? '✔' : '✖';
    console.log(`${mark} ${id}  ${label} — ${violations.length}`);
    for (const violation of violations.slice(0, 5)) {
      console.log(`    ${violation.subject} : ${violation.message}`);
    }
    if (violations.length > 5) console.log(`    … ${violations.length - 5} autre(s)`);
  }
}

function printSummary(registry, { missing, total, patterns: patternRun, screens }, result) {
  const categories = KINDS.reduce((sum, kind) => sum + categoriesOf(kind).length, 0);
  const stable = registry.entries.filter((entry) => entry.status === 'stable').length;
  const beta = registry.entries.filter((entry) => entry.status === 'beta').length;
  const js = registry.entries.reduce((sum, entry) => sum + entry.weight.js, 0);
  const css = registry.entries.reduce((sum, entry) => sum + entry.weight.css, 0);
  const emptyAreas = patternRun?.empty;
  const examples = registry.entries.filter((entry) => entry.examples.length > 0).length;
  const patterns = registry.entries.filter((entry) => entry.kind === 'pattern');

  console.log(`\n📦 Pack UI — mode ${MODE_PACK}\n`);
  console.log(
    `Taxonomie   ${KINDS.length} types · ${categories} catégories · ${taxonomyIssues().length} défaut(s)`
  );
  console.log(
    `Primitives  ${total} dossiers · ${registry.entries.length} fiches · ${missing.length} sans meta`
  );
  // Les patterns sont choisis par la règle, pas par un dossier : on dit
  // combien de rayons ont trouvé un fichier réel, et lesquels n'ont rien.
  const empty = emptyAreas ?? [];
  console.log(
    `Patterns    ${patterns.length} rayons trouvés · ${empty.length} vide(s)${empty.length ? ` : ${empty.join(', ')}` : ''}`
  );
  const screenFamilies = [
    ...new Set(registry.entries.filter((e) => e.kind === 'screen').map((e) => e.category)),
  ];
  const emptyScreens = screens?.empty ?? [];
  console.log(
    `Écrans      ${registry.entries.filter((e) => e.kind === 'screen').length} fiches · ${screenFamilies.length} famille(s) servie(s) · ${emptyScreens.length} vide(s)${emptyScreens.length ? ` : ${emptyScreens.join(', ')}` : ''}`
  );
  const orphans = registry.entries.filter((entry) => !entry.import);
  console.log(`Statuts     ${stable} stables · ${beta} beta · ${examples} avec usage réel`);
  console.log(
    `Sans import ${orphans.length}${orphans.length ? ` · ${orphans.map((entry) => entry.id).join(', ')}` : ''}`
  );
  console.log(`Poids       ${js} octets JS · ${css} octets CSS`);
  console.log(`Sections    ${KINDS.map((kind) => SECTION_OF_KIND[kind]).join(' · ')}`);
  console.log(
    `Registre    ${path.relative(ROOT, REGISTRY_FILE)} (${registry.sourceCommit?.slice(0, 8) ?? 'sans commit'})\n`
  );
  printRules(result);
}

async function main() {
  const fresh = await generateRegistry();
  const freshPack = packOf(fresh.registry);
  const freshResult = runRules(freshPack);

  if (MODE === 'generate') {
    writeRegistry(fresh.registry, REGISTRY_FILE);
    console.log(
      `✔ registre écrit : ${path.relative(ROOT, REGISTRY_FILE)} — ${fresh.registry.entries.length} fiches`
    );
    if (fresh.missing.length > 0) console.log(`⚠ sans meta : ${fresh.missing.join(', ')}`);
    if (fresh.patterns.empty.length > 0)
      console.log(`⚠ rayons de patterns sans fichier : ${fresh.patterns.empty.join(', ')}`);
    if (fresh.screens.empty.length > 0)
      console.log(`⚠ familles d'écrans sans route : ${fresh.screens.empty.join(', ')}`);
    if (!freshResult.ok) {
      console.log(`✖ ${freshResult.violations.length} violation(s)`);
      printRules(freshResult);
      process.exitCode = 1;
    }
    return;
  }

  if (MODE === 'check') {
    const committed = readRegistry(REGISTRY_FILE);
    const drift = diffRegistry(committed, fresh.registry);
    printSummary(fresh.registry, fresh, freshResult);

    if (drift.length > 0) {
      console.log('✖ registre périmé ou modifié à la main :');
      for (const issue of drift.slice(0, 10)) console.log(`    ${issue}`);
      if (drift.length > 10) console.log(`    … ${drift.length - 10} autre(s)`);
      console.log('    réparer avec `pnpm ui:pack --generate`');
      process.exitCode = 1;
    }
    if (!freshResult.ok) process.exitCode = 1;

    if (process.exitCode) console.log('\n✖ pack non conforme.\n');
    else console.log('\n✔ registre à jour, aucune violation.\n');
    return;
  }

  printSummary(fresh.registry, fresh, freshResult);
  console.log(
    freshResult.ok && fresh.missing.length === 0
      ? '\nAucune violation.\n'
      : `\n${freshResult.violations.length} violation(s), ${fresh.missing.length} dossier(s) sans meta.\n`
  );
}

main().catch((error) => {
  console.error(`✖ ${error.message}`);
  process.exitCode = 1;
});

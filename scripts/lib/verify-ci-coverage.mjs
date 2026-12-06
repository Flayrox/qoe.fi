// =====================================================================
// 🛡️ verify-ci-coverage.mjs — plan de `verify:ci` et anti-dérive
// =====================================================================
// 📖 La porte locale ne doit pas perdre un contrôle en silence. Ce module
//    est la source unique du plan exécuté par `pnpm verify:ci`, et fournit
//    l'audit qui le confronte :
//      - aux scripts `guard:*` et `arch:*` de `package.json` ;
//      - aux commandes de vérification réellement lancées par les blocs
//        `run:` de `.github/workflows/*.yml`.
//
//    Un contrôle absent du plan doit être déclaré dans `CI_OUT_OF_SCOPE`
//    avec une raison ; sinon `pnpm test:scripts` échoue en le nommant.
// =====================================================================

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { FAST_GUARDS } from './verify-trace.mjs';

/** Contrôles de `verify` que la porte CI doit conserver, même hors CI. */
export const CI_BASELINE_SCRIPTS = ['test:scripts', 'ui:audit', 'ui:catalog'];

/** Tâches agrégées par l'étape `turbo` de la porte. */
export const CI_TURBO_SCRIPTS = ['lint', 'typecheck', 'test'];

/** Modes d'exécution qui ne sont pas de simples scripts pnpm. */
export const CI_REQUIRED_KINDS = ['turbo', 'govulncheck'];

/**
 * Plan explicite de `pnpm verify:ci`, dans l'ordre d'exécution.
 *
 * `script` est un script racine de `package.json` ; `kind` désigne une étape
 * construite par le lanceur (`turbo`, `govulncheck`). `covers` documente les
 * scripts couverts indirectement par une étape agrégée.
 */
export function ciPlan() {
  return [
    { name: 'turbo', kind: 'turbo', covers: CI_TURBO_SCRIPTS },
    { name: 'test-scripts', script: 'test:scripts' },
    { name: 'ui-audit', script: 'ui:audit' },
    { name: 'ui-catalog', script: 'ui:catalog', args: ['--check'] },
    { name: 'guard-secrets', script: 'guard:secrets' },
    { name: 'govulncheck', kind: 'govulncheck' },
    { name: 'typecheck-root', script: 'typecheck:root' },
    { name: 'arch-audit', script: 'arch:audit' },
    ...FAST_GUARDS.filter((name) => name !== 'guard:secrets').map((script) => ({
      name: script.replace(':', '-'),
      script,
    })),
  ];
}

/**
 * Commandes de vérification de la CI volontairement hors de la porte locale.
 * Chaque entrée est justifiée : le test refuse une raison vide. `key` est le
 * nom du script pnpm, la commande Go normalisée (`go:test`), ou `exec:<bin>`
 * pour `pnpm exec <bin>`.
 */
export const CI_OUT_OF_SCOPE = [
  {
    key: 'audit:guard',
    reason:
      'cliquet pnpm audit : dépend du registre npm et de la baseline, exécuté par le job CI dédié ; hors porte locale reproductible.',
  },
  {
    key: 'test:coverage',
    reason: 'seuils de couverture TypeScript, exécutés par les jobs CI de couverture.',
  },
  {
    key: 'test:api',
    reason: 'tests Go sur PostgreSQL partagé (Docker), exécutés par le job CI dédié.',
  },
  {
    key: 'build',
    reason: 'build de production, pas un contrôle statique ; job CI dédié.',
  },
  {
    key: 'e2e',
    reason: 'e2e navigateur Playwright, job CI dédié.',
  },
  {
    key: 'e2e:install',
    reason: 'installation des navigateurs Playwright, préparation d’environnement.',
  },
  {
    key: 'e2e:studio-auth',
    reason: 'parcours studio authentifié avec pile jetable Docker, job CI dédié.',
  },
  {
    key: 'exec:playwright',
    reason: 'exécution Playwright directe (e2e/visuel), job CI dédié.',
  },
  {
    key: 'intl:compile',
    reason: 'compilation des catalogues Lingui, préparation de build.',
  },
  {
    key: 'go:vet',
    reason:
      'backend Go : couvert par `verify:go`/`verify:all` et le job CI, qui fournit les services nécessaires.',
  },
  {
    key: 'go:build',
    reason: 'build du backend Go, job CI dédié.',
  },
  {
    key: 'go:test',
    reason: 'tests Go (PostgreSQL/services) : couverts par `verify:go`/`verify:all` et le job CI.',
  },
  {
    key: 'go:coverage',
    reason: 'seuils de couverture Go, job CI dédié.',
  },
  {
    key: 'go:setup',
    reason: 'migrations/seed de la base e2e, préparation d’environnement.',
  },
  {
    key: 'go:install',
    reason: 'installation d’outils Go (sqlc, govulncheck), préparation d’environnement.',
  },
  {
    key: 'go:list',
    reason: 'calcul des paquets pour le sharding CI, préparation d’environnement.',
  },
];

const PNPM_IGNORED = new Set([
  'install',
  'i',
  'add',
  'remove',
  'rm',
  'update',
  'up',
  'why',
  'list',
  'ls',
  'outdated',
  'store',
  'config',
  'env',
  'init',
  'create',
  'publish',
  'pack',
  'link',
  'unlink',
  'import',
  'rebuild',
  'prune',
  'fetch',
  'root',
  'bin',
  'licenses',
  'patch',
  'patch-commit',
  'deploy',
  'dedupe',
  'help',
]);

/** Remplace les expressions GitHub Actions pour garder un texte parsable. */
function normalizeExpressions(text) {
  return text.replace(/\$\{\{[^}]*\}\}/g, 'EXPR');
}

/** Retire un commentaire de shell en fin de ligne (les blocs YAML sont simples). */
function stripShellComment(line) {
  return line.replace(/(^|\s)#.*$/, '$1');
}

/**
 * Extrait les blocs `run:` d'un workflow, y compris les blocs scalaires
 * multi-lignes (`run: |`). Le parseur est volontairement minimal : il ne
 * dépend d'aucune bibliothèque YAML et couvre les commandes du dépôt.
 */
export function extractRunBlocks(text) {
  const lines = normalizeExpressions(text).split(/\r?\n/);
  const blocks = [];

  for (let index = 0; index < lines.length; index++) {
    const match = lines[index].match(/^(\s*)(?:-\s*)?run:\s*(.*)$/);
    if (!match) continue;

    const runIndent = match[1].length;
    const inline = match[2].trim();
    if (inline && !/^[|>][+-]?$/.test(inline)) {
      blocks.push(inline);
      continue;
    }

    const body = [];
    for (index++; index < lines.length; index++) {
      const line = lines[index];
      if (line.trim() === '') {
        body.push('');
        continue;
      }
      const lineIndent = line.match(/^\s*/)[0].length;
      if (lineIndent <= runIndent) {
        index--;
        break;
      }
      body.push(line.slice(Math.min(lineIndent, runIndent + 2)));
    }
    blocks.push(body.join('\n'));
  }

  return blocks;
}

/**
 * Extrait les invocations de vérification d'un bloc `run:` : scripts pnpm,
 * commandes Go et `pnpm exec <bin>`. Les commandes de gestion de paquets
 * (`pnpm install`, etc.) sont ignorées ; les autres sont rendues à l'audit.
 */
export function extractInvocations(text) {
  const invocations = new Map();

  const add = (key, command) => {
    if (!invocations.has(key)) invocations.set(key, { key, command });
  };

  for (const rawLine of normalizeExpressions(text).split(/\r?\n/)) {
    const line = stripShellComment(rawLine);
    if (!line.trim()) continue;

    for (const segment of line.split(/&&|\|\||;/)) {
      const command = segment.trim();
      if (!command) continue;

      const pnpmPattern =
        /\bpnpm\s+(?:(?:--filter\s+(?:'[^']*'|"[^"]*"|EXPR|\S+)\s+)*)(?:run\s+)?([A-Za-z0-9:_-]+)/g;
      for (const match of command.matchAll(pnpmPattern)) {
        const name = match[1];
        if (name === 'exec') {
          const after = command
            .slice(match.index + match[0].length)
            .trim()
            .match(/^([A-Za-z0-9:_-]+)/);
          if (after) add(`exec:${after[1]}`, command);
          continue;
        }
        if (PNPM_IGNORED.has(name)) continue;
        add(name, command);
      }

      const goPattern = /\bgo\s+([a-z][a-z-]*)\b/g;
      for (const match of command.matchAll(goPattern)) {
        const subcommand = match[1];
        const rest = command.slice(match.index);
        let key;
        if (subcommand === 'run') {
          if (/\bgovulncheck\b/.test(rest)) key = 'govulncheck';
          else if (/\bgo\s+run\s+\.\/cmd\/(?:migrate|seed)\b/.test(rest)) key = 'go:setup';
          else key = 'go:run';
        } else if (subcommand === 'tool') {
          key = /\bcover\b/.test(rest) ? 'go:coverage' : 'go:tool';
        } else {
          key = `go:${subcommand}`;
        }
        add(key, command);
      }

      const scriptPattern = /\b(?:node|bash)\s+(scripts\/[A-Za-z0-9._/-]+)/g;
      for (const match of command.matchAll(scriptPattern)) {
        add(`script:${match[1]}`, command);
      }

      if (/\bgovulncheck\b/.test(command) && !/\bgo\s+run\b/.test(command)) {
        add('govulncheck', command);
      }
    }
  }

  return [...invocations.values()];
}

/** Toutes les invocations de vérification d'un workflow. */
export function extractWorkflowInvocations(text) {
  return extractRunBlocks(text).flatMap((block) => extractInvocations(block));
}

/** Charge les sources de vérité du dépôt : scripts racine et workflows. */
export function loadRepoCoverageInputs(root) {
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  const workflowsDir = join(root, '.github', 'workflows');
  const workflows = readdirSync(workflowsDir)
    .filter((name) => /\.ya?ml$/.test(name))
    .sort()
    .map((name) => ({
      name,
      text: readFileSync(join(workflowsDir, name), 'utf8'),
    }));
  return { scripts: pkg.scripts ?? {}, workflows };
}

/**
 * Confronte le plan aux scripts `guard:*`/`arch:*` et aux commandes CI.
 * Retourne `{ errors, invocations }` : `errors` est vide si la couverture
 * est complète ; chaque message nomme le contrôle ou la commande fautive.
 */
export function auditVerifyCiCoverage({
  scripts,
  workflows,
  plan = ciPlan(),
  outOfScope = CI_OUT_OF_SCOPE,
} = {}) {
  const errors = [];
  const outOfScopeKeys = new Set();

  for (const entry of outOfScope) {
    if (!entry.reason || !entry.reason.trim()) {
      errors.push(`hors périmètre : « ${entry.key} » sans justification`);
    }
    outOfScopeKeys.add(entry.key);
  }

  const planScripts = new Set();
  const planKinds = new Set();
  for (const control of plan) {
    if (control.script) {
      planScripts.add(control.script);
      if (!Object.hasOwn(scripts, control.script)) {
        errors.push(`verify:ci : script « ${control.script} » absent de package.json`);
      }
    }
    if (control.kind) planKinds.add(control.kind);
    for (const covered of control.covers ?? []) planScripts.add(covered);
  }

  for (const script of CI_BASELINE_SCRIPTS) {
    if (!planScripts.has(script)) {
      const control = script.replace(':', '-');
      errors.push(
        `verify:ci : contrôle « ${control} » (script ${script}) attendu mais absent du plan`
      );
    }
  }
  for (const kind of CI_REQUIRED_KINDS) {
    if (!planKinds.has(kind)) {
      errors.push(`verify:ci : contrôle « ${kind} » attendu mais absent du plan`);
    }
  }

  for (const script of Object.keys(scripts).filter((name) => /^(guard|arch):/.test(name))) {
    if (!planScripts.has(script) && !outOfScopeKeys.has(script)) {
      errors.push(
        `package.json : script « ${script} » absent de verify:ci (ajouter au plan ou à CI_OUT_OF_SCOPE avec une justification)`
      );
    }
  }

  const invocations = [];
  for (const workflow of workflows) {
    for (const invocation of extractWorkflowInvocations(workflow.text)) {
      invocations.push({ ...invocation, workflow: workflow.name });
    }
  }

  for (const invocation of invocations) {
    const covered = planScripts.has(invocation.key) || planKinds.has(invocation.key);
    if (!covered && !outOfScopeKeys.has(invocation.key)) {
      errors.push(
        `workflow ${invocation.workflow} : commande « ${invocation.command} » (${invocation.key}) non classée (ajouter à verify:ci ou à CI_OUT_OF_SCOPE avec une justification)`
      );
    }
  }

  return { errors, invocations };
}

/** Rend les erreurs lisibles dans un test ou un rapport de garde. */
export function formatCoverageErrors(errors) {
  return errors.map((error) => `- ${error}`).join('\n');
}

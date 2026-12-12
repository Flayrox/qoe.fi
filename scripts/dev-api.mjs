#!/usr/bin/env node
// =====================================================================
// 🧱 dev-api.mjs — reconstruit et recharge l'API Go de dev (launchd)
// =====================================================================
// L'API Go de dev est un binaire (`~/.qoefi/bin/qoe-server`) lancé par
// launchd : `pnpm dev` ne le reconstruit pas. Sans ce script, un changement
// Go commité reste servi par l'ancien binaire — c'est exactement ce qui a
// laissé le correctif CORS inopérant dans le navigateur le 2026-12-08.
//
// Usage :
//   node scripts/dev-api.mjs              # reconstruit + kickstart (toujours)
//   node scripts/dev-api.mjs --if-stale   # seulement si une source Go est plus récente
//   node scripts/dev-api.mjs --check      # exit 1 si périmé, sans rien toucher
//   node scripts/dev-api.mjs --no-restart # construit sans toucher launchd
// =====================================================================

import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  API_BINARY,
  API_HEALTH_URL,
  DEV_API_LABELS,
  WORKER_BINARY,
  describeDevApiPlan,
  planApiRebuild,
  plistNeedsSync,
  renderLaunchdPlist,
} from './lib/dev-api.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const API_DIR = path.join(ROOT, 'apps/api');
const BIN_DIR = path.join(os.homedir(), '.qoefi', 'bin');

const flags = new Set(process.argv.slice(2));
const IF_STALE = flags.has('--if-stale');
const CHECK_ONLY = flags.has('--check');
const NO_RESTART = flags.has('--no-restart');
const FORCE_RESTART = flags.has('--restart');

const c = (code, text) => (process.stdout.isTTY ? `\u001b[${code}m${text}\u001b[0m` : text);
const ok = (m) => console.log(c(32, `  ✔ ${m}`));
const warn = (m) => console.log(c(33, `  ⚠ ${m}`));
const fail = (m) => {
  console.error(c(31, `  ✘ ${m}`));
  process.exit(1);
};

const mtimeMs = (file) => {
  try {
    return statSync(file).mtimeMs;
  } catch {
    return 0;
  }
};

/** Source la plus récente de l'API (Go + go.mod/go.sum), hors artefacts. */
function newestSource(dir, acc = { newest: 0, files: 0 }) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return acc;
  }
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name === '.next' || entry.name === '.git') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      newestSource(full, acc);
      continue;
    }
    if (!/\.go$/.test(entry.name) && entry.name !== 'go.mod' && entry.name !== 'go.sum') continue;
    acc.files += 1;
    const t = mtimeMs(full);
    if (t > acc.newest) acc.newest = t;
  }
  return acc;
}

const { newest: sourceNewestMs, files } = newestSource(API_DIR);
const binaryPaths = {
  [API_BINARY]: path.join(BIN_DIR, API_BINARY),
  [WORKER_BINARY]: path.join(BIN_DIR, WORKER_BINARY),
};
const binaryMtimeMs = Math.min(
  mtimeMs(binaryPaths[API_BINARY]),
  mtimeMs(binaryPaths[WORKER_BINARY]) || mtimeMs(binaryPaths[API_BINARY])
);

const plan = planApiRebuild({
  sourceNewestMs,
  binaryMtimeMs,
  // Sans `--if-stale` ni `--check`, on reconstruit toujours (ordre explicite).
  force: !IF_STALE && !CHECK_ONLY,
  // `--if-stale` = mode « démarrage normal » : sur une machine ou une CI sans
  // binaire launchd, on ne construit pas 150 Mo d'API pour rien.
  allowMissing: !IF_STALE,
});
const status = `${describeDevApiPlan(plan)} — ${files} fichier(s) Go, binaire ${binaryMtimeMs ? new Date(binaryMtimeMs).toISOString() : 'absent'}`;

if (CHECK_ONLY) {
  if (plan.action === 'build') warn(`API Go de dev : ${status}`);
  else ok(`API Go de dev : ${status}`);
  process.exit(plan.action === 'build' ? 1 : 0);
}

const readOptional = (file) => {
  try {
    return readFileSync(file, 'utf8');
  } catch {
    return null;
  }
};

/**
 * Synchronise `~/Library/LaunchAgents/<label>.plist` avec la racine courante
 * et recharge launchd si un binaire a été reconstruit ou si le dépôt a bougé.
 */
async function syncAndRestartLaunchd({ forceRestart }) {
  if (NO_RESTART) {
    if (forceRestart) ok('Binaires reconstruits (launchd non touché : --no-restart)');
    return;
  }
  if (process.platform !== 'darwin') {
    if (forceRestart) warn('launchd absent sur cette plateforme : relancez le service à la main.');
    return;
  }

  const home = os.homedir();
  const uid = process.getuid?.() ?? 0;
  const agentsDir = path.join(home, 'Library', 'LaunchAgents');
  const launchctl = (args) => spawnSync('launchctl', args, { encoding: 'utf8' });

  let restarted = false;
  for (const label of DEV_API_LABELS) {
    const target = `gui/${uid}/${label}`;
    const templatePath = path.join(ROOT, 'scripts/launchd', `${label}.plist`);
    const installedPath = path.join(agentsDir, `${label}.plist`);
    const expected = renderLaunchdPlist(readFileSync(templatePath, 'utf8'), { root: ROOT, home });
    const current = readOptional(installedPath);
    const needsSync = plistNeedsSync(current, expected);

    if (needsSync) {
      mkdirSync(agentsDir, { recursive: true });
      writeFileSync(installedPath, expected, 'utf8');
      if (launchctl(['print', target]).status === 0) {
        launchctl(['bootout', target]);
        for (let i = 0; i < 20 && launchctl(['print', target]).status === 0; i++) {
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
      }
      let boot = launchctl(['bootstrap', `gui/${uid}`, installedPath]);
      for (let i = 0; i < 5 && boot.status !== 0; i++) {
        await new Promise((resolve) => setTimeout(resolve, 250));
        boot = launchctl(['bootstrap', `gui/${uid}`, installedPath]);
      }
      if (boot.status !== 0) {
        fail(`bootstrap ${label} a échoué : ${boot.stderr?.trim() ?? ''}`);
      }
      ok(`${label} synchronisé vers ${ROOT}`);
    }
    const notLoaded = !needsSync && launchctl(['print', target]).status !== 0;
    if (notLoaded) {
      const boot = launchctl(['bootstrap', `gui/${uid}`, installedPath]);
      if (boot.status !== 0) {
        fail(`bootstrap ${label} a échoué : ${boot.stderr?.trim() ?? ''}`);
      }
      ok(`${label} démarré`);
    }

    if (forceRestart || needsSync || notLoaded) {
      const kicked = launchctl(['kickstart', '-k', target]);
      if (kicked.status !== 0) fail(`kickstart ${label} a échoué : ${kicked.stderr?.trim() ?? ''}`);
      ok(`${label} rechargé`);
      restarted = true;
    }
  }

  if (!restarted) return;

  // Readiness HTTP réelle : le port s'ouvre avant que l'API ne serve.
  for (let i = 0; i < 30; i++) {
    const probe = spawnSync('curl', ['-sf', '--max-time', '2', API_HEALTH_URL], {
      encoding: 'utf8',
    });
    if (probe.status === 0) {
      ok(`API Go de dev prête (${API_HEALTH_URL})`);
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  fail(`API Go de dev injoignable après recharge (${API_HEALTH_URL})`);
}

if (plan.action === 'skip') {
  ok(`API Go de dev : ${status}`);
  if (plan.reason !== 'no-binary') {
    await syncAndRestartLaunchd({ forceRestart: FORCE_RESTART });
  }
  process.exit(0);
}

console.log(`→ API Go de dev : ${status}`);

const go = spawnSync('go', ['version'], { encoding: 'utf8' });
if (go.status !== 0) {
  warn('Go introuvable : binaire de dev non reconstruit (lancez `go build` ou installez Go).');
  process.exit(0);
}

const build = (pkg, out) => {
  const res = spawnSync('go', ['build', '-o', out, pkg], {
    cwd: API_DIR,
    stdio: 'inherit',
    env: process.env,
  });
  if (res.status !== 0) fail(`go build ${pkg} a échoué`);
  ok(`${path.basename(out)} reconstruit (${new Date(mtimeMs(out)).toISOString()})`);
};

build('./cmd/server', binaryPaths[API_BINARY]);
build('./cmd/worker', binaryPaths[WORKER_BINARY]);

await syncAndRestartLaunchd({ forceRestart: true });

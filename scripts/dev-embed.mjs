#!/usr/bin/env node
// =====================================================================
// 🧠 dev-embed.mjs — serveur d'embeddings Jina local (à la demande)
// =====================================================================
// Par défaut, `EMBEDDING_URL` dans `.env` pointe vers le VPS Hetzner :
// aucun modèle local n'est donc lancé au démarrage du Mac.
//
// Utilisez ce script uniquement si vous voulez tester les embeddings en
// local sur http://127.0.0.1:8081/v1/embeddings (via `llama-server` +
// `~/.qoefi/models/jina-embeddings-v3-Q8_0.gguf`).
//
// Usage :
//   pnpm dev:embed:start   # démarre llama-server en arrière-plan (:8081)
//   pnpm dev:embed:stop    # arrête llama-server et décharge l'agent
//   pnpm dev:embed:status  # affiche l'état local et EMBEDDING_URL (.env)
// =====================================================================

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { renderLaunchdPlist } from './lib/dev-api.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LABEL = 'com.qoefi.embedding-server';
const HEALTH_URL = 'http://127.0.0.1:8081/health';
const EMBED_URL = 'http://127.0.0.1:8081/v1/embeddings';

const c = (code, text) => (process.stdout.isTTY ? `\u001b[${code}m${text}\u001b[0m` : text);
const ok = (m) => console.log(c(32, `  ✔ ${m}`));
const info = (m) => console.log(c(36, `  ℹ ${m}`));
const warn = (m) => console.log(c(33, `  ⚠ ${m}`));
const fail = (m) => {
  console.error(c(31, `  ✘ ${m}`));
  process.exit(1);
};

const cmd = process.argv[2] ?? 'status';
const home = os.homedir();
const uid = process.getuid?.() ?? 0;
const target = `gui/${uid}/${LABEL}`;
const agentsDir = path.join(home, 'Library', 'LaunchAgents');
const installedPlist = path.join(agentsDir, `${LABEL}.plist`);
const templatePlist = path.join(ROOT, 'scripts', 'launchd', `${LABEL}.plist`);
const modelPath = path.join(home, '.qoefi', 'models', 'jina-embeddings-v3-Q8_0.gguf');

const launchctl = (args) => spawnSync('launchctl', args, { encoding: 'utf8' });

function readEnvEmbeddingUrl() {
  try {
    const env = readFileSync(path.join(ROOT, '.env'), 'utf8');
    const match = env.match(/^EMBEDDING_URL=(.+)$/m);
    return match ? match[1].replace(/^["']|["']$/g, '') : '(non défini)';
  } catch {
    return '(fichier .env absent)';
  }
}

function isHealthy() {
  return (
    spawnSync('curl', ['-sf', '--max-time', '2', HEALTH_URL], { encoding: 'utf8' }).status === 0
  );
}

if (cmd === 'status') {
  const running = isHealthy();
  if (running) ok(`Serveur d'embeddings local actif (${EMBED_URL})`);
  else info('Serveur d’embeddings local arrêté (démarrez-le avec `pnpm dev:embed:start`)');
  info(`.env EMBEDDING_URL = ${readEnvEmbeddingUrl()}`);
  process.exit(0);
}

if (cmd === 'stop') {
  if (process.platform === 'darwin') {
    if (launchctl(['print', target]).status === 0) {
      launchctl(['bootout', target]);
    }
    if (existsSync(installedPlist)) {
      rmSync(installedPlist, { force: true });
    }
  }
  spawnSync('pkill', ['-f', 'llama-server.*jina-embeddings-v3'], { encoding: 'utf8' });
  ok('Serveur d’embeddings local arrêté');
  process.exit(0);
}

if (cmd === 'start') {
  if (process.platform !== 'darwin') {
    fail(
      '`dev:embed:start` utilise launchd (macOS uniquement). Lancez `llama-server` manuellement sur :8081.'
    );
  }
  if (spawnSync('which', ['llama-server'], { encoding: 'utf8' }).status !== 0) {
    fail('`llama-server` introuvable. Installez llama.cpp (`brew install llama.cpp`).');
  }
  if (!existsSync(modelPath)) {
    fail(`Modèle GGUF absent : ${modelPath}`);
  }

  mkdirSync(agentsDir, { recursive: true });
  const rendered = renderLaunchdPlist(readFileSync(templatePlist, 'utf8'), { root: ROOT, home });
  writeFileSync(installedPlist, rendered, 'utf8');

  if (launchctl(['print', target]).status === 0) {
    launchctl(['bootout', target]);
    for (let i = 0; i < 20 && launchctl(['print', target]).status === 0; i++) {
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  const boot = launchctl(['bootstrap', `gui/${uid}`, installedPlist]);
  if (boot.status !== 0) fail(`bootstrap ${LABEL} a échoué : ${boot.stderr?.trim() ?? ''}`);

  const kicked = launchctl(['kickstart', '-k', target]);
  if (kicked.status !== 0) fail(`kickstart ${LABEL} a échoué : ${kicked.stderr?.trim() ?? ''}`);

  for (let i = 0; i < 30; i++) {
    if (isHealthy()) {
      ok(`Serveur d'embeddings local prêt (${EMBED_URL})`);
      info(`Pour l'utiliser en local, mettez dans .env : EMBEDDING_URL="${EMBED_URL}"`);
      process.exit(0);
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  warn(`Délai dépassé sur ${HEALTH_URL} — consultez /tmp/qoefi-embedding-server.err.log`);
  process.exit(1);
}

fail(`Commande inconnue : ${cmd} (attendu : start | stop | status)`);

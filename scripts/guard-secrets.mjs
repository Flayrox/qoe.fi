#!/usr/bin/env node
// =====================================================================
// 🛡️ guard-secrets — aucun secret versionné ne doit entrer dans l'histoire
// =====================================================================
// Ce garde est volontairement indépendant de tout service : il lit l'index
// Git (pas le disque, pour ignorer `.env` local et `node_modules`) et refuse
// les motifs à haute confiance (clés privées, jetons de fournisseurs) ainsi
// que tout `.env` réel suivi par Git. Il ne remplace pas gitleaks sur
// l'histoire complète ; il empêche la régression la plus fréquente : un
// fichier de configuration commité par accident.
//
//   pnpm guard:secrets
// =====================================================================

import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const RULES = [
  {
    name: 'clé privée',
    re: /-----BEGIN (?:[A-Z0-9]+ )?PRIVATE KEY-----/,
  },
  {
    name: 'clé AWS',
    re: /\bAKIA[0-9A-Z]{16}\b/,
  },
  {
    name: 'secret Stripe live',
    re: /\bsk_live_[0-9A-Za-z]{20,}\b/,
  },
  {
    name: 'jeton GitHub',
    re: /\bgh[pousr]_[0-9A-Za-z]{30,}\b/,
  },
  {
    name: 'jeton Slack',
    re: /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/,
  },
  {
    name: 'clé Google API',
    re: /\bAIza[0-9A-Za-z_-]{35}\b/,
  },
  {
    name: 'clé secrète Supabase',
    re: /\bsb_secret_[0-9A-Za-z_-]{20,}\b/,
  },
  {
    name: 'clé OpenAI',
    re: /\bsk-(?:proj-)?[A-Za-z0-9]{32,}\b/,
  },
  {
    // Clés d'outils (MCP, SDK) souvent stockées en JSON : 32+ hexadécimaux
    // après un nom explicite. Un hash de contenu isolé ne doit pas suffire.
    name: 'clé API hexadécimale',
    re: /(?:API_KEY|SECRET_KEY|ACCESS_TOKEN)["']?\s*[:=]\s*["']?[0-9a-f]{32,}/i,
  },
];

const ENV_FILE = /(^|\/)\.env(\.[^/]+)?$/;
const ENV_TEMPLATE = /\.(example|sample|template)$/;

const files = execFileSync('git', ['ls-files', '-z'], {
  cwd: root,
  encoding: 'utf8',
  maxBuffer: 32 * 1024 * 1024,
})
  .split('\0')
  .filter(Boolean);

const findings = [];

for (const file of files) {
  if (ENV_FILE.test(file) && !ENV_TEMPLATE.test(file)) {
    findings.push({ file, line: 0, rule: 'fichier .env versionné' });
    continue;
  }

  let stats;
  try {
    stats = statSync(resolve(root, file));
  } catch {
    continue;
  }
  // Les gros fichiers générés (lockfile, bundles de test) ne contiennent pas
  // de secret applicatif ; on garde quand même la clé privée, qui est courte.
  if (!stats.isFile() || stats.size > 4 * 1024 * 1024) continue;

  const content = readFileSync(resolve(root, file), 'utf8');
  if (content.includes('\0')) continue;

  const lines = content.split('\n');
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    for (const rule of RULES) {
      const match = line.match(rule.re);
      if (!match) continue;
      const value = match[0];
      findings.push({
        file,
        line: index + 1,
        rule: rule.name,
        // Jamais le secret complet dans la sortie CI.
        sample: value.length > 12 ? `${value.slice(0, 8)}…` : '…',
      });
      break;
    }
  }
}

if (findings.length > 0) {
  console.error('❌ guard-secrets : secret potentiel dans un fichier suivi par Git :');
  for (const finding of findings) {
    const location = finding.line > 0 ? `${finding.file}:${finding.line}` : finding.file;
    console.error(
      `   • ${location} — ${finding.rule}${finding.sample ? ` (${finding.sample})` : ''}`
    );
  }
  console.error(
    '\n   → retirez le secret du fichier, révoquez-le chez le fournisseur, puis nettoyez l’histoire si nécessaire.'
  );
  process.exit(1);
}

console.log(
  `✅ guard-secrets : aucun secret à haute confiance dans ${files.length} fichiers suivis.`
);

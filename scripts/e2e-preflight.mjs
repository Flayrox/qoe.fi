#!/usr/bin/env node
// =====================================================================
// 🧭 e2e-preflight.mjs — préflight du harnais e2e (sondes réelles)
// =====================================================================
// Usage : node scripts/e2e-preflight.mjs   (alias : pnpm e2e:preflight)
//
// Vérifie, avant le premier navigateur, ce que la suite exige de la machine :
// résolution de `lvh.me` et de ses sous-domaines (wildcard), relais GoTrue
// sur 127.0.0.1:54321, Redis du run. Échec = code 1 + message exact + commande
// de réparation ; il est appelé par `scripts/e2e.sh` et par le `globalSetup`
// de Playwright, donc aucun run ne peut plus « découvrir » ces pannes spec
// par spec.
//
// `QOE_E2E_STRICT=1` promeut les avertissements (Redis en local) en échecs.

import dns from 'node:dns/promises';
import net from 'node:net';

import {
  applyResults,
  buildPlan,
  checkHostNames,
  exitCodeOf,
  formatReport,
} from './lib/e2e-preflight.mjs';

const DNS_TIMEOUT_MS = 1500;
const TCP_TIMEOUT_MS = 1000;
const HTTP_TIMEOUT_MS = 3000;

async function resolveHost(host) {
  try {
    const { address } = await dns.lookup(host, { timeout: DNS_TIMEOUT_MS });
    return { address };
  } catch (error) {
    return { error: error?.code ?? 'ERR_DNS' };
  }
}

function probeTcp(host, port) {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port });
    const finish = (open) => {
      socket.destroy();
      resolve({ open });
    };
    socket.setTimeout(TCP_TIMEOUT_MS);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
  });
}

async function probeHttp(url) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(HTTP_TIMEOUT_MS) });
    // 401 = GoTrue répond mais exige une apikey : preuve suffisante.
    return { status: response.status };
  } catch (error) {
    return { error: error?.cause?.code ?? error?.name ?? 'fetch' };
  }
}

async function probeCheck(check) {
  if (check.kind === 'dns' || check.kind === 'dns-info') {
    const entries = await Promise.all(
      checkHostNames(check).map(async (host) => [host, await resolveHost(host)])
    );
    return Object.fromEntries(entries);
  }
  if (check.kind === 'health') return probeHttp(check.url);
  return probeTcp(check.host, check.port);
}

async function main() {
  const plan = buildPlan(process.env);
  const results = {};
  // Sondes en parallèle : le préflight complet tient sous ~200 ms.
  const probed = await Promise.all(
    plan.checks.map(async (check) => [check.id, await probeCheck(check)])
  );
  for (const [id, outcome] of probed) results[id] = outcome;

  const state = applyResults(plan, results);
  console.log(formatReport(state));
  process.exit(exitCodeOf(state));
}

main().catch((error) => {
  console.error('✖ Préflight e2e : sonde interrompue —', error);
  process.exit(1);
});

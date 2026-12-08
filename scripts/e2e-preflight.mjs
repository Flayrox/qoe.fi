#!/usr/bin/env node
// =====================================================================
// 🧭 e2e-preflight.mjs — préflight du harnais e2e (sondes réelles)
// =====================================================================
// Usage : node scripts/e2e-preflight.mjs   (alias : pnpm e2e:preflight)
//
// Vérifie, avant le premier navigateur, ce que la suite exige de la machine :
// résolution de `lvh.me` et de ses sous-domaines (wildcard), relais GoTrue
// sur 127.0.0.1:54321, Redis du run, et — pour les tenants sur `qoe.test` —
// le résolveur de dev (`pnpm dev:dns`) **et** `/etc/resolver/test`. Échec =
// code 1 + message exact + commande de réparation ; il est appelé par
// `scripts/e2e.sh` et par le `globalSetup` de Playwright, donc aucun run ne
// peut plus « découvrir » ces pannes spec par spec.
//
// Le diagnostic `*.qoe.test` ne devine plus : il envoie une vraie requête DNS
// au résolveur de dev et lit le fichier resolver réellement présent. Les deux
// moitiés sont nécessaires — l'une sans l'autre est précisément l'état qui
// faisait croire que « qoe.test ne résout pas ».
//
// `QOE_E2E_STRICT=1` promeut les avertissements (Redis, DNS de dev) en échecs.

import { readFileSync } from 'node:fs';
import dns from 'node:dns/promises';
import net from 'node:net';

import { probeDevDns } from './lib/dev-dns-server.mjs';
import {
  applyResults,
  buildPlan,
  checkHostNames,
  exitCodeOf,
  formatReport,
  parseResolverFile,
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

/** Lit `/etc/resolver/test` (ou `QOE_RESOLVER_DIR/test`) sans jamais jeter. */
function readResolverFile(path) {
  try {
    const content = readFileSync(path, 'utf8');
    return { present: true, path, ...parseResolverFile(content) };
  } catch (error) {
    return { present: false, path, error: error?.code ?? 'ERR_READ' };
  }
}

async function probeCheck(check) {
  if (check.kind === 'dns') {
    const entries = await Promise.all(
      checkHostNames(check).map(async (host) => [host, await resolveHost(host)])
    );
    return Object.fromEntries(entries);
  }
  if (check.kind === 'dev-dns') {
    const probe = await probeDevDns({ port: check.port, zone: check.zone });
    return { probe, resolverFile: readResolverFile(check.resolverPath) };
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

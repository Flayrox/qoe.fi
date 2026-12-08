#!/usr/bin/env node
// =====================================================================
// 🌐 dev-dns.mjs — résolveur DNS de dev : `*.qoe.test` → 127.0.0.1
// =====================================================================
// Pourquoi : `/etc/hosts` n'a pas de joker. `qoe.test` résout (ligne écrite
// à la main) mais `jean.qoe.test` reste NXDOMAIN, alors que Caddy
// (`http://*.qoe.test`) et l'app tenants savent parfaitement servir ce `Host`.
// Résultat mesuré le 2026-12-08 : un tenant arbitraire est joignable en
// `curl --resolve` mais pas dans un navigateur.
//
// Le calcul des paquets vit dans `lib/dev-dns.mjs`, le transport dans
// `lib/dev-dns-server.mjs` (testé sur socket réel) : ce fichier ne fait que
// les arguments, les messages et le cycle de vie.
//
// Usage :
//   node scripts/dev-dns.mjs                  # sert sur 127.0.0.1:15353
//   node scripts/dev-dns.mjs --port 53        # port de macOS (exige des privilèges)
//   node scripts/dev-dns.mjs --check          # exit 0 si le résolveur répond la zone
//   node scripts/dev-dns.mjs --zone qoe.test --answer 127.0.0.1 --quiet
// =====================================================================

import { DEFAULT_ANSWER, DEFAULT_ZONE } from './lib/dev-dns.mjs';
import { DEFAULT_DEV_DNS_PORT, createDevDnsServer, probeDevDns } from './lib/dev-dns-server.mjs';

function flag(name, fallback = undefined) {
  const index = process.argv.indexOf(name);
  if (index === -1) return fallback;
  const value = process.argv[index + 1];
  return value && !value.startsWith('--') ? value : fallback;
}

const PORT = Number(flag('--port', String(DEFAULT_DEV_DNS_PORT)));
const HOST = flag('--host', '127.0.0.1');
const ZONE = flag('--zone', DEFAULT_ZONE);
const ANSWER = flag('--answer', DEFAULT_ANSWER);
const QUIET = process.argv.includes('--quiet');
const CHECK_ONLY = process.argv.includes('--check');

if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  console.error(`✖ port invalide : ${flag('--port')}`);
  process.exit(2);
}

/** Ligne unique, copiable telle quelle : c'est la seule étape sudo restante. */
const RESOLVER_FILE_COMMAND = `printf 'nameserver 127.0.0.1\\nport ${PORT}\\n' | sudo tee /etc/resolver/test`;

if (CHECK_ONLY) {
  const probe = await probeDevDns({ port: PORT, host: HOST, zone: ZONE, answer: ANSWER });
  if (probe.ok) {
    console.log(`✔ DNS de dev actif — ${probe.detail} (${HOST}:${PORT})`);
    process.exit(0);
  }
  console.error(`✖ Aucun résolveur de dev sur ${HOST}:${PORT} — ${probe.detail}`);
  process.exit(1);
}

const server = createDevDnsServer({ port: PORT, host: HOST, zone: ZONE, answer: ANSWER });

try {
  await server.listen();
} catch (error) {
  if (error.code === 'EADDRINUSE') {
    console.error(
      `✖ ${HOST}:${PORT} est déjà pris — un autre résolveur écoute déjà.\n` +
        '  5353 est le port mDNS de macOS (toujours occupé) : utilisez --port 15353.\n' +
        '  Soit macOS consulte déjà ce port (tant mieux), soit arrêtez le processus avant de relancer.'
    );
  } else if (error.code === 'EACCES') {
    console.error(
      `✖ ${HOST}:${PORT} exige des privilèges sur ce poste.\n` +
        `  Relancez sur un port haut : node scripts/dev-dns.mjs --port 15353\n` +
        `  puis, une seule fois : ${RESOLVER_FILE_COMMAND.replace(`port ${PORT}`, 'port 15353')}`
    );
  } else {
    console.error(`✖ résolveur DNS de dev : ${error.message}`);
  }
  process.exit(1);
}

if (!QUIET) {
  console.log(`✔ DNS de dev : *.${ZONE} et ${ZONE} → ${ANSWER} sur ${HOST}:${PORT}`);
  console.log('  (AAAA → NODATA, tout autre nom → NXDOMAIN, aucune requête relayée)');
  console.log('  Pour que macOS le consulte — une seule fois :');
  console.log(`    ${RESOLVER_FILE_COMMAND}`);
  console.log(`  Vérifier ensuite : dscacheutil -q host -a name jean.${ZONE}`);
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    if (!QUIET) console.log(`\n… arrêt du DNS de dev (${server.served} requête(s) servie(s))`);
    server.close().then(() => process.exit(0));
  });
}

process.on('uncaughtException', (error) => {
  console.error(`✖ DNS de dev : ${error.message}`);
  process.exit(1);
});

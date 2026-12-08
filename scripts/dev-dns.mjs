#!/usr/bin/env node
// =====================================================================
// 🌐 dev-dns.mjs — résolveur DNS de dev : `*.qoe.test` → 127.0.0.1
// =====================================================================
// Pourquoi : `/etc/hosts` n'a pas de joker. `qoe.test` résout (ligne écrite
// par `scripts/dev-up.sh` / à la main) mais `jean.qoe.test` reste NXDOMAIN,
// alors que Caddy (`http://*.qoe.test`) et l'app tenants savent parfaitement
// servir ce `Host`. Résultat mesuré le 2026-12-08 : un tenant arbitraire est
// joignable en `curl --resolve` mais pas dans un navigateur.
//
// Ce serveur répond A → 127.0.0.1 pour la zone, NXDOMAIN pour le reste, sans
// aucune dépendance (dgram + logique pure de `scripts/lib/dev-dns.mjs`).
// macOS ne le consulte qu'après l'écriture de `/etc/resolver/test` (une seule
// commande sudo, affichée au démarrage). dnsmasq n'est pas nécessaire.
//
// Usage :
//   node scripts/dev-dns.mjs                 # 127.0.0.1:53 (le port de macOS)
//   node scripts/dev-dns.mjs --port 5353     # port non privilégié (résolveur « port 5353 »)
//   node scripts/dev-dns.mjs --zone qoe.test --answer 127.0.0.1 --quiet
// =====================================================================

import dgram from 'node:dgram';

import { DEFAULT_ANSWER, DEFAULT_ZONE, RCODE, answerQuery, isQuery } from './lib/dev-dns.mjs';

function flag(name, fallback = undefined) {
  const index = process.argv.indexOf(name);
  if (index === -1) return fallback;
  const value = process.argv[index + 1];
  return value && !value.startsWith('--') ? value : fallback;
}

const PORT = Number(flag('--port', '53'));
const HOST = flag('--host', '127.0.0.1');
const ZONE = flag('--zone', DEFAULT_ZONE);
const ANSWER = flag('--answer', DEFAULT_ANSWER);
const QUIET = process.argv.includes('--quiet');

if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  console.error(`✖ port invalide : ${flag('--port')}`);
  process.exit(2);
}

const resolverFile = PORT === 53 ? 'nameserver 127.0.0.1' : `nameserver 127.0.0.1\nport ${PORT}`;
const sudoCommand = `sudo tee /etc/resolver/test >/dev/null <<'EOF'\n${resolverFile}\nEOF`;

const socket = dgram.createSocket('udp4');
let served = 0;

socket.on('message', (message, remote) => {
  if (!isQuery(message)) return;
  const response = answerQuery(message, { zone: ZONE, answer: ANSWER });
  if (!response) return;
  served += 1;
  socket.send(response, remote.port, remote.address, () => {});
});

socket.on('error', (error) => {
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
        `  puis, une seule fois : sudo tee /etc/resolver/test avec « nameserver 127.0.0.1 » + « port 15353 ».`
    );
  } else {
    console.error(`✖ résolveur DNS de dev : ${error.message}`);
  }
  process.exit(1);
});

socket.bind(PORT, HOST, () => {
  if (QUIET) return;
  console.log(`✔ DNS de dev : *.${ZONE} et ${ZONE} → ${ANSWER} sur ${HOST}:${PORT}`);
  console.log('  (AAAA → NODATA, tout autre nom → NXDOMAIN, aucune requête relayée)');
  console.log('  Pour que macOS le consulte — une seule fois :');
  for (const line of sudoCommand.split('\n')) console.log(`    ${line}`);
  console.log(`  Vérifier ensuite : dscacheutil -q host -a name jean.${ZONE}`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    if (!QUIET) console.log(`\n… arrêt du DNS de dev (${served} requête(s) servie(s))`);
    socket.close(() => process.exit(0));
  });
}

// Une réponse NXDOMAIN explicite évite d'attendre le timeout du client.
process.on('uncaughtException', (error) => {
  console.error(`✖ DNS de dev : ${error.message}`);
  process.exit(1);
});

export { RCODE };

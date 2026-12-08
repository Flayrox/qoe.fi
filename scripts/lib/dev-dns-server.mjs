// =====================================================================
// 🌐 dev-dns-server.mjs — transport du résolveur de dev (sockets réels)
// =====================================================================
// `dev-dns.mjs` calcule les paquets, ce module les transporte : serveur UDP
// (`createDevDnsServer`) et sonde cliente (`queryDevDns`). Séparé du CLI pour
// deux raisons concrètes :
//   1. `scripts/dev-dns.mjs` reste mince (arguments, messages, cycle de vie) ;
//   2. le câblage `dgram` devient testable — port éphémère, vraie requête,
//      `close()` propre — sans lancer le serveur de dev ni toucher au port 53.
//
// La sonde sert aussi de **détection d'idempotence** à `scripts/dev-up.sh` :
// on ne teste pas « le port est ouvert » (n'importe qui peut l'écouter) mais
// « un résolveur répond la bonne adresse pour la zone ».

import dgram from 'node:dgram';

import {
  DEFAULT_ANSWER,
  DEFAULT_ZONE,
  answerQuery,
  encodeQuery,
  isQuery,
  readResponse,
} from './dev-dns.mjs';

/** Port par défaut du résolveur de dev : 53 exige des privilèges, 5353 est mDNS. */
export const DEFAULT_DEV_DNS_PORT = 15353;

const PROBE_TIMEOUT_MS = 700;

/**
 * Serveur DNS UDP du dev.
 * `port: 0` demande un port éphémère (tests) ; `listen()` rend l'adresse
 * réellement liée, ce qui évite de coder un port en dur dans un test.
 */
export function createDevDnsServer({ port = 0, host = '127.0.0.1', zone, answer } = {}) {
  const socket = dgram.createSocket('udp4');
  let served = 0;

  socket.on('message', (message, remote) => {
    if (!isQuery(message)) return;
    const response = answerQuery(message, { zone, answer });
    if (!response) return;
    served += 1;
    socket.send(response, remote.port, remote.address, () => {});
  });

  return {
    get served() {
      return served;
    },
    listen() {
      return new Promise((resolve, reject) => {
        const onError = (error) => reject(error);
        socket.once('error', onError);
        socket.bind(port, host, () => {
          socket.removeListener('error', onError);
          resolve(socket.address());
        });
      });
    },
    close() {
      return new Promise((resolve) => {
        try {
          socket.close(() => resolve());
        } catch {
          resolve(); // déjà fermé : `close()` reste idempotent
        }
      });
    },
  };
}

/**
 * Envoie une vraie requête DNS à un résolveur et rend `{ rcode, answers }`,
 * ou `{ error }` (timeout, socket, paquet illisible).
 */
export function queryDevDns({
  name,
  port = DEFAULT_DEV_DNS_PORT,
  host = '127.0.0.1',
  timeoutMs = PROBE_TIMEOUT_MS,
} = {}) {
  return new Promise((resolve) => {
    const socket = dgram.createSocket('udp4');
    let settled = false;

    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        socket.close();
      } catch {
        // socket déjà fermé
      }
      resolve(result);
    };

    const timer = setTimeout(() => finish({ error: 'ETIMEOUT' }), timeoutMs);

    socket.once('error', (error) => finish({ error: error?.code ?? 'ESOCKET' }));
    socket.once('message', (message) => {
      const response = readResponse(message);
      if (!response) return finish({ error: 'ERESPONSE' });
      finish({
        rcode: response.rcode,
        answers: response.answers.filter((entry) => entry.address).map((entry) => entry.address),
      });
    });

    const query = encodeQuery(name ?? `probe.${DEFAULT_ZONE}`);
    socket.send(query, port, host, (error) => {
      if (error) finish({ error: error?.code ?? 'ESEND' });
    });
  });
}

/** Sonde « le résolveur de dev répond-il la bonne adresse pour la zone ? ». */
export async function probeDevDns({
  port = DEFAULT_DEV_DNS_PORT,
  host = '127.0.0.1',
  zone = DEFAULT_ZONE,
  answer = DEFAULT_ANSWER,
} = {}) {
  const name = `probe.${zone}`;
  const result = await queryDevDns({ name, host, port });
  if (result.error) return { ok: false, name, detail: result.error };
  const address = result.answers[0] ?? null;
  return {
    ok: result.rcode === 0 && address === answer,
    name,
    address,
    rcode: result.rcode,
    detail:
      result.rcode === 0
        ? `${name} → ${address ?? '<aucune réponse>'}`
        : `${name} → rcode ${result.rcode}`,
  };
}

// =====================================================================
// 🌐 dev-dns.mjs — logique pure du résolveur wildcard `*.qoe.test`
// =====================================================================
// macOS ne connaît PAS de joker dans `/etc/hosts` : `qoe.test` résout (ligne
// explicite) mais `jean.qoe.test` reste NXDOMAIN. Conséquence mesurée le
// 2026-12-08 : Caddy et l'app servent très bien `Host: jean.qoe.test`, mais le
// navigateur ne peut pas y aller — seul `lvh.me` (DNS public à joker) marche.
//
// Ce module ne fait que calculer la réponse DNS (pur, testé). Le serveur UDP
// vit dans `scripts/dev-dns.mjs` ; macOS ne le consultera qu'une fois
// `/etc/resolver/test` écrit (une commande sudo, documentée à l'affichage).
//
// Politique, volontairement minimaliste :
//   - `qoe.test` et `*.qoe.test` + type A → 127.0.0.1 (TTL 1 s) ;
//   - même zone en AAAA → NODATA (pas d'IPv6 : le client retombe sur A) ;
//   - tout autre nom → NXDOMAIN (on ne relaie rien, on ne résout que la zone) ;
//   - question illisible → FORMERR, jamais d'exception ni de crash.

export const DEFAULT_ZONE = 'qoe.test';
export const DEFAULT_ANSWER = '127.0.0.1';

/** TTL volontairement court : un sous-domaine créé « maintenant » doit répondre. */
export const DEFAULT_TTL_SECONDS = 1;

const TYPE_A = 1;
const TYPE_AAAA = 28;
const CLASS_IN = 1;

/** Codes de réponse DNS utilisés ici. */
export const RCODE = { NOERROR: 0, FORMERR: 1, NXDOMAIN: 3 };

const HEADER_BYTES = 12;

/** Le nom appartient-il à la zone (apex compris) ? Insensible à la casse et au point final. */
export function inZone(name, zone = DEFAULT_ZONE) {
  const normalizedName = String(name ?? '')
    .trim()
    .toLowerCase()
    .replace(/\.$/, '');
  const normalizedZone = String(zone ?? '')
    .trim()
    .toLowerCase()
    .replace(/\.$/, '');
  if (!normalizedName || !normalizedZone) return false;
  return normalizedName === normalizedZone || normalizedName.endsWith(`.${normalizedZone}`);
}

/**
 * Lit l'unique question d'un paquet DNS.
 * `null` quand le paquet est tronqué, compressé (inattendu dans une question)
 * ou ne porte pas exactement une question : l'appelant répond alors FORMERR.
 */
export function readQuestion(packet) {
  if (!Buffer.isBuffer(packet) || packet.length < HEADER_BYTES) return null;
  if (packet.readUInt16BE(4) !== 1) return null;

  let offset = HEADER_BYTES;
  const labels = [];
  for (;;) {
    if (offset >= packet.length) return null;
    const length = packet[offset];
    if (length === 0) {
      offset += 1;
      break;
    }
    // 0b11xxxxxx = pointeur de compression : jamais valide dans une question.
    if ((length & 0xc0) !== 0) return null;
    offset += 1;
    if (offset + length > packet.length) return null;
    labels.push(packet.subarray(offset, offset + length).toString('ascii'));
    offset += length;
  }

  if (offset + 4 > packet.length) return null;
  return {
    name: labels.join('.'),
    type: packet.readUInt16BE(offset),
    class: packet.readUInt16BE(offset + 2),
    questionEnd: offset + 4,
  };
}

/** Construit un enregistrement A dont le nom pointe sur la question (offset 12). */
function answerRecord(address, ttlSeconds) {
  const octets = address.split('.').map(Number);
  const record = Buffer.alloc(16);
  record.writeUInt16BE(0xc00c, 0); // pointeur vers le QNAME de la question
  record.writeUInt16BE(TYPE_A, 2);
  record.writeUInt16BE(CLASS_IN, 4);
  record.writeUInt32BE(ttlSeconds, 6);
  record.writeUInt16BE(4, 10);
  octets.forEach((octet, index) => {
    record.writeUInt8(octet, 12 + index);
  });
  return record;
}

/** Réponse DNS complète : en-tête + question recopiée + réponses éventuelles. */
function respond(packet, question, { rcode = RCODE.NOERROR, answers = [] } = {}) {
  const header = Buffer.alloc(HEADER_BYTES);
  packet.copy(header, 0, 0, 2); // ID de la requête
  const requestFlags = packet.readUInt16BE(2);
  const responseFlags =
    0x8000 | // QR : c'est une réponse
    (requestFlags & 0x0100) | // RD recopié
    0x0080 | // RA : nous ne relayons rien, on répond localement
    rcode;
  header.writeUInt16BE(responseFlags, 2);
  header.writeUInt16BE(1, 4); // QDCOUNT
  header.writeUInt16BE(answers.length, 6); // ANCOUNT
  header.writeUInt16BE(0, 8);
  header.writeUInt16BE(0, 10);
  return Buffer.concat([header, question, ...answers]);
}

/**
 * Réponse à un paquet DNS, ou `null` s'il est inexploitable (moins d'un
 * en-tête) : l'appelant ignore alors le datagramme au lieu de crasher.
 */
export function answerQuery(packet, options = {}) {
  const zone = options.zone ?? DEFAULT_ZONE;
  const address = options.answer ?? DEFAULT_ANSWER;
  const ttl = options.ttl ?? DEFAULT_TTL_SECONDS;

  if (!Buffer.isBuffer(packet) || packet.length < HEADER_BYTES) return null;

  const question = readQuestion(packet);
  if (!question) {
    // Répondre quand même l'erreur de format, question vide.
    const empty = Buffer.alloc(0);
    const response = respond(packet, empty, { rcode: RCODE.FORMERR });
    response.writeUInt16BE(0, 4); // QDCOUNT = 0 : aucune question valide
    return response;
  }

  const questionBytes = packet.subarray(HEADER_BYTES, question.questionEnd);

  if (question.class !== CLASS_IN || !inZone(question.name, zone)) {
    return respond(packet, questionBytes, { rcode: RCODE.NXDOMAIN });
  }

  if (question.type === TYPE_A) {
    return respond(packet, questionBytes, { answers: [answerRecord(address, ttl)] });
  }

  // AAAA (et tout autre type) : NODATA explicite — NOERROR, zéro réponse.
  // Le navigateur retombe sur A sans délai au lieu d'attendre un timeout.
  return respond(packet, questionBytes, { answers: [] });
}

/** Vrai si le paquet est une requête DNS lisible (utilisé par les logs). */
export function isQuery(packet) {
  return (
    Buffer.isBuffer(packet) &&
    packet.length >= HEADER_BYTES &&
    (packet.readUInt16BE(2) & 0x8000) === 0
  );
}

/**
 * Encode une requête DNS minimale (une question, RD activé).
 * Vit ici, et pas dans le client : c'est le pendant exact de `readQuestion`,
 * donc testable sans ouvrir de socket.
 */
export function encodeQuery(name, type = TYPE_A, id = 0x1234) {
  const header = Buffer.alloc(HEADER_BYTES);
  header.writeUInt16BE(id & 0xffff, 0);
  header.writeUInt16BE(0x0100, 2); // RD
  header.writeUInt16BE(1, 4); // QDCOUNT

  const labels = String(name ?? '')
    .replace(/\.$/, '')
    .split('.')
    .filter(Boolean)
    .map((label) => {
      const bytes = Buffer.from(label, 'ascii');
      return Buffer.concat([Buffer.from([bytes.length]), bytes]);
    });

  const tail = Buffer.alloc(5);
  tail.writeUInt8(0, 0); // fin du QNAME
  tail.writeUInt16BE(type, 1);
  tail.writeUInt16BE(CLASS_IN, 3);

  return Buffer.concat([header, ...labels, tail]);
}

/** Saut d'un nom (littéral ou compressé) ; décalage suivant, `null` si tronqué. */
function skipName(packet, start) {
  let offset = start;
  for (;;) {
    if (offset >= packet.length) return null;
    const length = packet[offset];
    if ((length & 0xc0) === 0xc0) return offset + 2 > packet.length ? null : offset + 2;
    if (length === 0) return offset + 1;
    offset += 1 + length;
  }
}

/**
 * Lit une réponse DNS (rcode + réponses A). Miroir de `answerQuery`, utilisé
 * par la sonde de `dev-up.sh` et par le test socket : `null` si illisible.
 */
export function readResponse(packet) {
  if (!Buffer.isBuffer(packet) || packet.length < HEADER_BYTES) return null;
  const questionCount = packet.readUInt16BE(4);
  const answerCount = packet.readUInt16BE(6);

  let offset = HEADER_BYTES;
  for (let index = 0; index < questionCount; index += 1) {
    const next = skipName(packet, offset);
    if (next === null || next + 4 > packet.length) return null;
    offset = next + 4;
  }

  const answers = [];
  for (let index = 0; index < answerCount; index += 1) {
    const next = skipName(packet, offset);
    if (next === null || next + 10 > packet.length) return null;
    const type = packet.readUInt16BE(next);
    const dataLength = packet.readUInt16BE(next + 8);
    if (next + 10 + dataLength > packet.length) return null;
    const data = packet.subarray(next + 10, next + 10 + dataLength);
    answers.push(
      type === TYPE_A && dataLength === 4 ? { type, address: [...data].join('.') } : { type }
    );
    offset = next + 10 + dataLength;
  }

  return { id: packet.readUInt16BE(0), rcode: packet.readUInt16BE(2) & 0x000f, answers };
}

export { TYPE_A, TYPE_AAAA };

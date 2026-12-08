import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_ANSWER,
  DEFAULT_ZONE,
  RCODE,
  TYPE_A,
  TYPE_AAAA,
  answerQuery,
  inZone,
  isQuery,
  readQuestion,
} from './dev-dns.mjs';

/** Construit une requête DNS minimale (une question, RD activé). */
function encodeQuery(name, type = TYPE_A, id = 0x1234) {
  const header = Buffer.alloc(12);
  header.writeUInt16BE(id, 0);
  header.writeUInt16BE(0x0100, 2); // RD
  header.writeUInt16BE(1, 4); // QDCOUNT

  const labels = name.split('.').filter(Boolean);
  const parts = labels.map((label) => {
    const bytes = Buffer.from(label, 'ascii');
    return Buffer.concat([Buffer.from([bytes.length]), bytes]);
  });

  const tail = Buffer.alloc(5);
  tail.writeUInt8(0, 0); // fin du QNAME
  tail.writeUInt16BE(type, 1);
  tail.writeUInt16BE(1, 3); // classe IN

  return Buffer.concat([header, ...parts, tail]);
}

function readAnswers(response) {
  const ancount = response.readUInt16BE(6);
  const answers = [];
  let offset = 12;
  // Sauter la question.
  while (response[offset] !== 0) offset += response[offset] + 1;
  offset += 5;
  for (let index = 0; index < ancount; index += 1) {
    const type = response.readUInt16BE(offset + 2);
    const ttl = response.readUInt32BE(offset + 6);
    const length = response.readUInt16BE(offset + 10);
    const data = response.subarray(offset + 12, offset + 12 + length);
    answers.push({ type, ttl, data });
    offset += 12 + length;
  }
  return answers;
}

describe('inZone', () => {
  it('accepte l’apex, les sous-domaines, la casse et le point final', () => {
    for (const name of [
      'qoe.test',
      'jean.qoe.test',
      'a.b.qoe.test',
      'JEAN.Qoe.Test',
      'jean.qoe.test.',
    ]) {
      assert.equal(inZone(name, DEFAULT_ZONE), true, name);
    }
  });

  it('refuse les suffixes trompeurs et les zones étrangères', () => {
    for (const name of [
      'notqoe.test',
      'xqoe.test',
      'qoe.test.attacker.com',
      'evil.qoe.test.attacker.com',
      'qoe.test.evil.com',
      'qoe.fi',
      '',
    ]) {
      assert.equal(inZone(name, DEFAULT_ZONE), false, name);
    }
  });
});

describe('readQuestion', () => {
  it('lit le nom, le type et la classe', () => {
    const question = readQuestion(encodeQuery('jean.qoe.test', TYPE_A));
    assert.equal(question.name, 'jean.qoe.test');
    assert.equal(question.type, TYPE_A);
    assert.equal(question.class, 1);
  });

  it('renvoie null sur un paquet tronqué ou compressé', () => {
    assert.equal(readQuestion(Buffer.from([0, 1, 2])), null);
    assert.equal(readQuestion(null), null);

    const compressed = encodeQuery('jean.qoe.test');
    compressed[12] = 0xc0; // pointeur de compression dans la question
    assert.equal(readQuestion(compressed), null);
  });

  it('renvoie null si le nombre de questions n’est pas 1', () => {
    const query = encodeQuery('jean.qoe.test');
    query.writeUInt16BE(2, 4);
    assert.equal(readQuestion(query), null);
  });
});

describe('answerQuery', () => {
  it('résout un sous-domaine arbitraire vers 127.0.0.1', () => {
    const response = answerQuery(encodeQuery('jean.qoe.test'));
    assert.ok(response);
    assert.equal(response.readUInt16BE(0), 0x1234, 'ID recopié');
    assert.equal(response.readUInt16BE(2) & 0x8000, 0x8000, 'bit QR');
    assert.equal(response.readUInt16BE(2) & 0x000f, RCODE.NOERROR);
    assert.equal(response.readUInt16BE(4), 1, 'question recopiée');
    const [answer] = readAnswers(response);
    assert.equal(answer.type, TYPE_A);
    assert.equal(answer.data.join('.'), DEFAULT_ANSWER);
    assert.equal(answer.ttl, 1);
  });

  it('résout aussi l’apex et un sous-domaine à plusieurs niveaux', () => {
    for (const name of ['qoe.test', 'a.b.qoe.test', '5kmdumatin5033.qoe.test']) {
      const [answer] = readAnswers(answerQuery(encodeQuery(name)));
      assert.equal(answer?.data.join('.'), DEFAULT_ANSWER, name);
    }
  });

  it('ne résout que la zone configurée', () => {
    const foreign = answerQuery(encodeQuery('example.com'));
    assert.equal(foreign.readUInt16BE(2) & 0x000f, RCODE.NXDOMAIN);
    assert.equal(foreign.readUInt16BE(6), 0, 'aucune réponse');

    const custom = answerQuery(encodeQuery('jean.lvh.me'), { zone: 'lvh.me' });
    const [answer] = readAnswers(custom);
    assert.equal(answer.data.join('.'), DEFAULT_ANSWER);
  });

  it('répond NODATA (NOERROR, zéro réponse) en AAAA pour ne pas retarder le client', () => {
    const response = answerQuery(encodeQuery('jean.qoe.test', TYPE_AAAA));
    assert.equal(response.readUInt16BE(2) & 0x000f, RCODE.NOERROR);
    assert.equal(response.readUInt16BE(6), 0);
  });

  it('répond FORMERR à une question illisible, sans jeter', () => {
    const response = answerQuery(encodeQuery('jean.qoe.test').subarray(0, 14));
    assert.equal(response.readUInt16BE(2) & 0x000f, RCODE.FORMERR);
    assert.equal(response.readUInt16BE(4), 0, 'QDCOUNT remis à 0');
  });

  it('ignore un datagramme plus court qu’un en-tête', () => {
    assert.equal(answerQuery(Buffer.from([1, 2, 3])), null);
    assert.equal(answerQuery(Buffer.alloc(0)), null);
  });

  it('ne traite jamais une réponse comme une question', () => {
    const response = answerQuery(encodeQuery('jean.qoe.test'));
    assert.equal(isQuery(response), false);
    assert.equal(isQuery(encodeQuery('jean.qoe.test')), true);
  });
});

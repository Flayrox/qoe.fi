import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_ANSWER,
  DEFAULT_ZONE,
  RCODE,
  TYPE_A,
  TYPE_AAAA,
  answerQuery,
  encodeQuery,
  inZone,
  isQuery,
  readQuestion,
  readResponse,
} from './dev-dns.mjs';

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

describe('encodeQuery / readQuestion', () => {
  it('lit le nom, le type et la classe de sa propre requête', () => {
    const question = readQuestion(encodeQuery('jean.qoe.test', TYPE_A));
    assert.equal(question.name, 'jean.qoe.test');
    assert.equal(question.type, TYPE_A);
    assert.equal(question.class, 1);
  });

  it('normalise le point final et le type demandé', () => {
    const question = readQuestion(encodeQuery('jean.qoe.test.', TYPE_AAAA));
    assert.equal(question.name, 'jean.qoe.test');
    assert.equal(question.type, TYPE_AAAA);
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
    const response = answerQuery(encodeQuery('jean.qoe.test', TYPE_A, 0x1234));
    assert.ok(response);
    assert.equal(response.readUInt16BE(0), 0x1234, 'ID recopié');
    assert.equal(response.readUInt16BE(2) & 0x8000, 0x8000, 'bit QR');
    assert.equal(response.readUInt16BE(2) & 0x000f, RCODE.NOERROR);
    assert.equal(response.readUInt16BE(4), 1, 'question recopiée');

    const parsed = readResponse(response);
    assert.equal(parsed.rcode, RCODE.NOERROR);
    assert.deepEqual(parsed.answers, [{ type: TYPE_A, address: DEFAULT_ANSWER }]);
  });

  it('résout aussi l’apex et un sous-domaine à plusieurs niveaux', () => {
    for (const name of ['qoe.test', 'a.b.qoe.test', '5kmdumatin5033.qoe.test']) {
      const parsed = readResponse(answerQuery(encodeQuery(name)));
      assert.equal(parsed.answers[0]?.address, DEFAULT_ANSWER, name);
    }
  });

  it('ne résout que la zone configurée', () => {
    const foreign = readResponse(answerQuery(encodeQuery('example.com')));
    assert.equal(foreign.rcode, RCODE.NXDOMAIN);
    assert.deepEqual(foreign.answers, []);

    const custom = readResponse(answerQuery(encodeQuery('jean.lvh.me'), { zone: 'lvh.me' }));
    assert.equal(custom.answers[0].address, DEFAULT_ANSWER);
  });

  it('répond NODATA (NOERROR, zéro réponse) en AAAA pour ne pas retarder le client', () => {
    const parsed = readResponse(answerQuery(encodeQuery('jean.qoe.test', TYPE_AAAA)));
    assert.equal(parsed.rcode, RCODE.NOERROR);
    assert.deepEqual(parsed.answers, []);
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

describe('readResponse', () => {
  it('relit un NXDOMAIN sans réponse', () => {
    const parsed = readResponse(answerQuery(encodeQuery('example.com')));
    assert.equal(parsed.rcode, RCODE.NXDOMAIN);
    assert.deepEqual(parsed.answers, []);
  });

  it('renvoie null sur un paquet tronqué', () => {
    const response = answerQuery(encodeQuery('jean.qoe.test'));
    assert.equal(readResponse(response.subarray(0, 20)), null);
    assert.equal(readResponse(Buffer.alloc(0)), null);
  });
});

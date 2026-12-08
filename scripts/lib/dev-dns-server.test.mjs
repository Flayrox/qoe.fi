// =====================================================================
// 🧪 dev-dns-server.test.mjs — test d'intégration du transport DNS de dev
// =====================================================================
// Les tests de `dev-dns.test.mjs` couvrent le calcul des paquets ; celui-ci
// couvre le câblage `dgram` : bind réel sur port éphémère, vraie requête
// loopback, réponse, rcode, puis arrêt propre. Casser `socket.send`,
// `isQuery` ou `close()` fait échouer ces cas.
//
// ⚠️ Tout serveur créé passe par `makeServer()` et est fermé par le hook
// `after` : un test qui échoue AVANT son `close()` ne doit pas laisser de
// socket ouvert, sinon `node --test` ne rend jamais la main (mesuré le
// 2026-12-08 : un run muté restait vivant indéfiniment).

import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import { DEFAULT_ANSWER } from './dev-dns.mjs';
import { createDevDnsServer, probeDevDns, queryDevDns } from './dev-dns-server.mjs';

describe('serveur DNS de dev (socket réel)', () => {
  const servers = [];
  let server;
  let port;

  const makeServer = (options) => {
    const created = createDevDnsServer(options);
    servers.push(created);
    return created;
  };

  before(async () => {
    server = makeServer({ port: 0 });
    const address = await server.listen();
    port = address.port;
  });

  after(async () => {
    await Promise.all(servers.map((entry) => entry.close()));
  });

  it('résout un sous-domaine arbitraire sur la boucle locale', async () => {
    const response = await queryDevDns({ name: 'jean.qoe.test', port });

    assert.equal(response.error, undefined);
    assert.equal(response.rcode, 0);
    assert.deepEqual(response.answers, [DEFAULT_ANSWER]);
    assert.equal(server.served, 1);
  });

  it('sert plusieurs noms sans état partagé', async () => {
    const names = ['randomuser.qoe.test', 'a.b.qoe.test', 'qoe.test'];
    const responses = await Promise.all(names.map((name) => queryDevDns({ name, port })));

    for (const response of responses) {
      assert.deepEqual(response.answers, [DEFAULT_ANSWER]);
    }
    assert.equal(server.served, 4);
  });

  it('répond NXDOMAIN hors zone, sans réponse A', async () => {
    const response = await queryDevDns({ name: 'evil.qoe.test.attacker.com', port });

    assert.equal(response.rcode, 3);
    assert.deepEqual(response.answers, []);
  });

  it('sonde d’idempotence : OK quand le résolveur répond, KO sur un port muet', async () => {
    const active = await probeDevDns({ port });
    assert.equal(active.ok, true);
    assert.match(active.detail, /probe\.qoe\.test → 127\.0\.0\.1/);

    const silent = await probeDevDns({ port: port + 1, timeoutMs: 200 });
    assert.equal(silent.ok, false);
    assert.match(silent.detail, /ETIMEOUT|ECONNREFUSED|ESOCKET/);
  });

  it('libère le port après close (pas de doublon ni de fuite)', async () => {
    await server.close();

    const second = makeServer({ port });
    const address = await second.listen();
    assert.equal(address.port, port);

    const response = await queryDevDns({ name: 'libre.qoe.test', port });
    assert.deepEqual(response.answers, [DEFAULT_ANSWER]);

    await second.close();
    // `close()` reste idempotent : un second appel ne doit pas jeter.
    await second.close();
  });
});

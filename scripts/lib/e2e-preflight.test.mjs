import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  applyResults,
  buildPlan,
  checkHostNames,
  DEFAULT_DEV_DNS_PORT,
  describeDevDns,
  exitCodeOf,
  formatReport,
  isLoopbackAddress,
  parseRedisTarget,
  parseResolverFile,
  PREFLIGHT_HOSTS,
  resolverFileCommand,
  summarize,
} from './e2e-preflight.mjs';

const dnsAllLoopback = (address = '127.0.0.1') =>
  Object.fromEntries(PREFLIGHT_HOSTS.map((entry) => [entry.host, { address }]));

const healthyResults = () => ({
  dns: dnsAllLoopback(),
  gotrue: { status: 401 },
  redis: { open: true },
  'dev-dns': {
    probe: { ok: true, detail: 'probe.qoe.test → 127.0.0.1' },
    resolverFile: { present: true, nameserver: '127.0.0.1', port: DEFAULT_DEV_DNS_PORT },
  },
});

describe('parseRedisTarget', () => {
  it('retombe sur le défaut de l’API Go quand REDIS_URL est absent', () => {
    assert.deepEqual(parseRedisTarget(undefined), {
      host: 'localhost',
      port: 6379,
      url: 'redis://localhost:6379',
      invalid: false,
    });
  });

  it('lit l’hôte et le port réels, y compris avec identifiants', () => {
    assert.deepEqual(parseRedisTarget('redis://:secret@127.0.0.1:6380/0'), {
      host: '127.0.0.1',
      port: 6380,
      url: 'redis://:secret@127.0.0.1:6380/0',
      invalid: false,
    });
  });

  it('signale une valeur illisible au lieu de la confondre avec une absence', () => {
    const target = parseRedisTarget('pas-une-url');
    assert.equal(target.invalid, true);
    assert.equal(target.port, 6379);
    assert.equal(parseRedisTarget('http://127.0.0.1:6379').invalid, true);
  });
});

describe('checkHostNames', () => {
  it('normalise les deux formats déclarés ({ host } et chaînes)', () => {
    const plan = buildPlan({});
    assert.deepEqual(checkHostNames(plan.checks.find((check) => check.id === 'dns')), [
      'lvh.me',
      'admin.lvh.me',
      'studio.lvh.me',
      'e2e-tenant.lvh.me',
    ]);
    // Le diagnostic DNS de dev ne sonde plus /etc/hosts : il interroge le
    // résolveur et lit /etc/resolver/test.
    assert.deepEqual(checkHostNames(plan.checks.find((check) => check.id === 'dev-dns')), []);
  });
});

describe('isLoopbackAddress', () => {
  it('accepte toutes les boucles locales', () => {
    for (const address of ['127.0.0.1', '127.10.0.2', '::1', '::ffff:127.0.0.1']) {
      assert.equal(isLoopbackAddress(address), true, address);
    }
  });

  it('refuse une adresse publique, vide ou proche', () => {
    for (const address of ['10.0.0.1', '116.203.158.47', '127.0.0.1.evil.test', '']) {
      assert.equal(isLoopbackAddress(address), false, address);
    }
  });
});

describe('buildPlan', () => {
  it('bloque sur le DNS et GoTrue en local, avertit sur Redis', () => {
    const plan = buildPlan({});
    const byId = Object.fromEntries(plan.checks.map((check) => [check.id, check]));
    assert.equal(plan.strict, false);
    assert.equal(byId.dns.severity, 'fail');
    assert.equal(byId.gotrue.severity, 'fail');
    assert.equal(byId.redis.severity, 'warn');
    assert.equal(byId['dev-dns'].severity, 'warn');
    assert.equal(byId['dev-dns'].port, DEFAULT_DEV_DNS_PORT);
    assert.match(byId['dev-dns'].repair, /sudo tee \/etc\/resolver\/test/);
    assert.equal(byId.gotrue.url, 'http://127.0.0.1:54321/auth/v1/health');
  });

  it('suit QOE_SUPABASE_PORT pour le relais', () => {
    const plan = buildPlan({ QOE_SUPABASE_PORT: '54400' });
    const gotrue = plan.checks.find((check) => check.id === 'gotrue');
    assert.equal(gotrue.url, 'http://127.0.0.1:54400/auth/v1/health');
  });

  it('promeut Redis en échec sous QOE_E2E_STRICT=1 (à l’évaluation, pas au plan)', () => {
    const results = { ...healthyResults(), redis: { open: false } };
    const promoted = applyResults(buildPlan({ QOE_E2E_STRICT: '1' }), results);
    const relaxed = applyResults(buildPlan({}), results);
    assert.equal(promoted.strict, true);
    assert.equal(promoted.checks.find((check) => check.id === 'redis').status, 'fail');
    assert.equal(relaxed.checks.find((check) => check.id === 'redis').status, 'warn');
  });

  it('en CI : GoTrue informatif (non monté), Redis jamais bloquant sans strict', () => {
    const plan = buildPlan({ CI: 'true' });
    assert.equal(plan.ci, true);
    assert.equal(plan.checks.find((check) => check.id === 'gotrue').severity, 'info');
    assert.equal(plan.checks.find((check) => check.id === 'redis').severity, 'warn');
  });
});

describe('applyResults', () => {
  it('un environnement sain ne produit ni échec ni avertissement', () => {
    const state = applyResults(buildPlan({}), healthyResults());
    assert.deepEqual(
      state.checks.map((check) => check.status),
      ['ok', 'ok', 'ok', 'ok']
    );
    assert.equal(exitCodeOf(state), 0);
    assert.match(formatReport(state), /Préflight e2e — 4 vérifications/);
  });

  it('nomme chaque hôte non résolu et la commande de réparation', () => {
    const results = healthyResults();
    results.dns = { ...dnsAllLoopback(), 'e2e-tenant.lvh.me': { error: 'ENOTFOUND' } };
    const state = applyResults(buildPlan({}), results);
    const dns = state.checks.find((check) => check.id === 'dns');
    assert.equal(dns.status, 'fail');
    assert.match(dns.detail, /e2e-tenant\.lvh\.me \(ENOTFOUND\)/);
    const report = formatReport(state);
    assert.match(report, /^✖ Préflight e2e bloqué — 1 échec/);
    assert.match(report, /sudo tee -a \/etc\/hosts/);
    assert.equal(exitCodeOf(state), 1);
  });

  it('refuse un hôte qui résout hors boucle locale', () => {
    const results = healthyResults();
    results.dns = { ...dnsAllLoopback(), 'admin.lvh.me': { address: '10.0.0.7' } };
    const dns = applyResults(buildPlan({}), results).checks.find((check) => check.id === 'dns');
    assert.equal(dns.status, 'fail');
    assert.match(dns.detail, /admin\.lvh\.me → 10\.0\.0\.7/);
  });

  it('accepte 401 (GoTrue répond sans apikey) et refuse une absence', () => {
    const okState = applyResults(buildPlan({}), healthyResults());
    assert.equal(okState.checks.find((check) => check.id === 'gotrue').status, 'ok');

    const broken = healthyResults();
    broken.gotrue = { error: 'ECONNREFUSED' };
    const gotrue = applyResults(buildPlan({}), broken).checks.find(
      (check) => check.id === 'gotrue'
    );
    assert.equal(gotrue.status, 'fail');
    assert.match(gotrue.detail, /ECONNREFUSED/);
    assert.match(gotrue.repair, /ensure-supabase-hetzner\.sh ensure/);
  });

  it('Redis absent : avertissement non bloquant, échec sous QOE_E2E_STRICT=1', () => {
    const results = healthyResults();
    results.redis = { open: false };

    const relaxed = applyResults(buildPlan({}), results);
    const redis = relaxed.checks.find((check) => check.id === 'redis');
    assert.equal(redis.status, 'warn');
    assert.equal(exitCodeOf(relaxed), 0);
    assert.match(formatReport(relaxed), /QOE_E2E_STRICT=1 en fait un échec/);

    const strict = applyResults(buildPlan({ QOE_E2E_STRICT: '1' }), results);
    assert.equal(exitCodeOf(strict), 1);
    assert.equal(summarize(strict).failed.length, 1);
  });

  it('en CI, GoTrue absent est seulement informatif et la run reste verte', () => {
    const results = healthyResults();
    results.redis = { open: false };
    results.gotrue = { error: 'ECONNREFUSED' };
    const state = applyResults(buildPlan({ CI: 'true' }), results);
    const byId = Object.fromEntries(state.checks.map((check) => [check.id, check]));
    assert.equal(byId.gotrue.status, 'info');
    assert.equal(byId.redis.status, 'warn');
    assert.equal(exitCodeOf(state), 0);
    assert.match(formatReport(state), /GoTrue n’est pas monté par les jobs e2e/);
  });
});

describe('parseResolverFile / resolverFileCommand', () => {
  it('lit nameserver + port, ignore les commentaires', () => {
    assert.deepEqual(parseResolverFile('# relais\nnameserver 127.0.0.1\nport 15353\n'), {
      nameserver: '127.0.0.1',
      port: 15353,
    });
    assert.deepEqual(parseResolverFile('nameserver 127.0.0.1'), {
      nameserver: '127.0.0.1',
      port: null,
    });
    assert.deepEqual(parseResolverFile(''), { nameserver: null, port: null });
  });

  it('produit la commande sudo exacte, sans ligne port quand le port est 53', () => {
    assert.equal(
      resolverFileCommand(DEFAULT_DEV_DNS_PORT),
      `printf 'nameserver 127.0.0.1\\nport ${DEFAULT_DEV_DNS_PORT}\\n' | sudo tee /etc/resolver/test`
    );
    assert.equal(
      resolverFileCommand(53),
      "printf 'nameserver 127.0.0.1\\n' | sudo tee /etc/resolver/test"
    );
  });
});

describe('qoe.test — diagnostic du résolveur de dev', () => {
  const active = { ok: true, detail: 'probe.qoe.test → 127.0.0.1' };
  const resolverFile = { present: true, nameserver: '127.0.0.1', port: DEFAULT_DEV_DNS_PORT };

  it('succès quand le résolveur répond ET que /etc/resolver/test pointe dessus', () => {
    const state = applyResults(buildPlan({}), healthyResults());
    const check = state.checks.find((item) => item.id === 'dev-dns');
    assert.equal(check.status, 'ok');
    assert.match(check.detail, /résolveur de dev :15353 \+ \/etc\/resolver\/test/);
    assert.equal(exitCodeOf(state), 0);
  });

  it('résolveur actif mais fichier absent : avertissement avec la commande sudo exacte', () => {
    const results = healthyResults();
    results['dev-dns'] = { probe: active, resolverFile: { present: false, error: 'ENOENT' } };
    const state = applyResults(buildPlan({}), results);
    const check = state.checks.find((item) => item.id === 'dev-dns');

    assert.equal(check.status, 'warn');
    assert.equal(exitCodeOf(state), 0, 'non bloquant');
    assert.match(check.detail, /\/etc\/resolver\/test absent/);
    const report = formatReport(state);
    assert.match(
      report,
      /printf 'nameserver 127\.0\.0\.1\\nport 15353\\n' \| sudo tee \/etc\/resolver\/test/
    );
  });

  it('fichier présent mais résolveur muet : avertissement qui nomme les deux causes', () => {
    const results = healthyResults();
    results['dev-dns'] = {
      probe: { ok: false, detail: 'probe.qoe.test → ETIMEOUT' },
      resolverFile,
    };
    const check = applyResults(buildPlan({}), results).checks.find((item) => item.id === 'dev-dns');

    assert.equal(check.status, 'warn');
    assert.match(check.detail, /aucun résolveur ne répond sur :15353/);
    assert.match(check.detail, /ETIMEOUT/);
  });

  it('fichier pointant ailleurs : avertissement explicite', () => {
    const mismatch = describeDevDns({
      probe: active,
      resolverFile: { present: true, nameserver: '127.0.0.1', port: 5353 },
      port: DEFAULT_DEV_DNS_PORT,
    });
    assert.equal(mismatch.ok, false);
    assert.match(mismatch.detail, /ne pointe pas sur 127\.0\.0\.1:15353/);
  });

  it('rien en place : avertissement qui rappelle lvh.me, sans échouer', () => {
    const results = healthyResults();
    results['dev-dns'] = {
      probe: { ok: false, detail: 'probe.qoe.test → ETIMEOUT' },
      resolverFile: { present: false },
    };
    const state = applyResults(buildPlan({}), results);
    const check = state.checks.find((item) => item.id === 'dev-dns');

    assert.equal(check.status, 'warn');
    assert.match(check.detail, /seul lvh\.me/);
    assert.equal(exitCodeOf(state), 0);
  });

  it('QOE_DEV_DNS_PORT et QOE_RESOLVER_DIR pilotent le plan', () => {
    const plan = buildPlan({ QOE_DEV_DNS_PORT: '15555', QOE_RESOLVER_DIR: '/tmp/resolver-test/' });
    const check = plan.checks.find((item) => item.id === 'dev-dns');
    assert.equal(check.port, 15555);
    assert.equal(check.resolverPath, '/tmp/resolver-test/test');
    assert.match(check.repair, /port 15555/);
  });

  it('QOE_E2E_STRICT=1 promeut l’avertissement en échec', () => {
    const results = healthyResults();
    results['dev-dns'] = {
      probe: { ok: false, detail: 'ETIMEOUT' },
      resolverFile: { present: false },
    };
    const state = applyResults(buildPlan({ QOE_E2E_STRICT: '1' }), results);
    assert.equal(state.checks.find((item) => item.id === 'dev-dns').status, 'fail');
    assert.equal(exitCodeOf(state), 1);
  });
});

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  applyResults,
  buildPlan,
  checkHostNames,
  exitCodeOf,
  formatReport,
  isLoopbackAddress,
  parseRedisTarget,
  PREFLIGHT_HOSTS,
  QOE_TEST_PROBE_HOST,
  summarize,
} from './e2e-preflight.mjs';

const dnsAllLoopback = (address = '127.0.0.1') =>
  Object.fromEntries(PREFLIGHT_HOSTS.map((entry) => [entry.host, { address }]));

const healthyResults = () => ({
  dns: dnsAllLoopback(),
  gotrue: { status: 401 },
  redis: { open: true },
  'qoe-test': {
    'qoe.test': { address: '127.0.0.1' },
    [QOE_TEST_PROBE_HOST]: { address: '127.0.0.1' },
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
    // Les hôtes de diagnostic étaient sondés `undefined` avant normalisation.
    assert.deepEqual(checkHostNames(plan.checks.find((check) => check.id === 'qoe-test')), [
      'qoe.test',
      QOE_TEST_PROBE_HOST,
    ]);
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
    assert.equal(byId['qoe-test'].severity, 'info');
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

describe('qoe.test — diagnostic du joker absent', () => {
  it('explique pourquoi qoe.test n’est pas l’origine du harnais', () => {
    const results = healthyResults();
    results['qoe-test'] = {
      'qoe.test': { address: '127.0.0.1' },
      [QOE_TEST_PROBE_HOST]: { error: 'ENOTFOUND' },
    };
    const check = applyResults(buildPlan({}), results).checks.find(
      (item) => item.id === 'qoe-test'
    );
    assert.equal(check.status, 'ok');
    assert.match(check.detail, /\/etc\/hosts n’a pas de joker/);
    assert.match(check.detail, /lvh\.me/);
  });

  it('reste informatif quand qoe.test est totalement absent', () => {
    const results = healthyResults();
    results['qoe-test'] = {
      'qoe.test': { error: 'ENOTFOUND' },
      [QOE_TEST_PROBE_HOST]: { error: 'ENOTFOUND' },
    };
    const state = applyResults(buildPlan({}), results);
    const check = state.checks.find((item) => item.id === 'qoe-test');
    assert.equal(check.status, 'ok');
    assert.equal(exitCodeOf(state), 0);
  });
});

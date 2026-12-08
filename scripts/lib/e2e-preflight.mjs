// =====================================================================
// 🧭 e2e-preflight.mjs — logique PURE du préflight du harnais e2e
// =====================================================================
// Le harnais ne peut être vert que si trois choses existent sur la machine :
//   1. `lvh.me` **et ses sous-domaines** résolvent vers la boucle locale ;
//   2. le stack Supabase de test/dev répond sur `127.0.0.1:54321` ;
//   3. Redis répond sur le `REDIS_URL` du run (dégradé s'il manque, en local).
//
// Sans (1), chaque spec meurt en `ERR_NAME_NOT_RESOLVED` ; sans (2), toutes
// les surfaces authentifiées retombent sur `/login` et les parcours de
// capture échouent en `net::ERR_ABORTED`. Ces pannes étaient jusqu'ici
// découvertes **spec par spec**, après un run de 40 minutes ; ce module les
// pronostique avant le premier navigateur, avec la commande de réparation
// exacte (message + commande, pas « vérifiez votre environnement »).
//
// Ce fichier ne fait AUCUNE E/S : il fabrique le plan, évalue les résultats
// des sondes et met en forme le rapport. `scripts/e2e-preflight.mjs` exécute
// les sondes (DNS, TCP, HTTP) et imprime `formatReport()`.

/** Redis par défaut de l'API Go (`apps/api/internal/config/config.go`). */
export const DEFAULT_REDIS_URL = 'redis://localhost:6379';

/** Port du relais loopback vers le stack Supabase de test/dev. */
export const DEFAULT_SUPABASE_PORT = 54321;

/**
 * Hôtes que le harnais sert réellement. Les middlewares canonicalisent
 * `localhost`/`127.0.0.1` vers `lvh.me` : un hôte qui ne résout pas rend la
 * spec correspondante inexécutable, quel que soit le port.
 */
export const PREFLIGHT_HOSTS = Object.freeze([
  { host: 'lvh.me', role: 'core, origine canonique' },
  { host: 'admin.lvh.me', role: 'console admin' },
  { host: 'studio.lvh.me', role: 'studio' },
  { host: 'e2e-tenant.lvh.me', role: 'sous-domaine tenant (wildcard)' },
]);

/** Hôte tenant volontairement arbitraire : prouve le joker du DNS. */
export const QOE_TEST_PROBE_HOST = 'e2e-tenant.qoe.test';

const HOSTS_REPAIR =
  "printf '127.0.0.1 lvh.me admin.lvh.me studio.lvh.me e2e-tenant.lvh.me\\n' | sudo tee -a /etc/hosts";

const ADDRESSES = new Set(['::1', '0:0:0:0:0:0:0:1', '::ffff:127.0.0.1']);

const flag = (value) => /^(1|true|yes|on)$/i.test(String(value ?? '').trim());

/**
 * Noms d'hôtes d'une vérification DNS, au format `{ host }` comme au format
 * chaîne (`dns-info`). Le runner sonde EXACTEMENT ces noms : sans cette
 * normalisation, une vérification déclarée en chaînes sondait `undefined`.
 */
export function checkHostNames(check) {
  return (check.hosts ?? []).map((entry) => (typeof entry === 'string' ? entry : entry.host));
}

/** Une adresse est-elle une boucle locale (`127.0.0.0/8`, `::1`) ? */
export function isLoopbackAddress(address) {
  const value = String(address ?? '').trim();
  if (!value) return false;
  if (ADDRESSES.has(value.toLowerCase())) return true;
  return /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(value);
}

/**
 * Cible Redis réellement contactée par l'API Go du run.
 * Une valeur absente ou illisible retombe sur le défaut Go, et le dit : une
 * URL invalide n'est pas « Redis absent », c'est une faute de configuration.
 */
export function parseRedisTarget(raw) {
  const value = String(raw ?? '').trim();
  if (!value) {
    return { host: 'localhost', port: 6379, url: DEFAULT_REDIS_URL, invalid: false };
  }
  let url;
  try {
    url = new URL(value);
  } catch {
    return { host: 'localhost', port: 6379, url: DEFAULT_REDIS_URL, invalid: true, raw: value };
  }
  if (url.protocol !== 'redis:' && url.protocol !== 'rediss:') {
    return { host: 'localhost', port: 6379, url: DEFAULT_REDIS_URL, invalid: true, raw: value };
  }
  return {
    host: url.hostname || 'localhost',
    port: Number(url.port) || 6379,
    url: value,
    invalid: false,
  };
}

/** URL de santé GoTrue sondée par le préflight (relais loopback). */
export function gotrueHealthUrl(env = process.env) {
  const port =
    Number(env.QOE_SUPABASE_PORT) || Number(env.QOE_E2E_SUPABASE_PORT) || DEFAULT_SUPABASE_PORT;
  return `http://127.0.0.1:${port}/auth/v1/health`;
}

/**
 * Plan de vérification du run.
 *
 * Sévérités dérivées de ce qui est **réellement** installé, jamais d'une
 * préférence :
 *   • DNS et GoTrue bloquent en local — sans eux la suite est rouge de bout
 *     en bout (relais documenté comme prérequis) ;
 *   • Redis avertit : la suite mesurée est verte sans lui (rate-limit Go en
 *     fail-open), donc `QOE_E2E_STRICT=1` est le seul moyen honnête d'en
 *     faire un échec ;
 *   • CI : GoTrue n'est **pas** monté par les jobs e2e (cf. `.github/`), il y
 *     est donc informatif — même règle pour Redis, dont l'absence se voit
 *     déjà dans les logs de l'API.
 */
export function buildPlan(env = process.env) {
  const ci = flag(env.CI);
  const strict = flag(env.QOE_E2E_STRICT);
  const redis = parseRedisTarget(env.REDIS_URL);
  const healthUrl = gotrueHealthUrl(env);

  const checks = [
    {
      id: 'dns',
      kind: 'dns',
      severity: 'fail',
      title: `DNS · ${PREFLIGHT_HOSTS.map((entry) => entry.host).join(', ')}`,
      why: 'les specs naviguent sur *.lvh.me ; un hôte non résolu échoue en ERR_NAME_NOT_RESOLVED',
      expect: 'loopback',
      hosts: PREFLIGHT_HOSTS,
      repair: HOSTS_REPAIR,
    },
    {
      id: 'gotrue',
      kind: 'health',
      severity: ci ? 'info' : 'fail',
      title: `GoTrue · ${healthUrl}`,
      why: 'la session est résolue côté serveur : sans GoTrue, les écrans connectés retombent sur /login',
      url: healthUrl,
      repair: 'bash scripts/ensure-supabase-hetzner.sh ensure',
    },
    {
      id: 'redis',
      kind: 'tcp',
      severity: 'warn',
      title: `Redis · ${redis.host}:${redis.port}`,
      why: 'rate-limit et cache Go ; absent en local, chaque lecture paie ses tentatives de dial',
      host: redis.host,
      port: redis.port,
      url: redis.url,
      invalid: redis.invalid,
      repair:
        'brew install redis && brew services start redis   # ou : REDIS_URL=redis://116.203.158.47:15410 pnpm e2e:isolated',
    },
    {
      id: 'qoe-test',
      kind: 'dns-info',
      severity: 'info',
      title: `Alias de dev · qoe.test + ${QOE_TEST_PROBE_HOST}`,
      why: 'diagnostic : qoe.test vit dans /etc/hosts (sans joker), lvh.me dans un DNS public à joker',
      hosts: ['qoe.test', QOE_TEST_PROBE_HOST],
      repair: 'utilisez lvh.me pour l’e2e ; pour qoe.test, Caddy + une entrée par sous-domaine',
    },
  ];

  return { ci, strict, checks };
}

function detailForDns(check, results) {
  const missing = [];
  const foreign = [];
  const seen = new Set();
  const names = checkHostNames(check);
  for (const host of names) {
    const outcome = results?.[host] ?? { error: 'ENOTFOUND' };
    if (!outcome.address) {
      missing.push(`${host} (${outcome.error ?? 'ENOTFOUND'})`);
      continue;
    }
    seen.add(outcome.address);
    if (check.expect === 'loopback' && !isLoopbackAddress(outcome.address)) {
      foreign.push(`${host} → ${outcome.address}`);
    }
  }
  const ok = missing.length === 0 && foreign.length === 0;
  if (ok) {
    return { ok, detail: `→ ${[...seen].join(', ')} (${names.length} hôtes)` };
  }
  const parts = [];
  if (missing.length) parts.push(`hôte(s) non résolu(s) : ${missing.join(', ')}`);
  if (foreign.length) parts.push(`résout hors boucle locale : ${foreign.join(', ')}`);
  return { ok: false, detail: parts.join(' ; ') };
}

function detailForQoeTest(check, results) {
  const apex = results?.['qoe.test']?.address;
  const wildcard = results?.[QOE_TEST_PROBE_HOST]?.address;
  if (apex && wildcard) {
    return { ok: true, detail: `qoe.test et un sous-domaine arbitraire résolvent (${wildcard})` };
  }
  if (apex && !wildcard) {
    return {
      ok: true,
      detail:
        'qoe.test résout mais pas un sous-domaine arbitraire : /etc/hosts n’a pas de joker. ' +
        'Le harnais épingle donc lvh.me (DNS public à joker) — un tenant sur qoe.test exige Caddy + une entrée explicite.',
    };
  }
  return {
    ok: true,
    detail: 'qoe.test non résolu sur cette machine : le harnais ne l’utilise pas (lvh.me suffit).',
  };
}

function evaluate(check, results, plan) {
  let ok;
  let detail;
  if (check.kind === 'dns') {
    ({ ok, detail } = detailForDns(check, results));
  } else if (check.kind === 'dns-info') {
    ({ ok, detail } = detailForQoeTest(check, results));
  } else if (check.kind === 'health') {
    const status = Number(results?.status);
    ok = status === 200 || status === 401;
    detail = ok
      ? `HTTP ${status} (le routeur auth répond)`
      : `aucune réponse (${results?.error ?? 'timeout'})`;
  } else {
    ok = results?.open === true;
    detail = ok
      ? `connexion acceptée sur ${check.host}:${check.port}`
      : check.invalid
        ? `REDIS_URL illisible, repli sur ${check.url} injoignable`
        : `${check.url} injoignable — rate-limit et cache Go en fail-open, lectures plus lentes`;
  }

  let status = 'ok';
  if (!ok) {
    if (check.severity === 'fail') status = 'fail';
    else if (check.severity === 'warn') status = plan.strict ? 'fail' : 'warn';
    else status = 'info';
  }
  return { ...check, status, detail };
}

/**
 * Confronte le plan aux résultats des sondes.
 * `results` est indexé par `id` de vérification :
 *   • `dns` / `dns-info` : `{ [host]: { address } | { error } }` ;
 *   • `health` : `{ status } | { error }` ;
 *   • `tcp` : `{ open }`.
 */
export function applyResults(plan, results = {}) {
  const checks = plan.checks.map((check) => evaluate(check, results[check.id] ?? {}, plan));
  return { ...plan, checks };
}

export function summarize(state) {
  const failed = state.checks.filter((check) => check.status === 'fail');
  const warnings = state.checks.filter((check) => check.status === 'warn');
  return { failed, warnings, ok: failed.length === 0 };
}

export function exitCodeOf(state) {
  return summarize(state).ok ? 0 : 1;
}

const MARK = { ok: '✔', warn: '!', fail: '✖', info: '·' };

/**
 * Rapport lisible : une ligne par vérification, puis le détail et la
 * commande de réparation de chaque échec. Un échec nomme toujours l'hôte,
 * l'URL ou la cible exacte, et l'action qui le répare.
 */
export function formatReport(state) {
  const { failed, warnings, ok } = summarize(state);
  const lines = [];

  if (ok) {
    lines.push(`🧭 Préflight e2e — ${state.checks.length} vérifications`);
  } else {
    const count = `${failed.length} échec${failed.length > 1 ? 's' : ''}`;
    const suffix = warnings.length
      ? `, ${warnings.length} avertissement${warnings.length > 1 ? 's' : ''}`
      : '';
    lines.push(`✖ Préflight e2e bloqué — ${count}${suffix}`);
  }

  lines.push('');
  for (const check of state.checks) {
    lines.push(`  ${MARK[check.status]} ${check.title} — ${check.detail}`);
  }

  const blocked = state.checks.filter((check) => check.status === 'fail');
  if (blocked.length) {
    lines.push('');
    for (const check of blocked) {
      lines.push(`   ${check.title}`);
      lines.push(`     pourquoi  : ${check.why}`);
      lines.push(`     réparation : ${check.repair}`);
    }
  }

  if (warnings.length && ok) {
    lines.push('');
    lines.push(
      `! ${warnings.length} avertissement${warnings.length > 1 ? 's' : ''} non bloquant${
        warnings.length > 1 ? 's' : ''
      } (QOE_E2E_STRICT=1 en fait un échec).`
    );
  }

  if (state.ci) {
    lines.push('');
    lines.push('· CI : GoTrue n’est pas monté par les jobs e2e, sa vérification est informative.');
  }

  return lines.join('\n');
}

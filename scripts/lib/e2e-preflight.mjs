// =====================================================================
// 🧭 e2e-preflight.mjs — logique PURE du préflight du harnais e2e
// =====================================================================
// Le harnais ne peut être vert que si quatre choses existent sur la machine :
//   1. `lvh.me` **et ses sous-domaines** résolvent vers la boucle locale ;
//   2. le stack Supabase de test/dev répond sur `127.0.0.1:54321` ;
//   3. Redis répond sur le `REDIS_URL` du run (dégradé s'il manque, en local) ;
//   4. un sous-domaine de tenant **arbitraire** sur `qoe.test` résout, ce qui
//      exige le résolveur de dev (`pnpm dev:dns`) **et** `/etc/resolver/test`.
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

/** Port du résolveur DNS de dev (`scripts/dev-dns.mjs`). */
export const DEFAULT_DEV_DNS_PORT = 15353;

/** Dossier que macOS consulte pour un domaine (`/etc/resolver/<domaine>`). */
export const DEFAULT_RESOLVER_DIR = '/etc/resolver';

/** Port réellement attendu, surchargeable pour les tests d'intégration. */
export function devDnsPort(env = process.env) {
  const value = Number(env.QOE_DEV_DNS_PORT);
  return Number.isInteger(value) && value > 0 ? value : DEFAULT_DEV_DNS_PORT;
}

/**
 * Fichier `/etc/resolver/test` réellement lu. `QOE_RESOLVER_DIR` permet de
 * faire tourner le préflight sur un dossier isolé (tests, CI, poste partagé)
 * sans écrire dans `/etc`.
 */
export function resolverFilePath(env = process.env) {
  const dir = String(env.QOE_RESOLVER_DIR ?? DEFAULT_RESOLVER_DIR).replace(/\/+$/, '');
  return `${dir}/test`;
}

/** Commande sudo exacte et copiable qui installe la redirection système. */
export function resolverFileCommand(port = DEFAULT_DEV_DNS_PORT) {
  const body = port === 53 ? 'nameserver 127.0.0.1\\n' : `nameserver 127.0.0.1\\nport ${port}\\n`;
  return `printf '${body}' | sudo tee /etc/resolver/test`;
}

/** Lit le contenu d'un fichier resolver (`nameserver` + `port` optionnel). */
export function parseResolverFile(content) {
  let nameserver = null;
  let port = null;
  for (const raw of String(content ?? '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const [key, ...rest] = line.split(/\s+/);
    const value = rest.join(' ');
    if (key === 'nameserver' && !nameserver) {
      nameserver = value;
    } else if (key === 'port' && port === null) {
      const parsed = Number(value);
      port = Number.isInteger(parsed) ? parsed : null;
    }
  }
  return { nameserver, port };
}

/**
 * Diagnostic honnête de `*.qoe.test` : on ne devine pas, on confronte ce qui
 * répond (sonde DNS réelle) à ce que macOS est configuré pour consulter
 * (`/etc/resolver/test`). Les deux sont nécessaires ; l'un sans l'autre est
 * exactement l'état qui faisait croire que « qoe.test ne résout pas ».
 */
export function describeDevDns({ probe, resolverFile, port = DEFAULT_DEV_DNS_PORT } = {}) {
  const active = probe?.ok === true;
  const present = resolverFile?.present === true;
  const nameserver = String(resolverFile?.nameserver ?? '').trim();
  const filePort = resolverFile?.port ?? null;
  const pointsHere =
    present &&
    nameserver === '127.0.0.1' &&
    (Number(port) === 53 ? filePort === null : Number(filePort) === Number(port));

  if (active && pointsHere) {
    return {
      ok: true,
      detail: `qoe.test et un sous-domaine arbitraire résolvent (résolveur de dev :${port} + /etc/resolver/test)`,
    };
  }
  if (active && !present) {
    return {
      ok: false,
      detail: `résolveur de dev actif sur :${port}, mais /etc/resolver/test absent : macOS ne le consulte pas, donc un tenant arbitraire ne résout pas`,
    };
  }
  if (active && present) {
    return {
      ok: false,
      detail: `/etc/resolver/test ne pointe pas sur 127.0.0.1:${port} (nameserver « ${nameserver || '?'} », port « ${filePort ?? '?'} »)`,
    };
  }
  if (present) {
    return {
      ok: false,
      detail: `/etc/resolver/test existe mais aucun résolveur ne répond sur :${port} (${probe?.detail ?? 'aucune réponse'})`,
    };
  }
  return {
    ok: false,
    detail: `aucun résolveur de dev sur :${port} et pas de /etc/resolver/test : seul lvh.me (DNS public à joker) porte les tenants`,
  };
}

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
      id: 'dev-dns',
      kind: 'dev-dns',
      severity: 'warn',
      title: `DNS de dev · *.qoe.test (127.0.0.1:${devDnsPort(env)})`,
      why: 'un sous-domaine de tenant arbitraire sur qoe.test ne résout que par le résolveur de dev ET /etc/resolver/test',
      port: devDnsPort(env),
      zone: 'qoe.test',
      resolverPath: resolverFilePath(env),
      repair: `node scripts/dev-dns.mjs --port ${devDnsPort(env)}   # puis, une seule fois : ${resolverFileCommand(devDnsPort(env))}`,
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

function evaluate(check, results, plan) {
  let ok;
  let detail;
  if (check.kind === 'dns') {
    ({ ok, detail } = detailForDns(check, results));
  } else if (check.kind === 'dev-dns') {
    ({ ok, detail } = describeDevDns({
      probe: results?.probe,
      resolverFile: results?.resolverFile,
      port: check.port,
    }));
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
 *   • `dns` : `{ [host]: { address } | { error } }` ;
 *   • `dev-dns` : `{ probe: { ok, detail }, resolverFile: { present, nameserver, port } }` ;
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

  // Un avertissement nomme lui aussi la commande exacte : c'est ce qui le rend
  // actionnable sans relire ce fichier.
  const warned = state.checks.filter((check) => check.status === 'warn');
  if (warned.length) {
    lines.push('');
    for (const check of warned) {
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

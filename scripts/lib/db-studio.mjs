// =====================================================================
// 🔎 db-studio.mjs — Console SQL locale (lecture seule) sur la vraie base
// =====================================================================
// Le projet n'avait AUCUN outil de consultation de base utilisable en dev :
// Supabase Studio (54323) ne vit qu'avec la stack Docker et pointe sur la base
// auth (54322), jamais sur la base applicative Hetzner (15409). Résultat :
// impossible de voir les tables réelles depuis un navigateur.
//
// Cette console se connecte à `DATABASE_URL` (la même que l'API Go) et affiche
// exactement ce que voit l'API : tables publiques + nombre de lignes + version
// goose appliquée vs dernière migration présente sur disque.
//
// Garanties :
//   • bind 127.0.0.1 uniquement (jamais exposé au réseau) ;
//   • session Postgres en `default_transaction_read_only=on` : même une requête
//     d'écriture est refusée par le serveur, pas seulement par le filtre ;
//   • filtre SQL (SELECT/WITH/EXPLAIN/SHOW/TABLE/VALUES, une seule requête) ;
//   • `statement_timeout` + plafond de lignes renvoyées.

import http from 'node:http';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const MIGRATIONS_DIR = fileURLToPath(new URL('../../apps/api/sql/migrations/', import.meta.url));

export const MAX_ROWS = 200;
export const STATEMENT_TIMEOUT_MS = 15_000;

const ALLOWED_HEAD = /^(select|with|explain|show|table|values)\b/i;
const WRITE_KEYWORD =
  /\b(insert|update|delete|merge|truncate|alter|create|drop|grant|revoke|copy|vacuum|reindex|refresh|call|do)\b/i;

/**
 * Valide une requête de lecture. Lève une Error explicite sinon.
 * @param {string} sql
 * @returns {string} requête nettoyée (sans « ; » final)
 */
export function assertReadOnlySql(sql) {
  const trimmed = String(sql ?? '')
    .trim()
    .replace(/;+\s*$/, '')
    .trim();
  if (!trimmed) throw new Error('Requête vide.');
  if (trimmed.includes(';')) throw new Error('Une seule requête à la fois (pas de « ; » interne).');
  if (!ALLOWED_HEAD.test(trimmed)) {
    throw new Error('Lecture seule : SELECT, WITH, EXPLAIN, SHOW, TABLE ou VALUES.');
  }
  if (WRITE_KEYWORD.test(trimmed)) {
    throw new Error('Mot-clé d’écriture détecté : la console est strictement en lecture seule.');
  }
  return trimmed;
}

/** Dernière migration présente sur disque (préfixe numérique). */
export function latestMigrationOnDisk(dir = MIGRATIONS_DIR) {
  const versions = readdirSync(dir)
    .map((name) => /^(\d+)_[^/]*\.sql$/.exec(name))
    .filter(Boolean)
    .map((m) => Number(m[1]));
  return versions.length ? Math.max(...versions) : null;
}

async function loadPg() {
  try {
    return (await import('pg')).default;
  } catch {
    // `pg` est déclaré par apps/collab-server : on le résout là où il vit
    // réellement, sans ajouter de dépendance au monorepo.
    const require = createRequire(
      new URL('../../apps/collab-server/package.json', import.meta.url)
    );
    return require('pg');
  }
}

/** Résumé lisible de la cible (mot de passe masqué). */
export function describeTarget(connectionString) {
  try {
    const url = new URL(connectionString);
    return `${url.hostname}:${url.port || 5432}${url.pathname}`;
  } catch {
    return '(URL illisible)';
  }
}

async function listTables(client) {
  // Un seul aller-retour : le compte exact de chaque table est calculé côté
  // Postgres (`query_to_xml`), pas par une UNION d'une branche par table. Mesuré le
  // 2026-12-09 : l'UNION, envoyée APRÈS le premier résultat sur la même
  // connexion node-postgres, ne rendait jamais la main (backend `idle`, client
  // bloqué) ; la requête unique tient en ~200 ms.
  const { rows } = await client.query(`
    select c.relname as name,
           c.reltuples::bigint as estimate,
           case when c.reltuples::bigint <= 500000
                then (xpath('/row/c/text()', query_to_xml(
                       format('select count(*) as c from public.%I', c.relname),
                       false, true, '')))[1]::text::bigint
                else null end as rows
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public'
       and c.relkind in ('r', 'p')
       and c.relname not like '\\_%'
     order by c.relname
  `);
  return rows.map((r) => ({
    name: r.name,
    rows: r.rows !== null ? Number(r.rows) : Number(r.estimate),
    exact: r.rows !== null,
  }));
}

async function migrationsState(client) {
  let current = null;
  try {
    const { rows } = await client.query(
      'select max(version_id)::int as current from goose_db_version where is_applied'
    );
    current = rows[0]?.current ?? null;
  } catch {
    current = null; // table goose absente : base jamais migrée
  }
  const latest = latestMigrationOnDisk();
  return {
    current,
    latest,
    upToDate: current !== null && latest !== null && current >= latest,
  };
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body),
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 200_000) reject(new Error('Requête trop volumineuse.'));
    });
    req.on('end', () => resolve(raw));
    req.on('error', reject);
  });
}

/**
 * Démarre la console. Retourne { url, port, close }.
 * @param {{ connectionString: string, port?: number, host?: string }} options
 */
export async function createStudioServer({ connectionString, port = 54324, host = '127.0.0.1' }) {
  if (!connectionString) throw new Error('DATABASE_URL manquant.');
  const pg = await loadPg();
  const pool = new pg.Pool({
    connectionString,
    max: 2,
    // Lecture seule garantie côté serveur Postgres.
    options: '-c default_transaction_read_only=on',
    statement_timeout: STATEMENT_TIMEOUT_MS,
    application_name: 'qoe-db-studio',
  });
  pool.on('error', () => {});

  const target = describeTarget(connectionString);

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', `http://${host}:${port}`);
    try {
      if (req.method === 'GET' && url.pathname === '/') {
        const html = renderPage(target);
        res.writeHead(200, {
          'content-type': 'text/html; charset=utf-8',
          'cache-control': 'no-store',
          'content-length': Buffer.byteLength(html),
        });
        res.end(html);
        return;
      }
      if (req.method === 'GET' && url.pathname === '/api/health') {
        sendJson(res, 200, { ok: true, target });
        return;
      }
      if (req.method === 'GET' && url.pathname === '/api/overview') {
        const client = await pool.connect();
        try {
          // Séquentiel : un client pg ne supporte pas les requêtes concurrentes.
          const { rows: meta } = await client.query(
            'select current_database() as database, version() as version'
          );
          const tables = await listTables(client);
          const migrations = await migrationsState(client);
          sendJson(res, 200, {
            target,
            database: meta[0].database,
            version: meta[0].version,
            tables,
            migrations,
          });
        } finally {
          client.release();
        }
        return;
      }
      if (req.method === 'POST' && url.pathname === '/api/query') {
        const body = JSON.parse((await readBody(req)) || '{}');
        const sql = assertReadOnlySql(body.sql);
        const started = process.hrtime.bigint();
        const client = await pool.connect();
        try {
          const result = await client.query({ text: sql, rowMode: 'array' });
          const ms = Number(process.hrtime.bigint() - started) / 1e6;
          sendJson(res, 200, {
            columns: result.fields.map((f) => f.name),
            rows: result.rows.slice(0, MAX_ROWS),
            rowCount: result.rowCount ?? result.rows.length,
            truncated: result.rows.length > MAX_ROWS,
            ms: Math.round(ms),
          });
        } finally {
          client.release();
        }
        return;
      }
      sendJson(res, 404, { error: 'Route inconnue.' });
    } catch (error) {
      sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, resolve);
  });
  const actualPort = server.address().port;

  return {
    url: `http://${host}:${actualPort}`,
    port: actualPort,
    async close() {
      await new Promise((resolve) => server.close(resolve));
      await pool.end().catch(() => {});
    },
  };
}

function renderPage(target) {
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Qoe · console base</title>
<style>
  :root { color-scheme: dark; --bg:#0b0d10; --panel:#14181d; --line:#242b33; --text:#e7ecf1; --muted:#8b97a4; --accent:#7dd3fc; --ok:#34d399; --warn:#fbbf24; }
  * { box-sizing: border-box; }
  body { margin:0; font: 13px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; background:var(--bg); color:var(--text); }
  header { display:flex; gap:12px; align-items:center; padding:12px 16px; border-bottom:1px solid var(--line); background:var(--panel); }
  header strong { font-size:14px; letter-spacing:.02em; }
  header .target { color:var(--muted); }
  .badge { margin-left:auto; padding:3px 8px; border-radius:999px; border:1px solid var(--line); }
  .badge.ok { color:var(--ok); border-color:#14532d; }
  .badge.warn { color:var(--warn); border-color:#78350f; }
  main { display:grid; grid-template-columns: 260px 1fr; height: calc(100vh - 49px); }
  aside { border-right:1px solid var(--line); overflow:auto; padding:8px; }
  aside h2 { font-size:11px; text-transform:uppercase; letter-spacing:.08em; color:var(--muted); margin:8px; }
  .tbl { display:flex; justify-content:space-between; gap:8px; width:100%; padding:4px 8px; border:0; background:none; color:inherit; font:inherit; text-align:left; cursor:pointer; border-radius:6px; }
  .tbl:hover, .tbl:focus-visible { background:#1c232b; outline:none; }
  .tbl .n { color:var(--muted); }
  section { display:flex; flex-direction:column; min-width:0; }
  textarea { width:100%; height:110px; resize:vertical; padding:12px; border:0; border-bottom:1px solid var(--line); background:#0f1318; color:var(--text); font:inherit; }
  .bar { display:flex; gap:8px; align-items:center; padding:8px 12px; border-bottom:1px solid var(--line); }
  button.run { padding:5px 14px; border-radius:6px; border:1px solid #0ea5e9; background:#0ea5e9; color:#04121b; font:inherit; cursor:pointer; }
  .meta { color:var(--muted); }
  .err { color:#fca5a5; padding:8px 12px; white-space:pre-wrap; }
  .out { overflow:auto; flex:1; }
  table { border-collapse:collapse; font-size:12px; }
  th, td { border-bottom:1px solid var(--line); padding:4px 10px; text-align:left; vertical-align:top; }
  th { position:sticky; top:0; background:var(--panel); color:var(--muted); font-weight:600; }
  td.null { color:#5b6672; font-style:italic; }
</style>
</head>
<body>
<header>
  <strong>Qoe · console base</strong>
  <span class="target">${target}</span>
  <span class="badge" id="mig">migrations…</span>
</header>
<main>
  <aside><h2>Tables</h2><div id="tables"></div></aside>
  <section>
    <textarea id="sql" spellcheck="false">select id, left(content, 80) as content, "createdAt" from "Post" order by "createdAt" desc limit 20</textarea>
    <div class="bar">
      <button class="run" id="run" type="button">Exécuter</button>
      <span class="meta" id="status">Lecture seule · ${MAX_ROWS} lignes max</span>
    </div>
    <div class="out" id="out"></div>
  </section>
</main>
<script>
const $ = (id) => document.getElementById(id);
const esc = (v) => String(v).replace(/[&<>]/g, (c) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;' }[c]));

async function overview() {
  const res = await fetch('/api/overview');
  const data = await res.json();
  const mig = $('mig');
  if (data.error) { mig.textContent = data.error; mig.className = 'badge warn'; return; }
  mig.textContent = data.migrations.current === null
    ? 'base non migrée'
    : 'goose ' + data.migrations.current + (data.migrations.upToDate ? ' · à jour' : ' · ' + data.migrations.latest + ' dispo');
  mig.className = 'badge ' + (data.migrations.upToDate ? 'ok' : 'warn');
  $('tables').innerHTML = data.tables.map((t) =>
    '<button class="tbl" type="button" data-t="' + esc(t.name) + '"><span>' + esc(t.name) + '</span><span class="n">' + t.rows + (t.exact ? '' : '~') + '</span></button>'
  ).join('');
  document.querySelectorAll('.tbl').forEach((b) => b.addEventListener('click', () => {
    $('sql').value = 'select * from "' + b.dataset.t + '" limit 50';
    run();
  }));
}

async function run() {
  const status = $('status'), out = $('out');
  status.textContent = 'Exécution…';
  out.innerHTML = '';
  const res = await fetch('/api/query', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sql: $('sql').value }) });
  const data = await res.json();
  if (data.error) { status.textContent = 'Erreur'; out.innerHTML = '<div class="err">' + esc(data.error) + '</div>'; return; }
  status.textContent = data.rowCount + ' ligne(s) · ' + data.ms + ' ms' + (data.truncated ? ' · tronqué' : '');
  const head = '<tr>' + data.columns.map((c) => '<th>' + esc(c) + '</th>').join('') + '</tr>';
  const body = data.rows.map((r) => '<tr>' + r.map((v) => v === null ? '<td class="null">null</td>' : '<td>' + esc(v) + '</td>').join('') + '</tr>').join('');
  out.innerHTML = '<table>' + head + body + '</table>';
}

$('run').addEventListener('click', run);
document.addEventListener('keydown', (e) => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') run(); });
overview();
run();
</script>
</body>
</html>`;
}

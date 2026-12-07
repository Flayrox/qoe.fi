import { test } from 'node:test';
import assert from 'node:assert/strict';
import process from 'node:process';

import {
  assertReadOnlySql,
  createStudioServer,
  describeTarget,
  latestMigrationOnDisk,
} from './db-studio.mjs';

try {
  process.loadEnvFile('.env');
} catch {
  // pas de .env : les tests d'intégration seront sautés
}

test('accepte les lectures', () => {
  assert.equal(assertReadOnlySql('select 1'), 'select 1');
  assert.equal(
    assertReadOnlySql('  WITH x AS (SELECT 1) SELECT * FROM x ;  '),
    'WITH x AS (SELECT 1) SELECT * FROM x'
  );
  assert.equal(assertReadOnlySql('TABLE "Post"'), 'TABLE "Post"');
});

test('refuse les écritures, y compris via un CTE', () => {
  for (const sql of [
    'delete from "Post"',
    'insert into "Post" (title) values (\'x\')',
    'update "Post" set title = \'x\'',
    'drop table "Post"',
    'WITH d AS (DELETE FROM "Post" RETURNING id) SELECT * FROM d',
  ]) {
    assert.throws(() => assertReadOnlySql(sql), /lecture seule|criture/i, sql);
  }
});

test('refuse les requêtes multiples et vides', () => {
  assert.throws(() => assertReadOnlySql('select 1; select 2'), /une seule requête/i);
  assert.throws(() => assertReadOnlySql('   '), /vide/i);
});

test('lit la dernière migration sur disque', () => {
  const latest = latestMigrationOnDisk();
  assert.equal(typeof latest, 'number');
  assert.ok(latest >= 111, `dernière migration disque = ${latest}`);
});

test('masque le mot de passe dans la cible affichée', () => {
  assert.equal(
    describeTarget('postgresql://postgres:secret@1.2.3.4:15409/postgres'),
    '1.2.3.4:15409/postgres'
  );
});

const connectionString = process.env.DATABASE_URL;

test(
  'la console sert la vraie base : tables réelles, Post > 0, goose à jour',
  { skip: connectionString ? false : 'DATABASE_URL absent (hors stack dev)' },
  async () => {
    const studio = await createStudioServer({ connectionString, port: 0 });
    try {
      const overview = await (await fetch(`${studio.url}/api/overview`)).json();
      assert.equal(overview.error, undefined, overview.error);

      const names = overview.tables.map((t) => t.name);
      assert.ok(names.includes('Post'), `tables vues : ${names.join(', ')}`);
      assert.ok(names.includes('User'), `tables vues : ${names.join(', ')}`);

      const posts = overview.tables.find((t) => t.name === 'Post');
      assert.ok(posts.rows > 0, 'aucun Post visible depuis la console');
      assert.equal(posts.exact, true);

      // Invariant du bootstrap : la base de dev est toujours à la dernière
      // migration (sans quoi l'API repart en 500, ex. language_base).
      assert.equal(overview.migrations.upToDate, true, JSON.stringify(overview.migrations));

      const page = await (await fetch(studio.url)).text();
      assert.match(page, /console base/i);

      const rows = await (
        await fetch(`${studio.url}/api/query`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ sql: 'select count(*)::int as n from "Post"' }),
        })
      ).json();
      assert.equal(rows.rows[0][0], posts.rows);

      const refused = await (
        await fetch(`${studio.url}/api/query`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ sql: 'delete from "Post"' }),
        })
      ).json();
      assert.match(refused.error, /lecture seule/i);
    } finally {
      await studio.close();
    }
  }
);

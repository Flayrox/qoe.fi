#!/usr/bin/env node
// =====================================================================
// 🔎 db-studio.mjs — `pnpm db:studio`
// =====================================================================
// Ouvre la console base sur la VRAIE base de dev (celle de l'API Go) :
//   pnpm db:studio            → http://127.0.0.1:54324
//   DB_STUDIO_PORT=6000 pnpm db:studio
//
// Elle lit `DATABASE_URL` (identique à l'API), donc les mêmes 1 731 `Post`
// et la même version goose que le backend. Lecture seule, loopback only.

import process from 'node:process';

import { createStudioServer, describeTarget } from './lib/db-studio.mjs';

try {
  process.loadEnvFile('.env');
} catch {
  // .env absent : on peut aussi passer DATABASE_URL à la main.
}

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error(
    '✖ DATABASE_URL manquant. Lance `pnpm dev:vps` (qui écrit le .env) ou exporte DATABASE_URL.'
  );
  process.exit(1);
}

const port = Number(process.env.DB_STUDIO_PORT ?? 54324);
const studio = await createStudioServer({ connectionString, port });

console.log(`\n  🔎 Console base   ${studio.url}`);
console.log(`     cible          ${describeTarget(connectionString)}`);
console.log('     lecture seule  Ctrl+Entrée exécute la requête\n');

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    await studio.close();
    process.exit(0);
  });
}

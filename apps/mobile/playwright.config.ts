import fs from 'node:fs';
import path from 'node:path';

import { defineConfig, devices } from '@playwright/test';

// =====================================================================
// 🎭 E2E web Expo — parcours principaux de l'app mobile (apps/mobile)
// =====================================================================
// Suite séparée de la suite `pnpm e2e` (core web) : elle démarre l'app Expo
// sur le web (Metro, port 8081) et une API Go locale (port 8090, origines
// de dev autorisées dont http://localhost:8081). Les tests authentifiés
// créent une session GoTrue réelle (e2e/lib/auth.ts) et sont ignorés
// proprement si Supabase ou la base ne sont pas joignables.
//
// Lancement (depuis la racine du dépôt) :
//   pnpm exec playwright test -c apps/mobile/playwright.config.ts
// =====================================================================

const MOBILE_PORT = Number(process.env.MOBILE_E2E_PORT) || 8081;
const API_PORT = Number(process.env.MOBILE_E2E_API_PORT) || 8090;
const MOBILE_URL = `http://localhost:${MOBILE_PORT}`;
const API_URL = `http://localhost:${API_PORT}`;

function readEnvFile(file: string): Record<string, string> {
  const out: Record<string, string> = {};
  let raw = '';
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch {
    return out;
  }
  for (const line of raw.split('\n')) {
    const m = line.match(/^([A-Z0-9_]+)="?([^"\n]*)"?$/);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

const apiEnv = readEnvFile(path.resolve(__dirname, '../api/.env'));
const dbUrl = (
  process.env.API_DATABASE_URL ??
  apiEnv.API_DATABASE_URL ??
  apiEnv.DATABASE_URL ??
  ''
).split('?')[0];

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : [['list']],
  timeout: 90_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL: MOBILE_URL,
    locale: 'fr-FR',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'mobile-web', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      cwd: path.resolve(__dirname, '../api'),
      command: 'go run ./cmd/server',
      url: `${API_URL}/healthz`,
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
      env: {
        ...process.env,
        API_PORT: String(API_PORT),
        API_DATABASE_URL: dbUrl,
        DATABASE_URL: dbUrl,
        SUPABASE_AUTH_URL:
          process.env.SUPABASE_AUTH_URL ??
          apiEnv.SUPABASE_AUTH_URL ??
          apiEnv.NEXT_PUBLIC_SUPABASE_URL ??
          'http://127.0.0.1:54321',
        SUPABASE_JWT_SECRET:
          process.env.SUPABASE_JWT_SECRET ??
          apiEnv.SUPABASE_JWT_SECRET ??
          apiEnv.SUPABASE_SECRET_KEY ??
          'e2e-router-secret',
        REDIS_URL: process.env.REDIS_URL ?? '',
        // Autorise les origines de dev (dont http://localhost:8081).
        QOE_DEVTOOLS_DEV_ONLY: '1',
      },
    },
    {
      cwd: path.resolve(__dirname),
      command: `pnpm exec expo start --web --port ${MOBILE_PORT}`,
      url: MOBILE_URL,
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
      env: {
        ...process.env,
        EXPO_PUBLIC_API_URL: API_URL,
        // Mode SPA pour les tests : le rendu SSR du serveur Expo de dév
        // retient la mémoire à chaque page et finit en OOM sur la suite.
        EXPO_E2E_WEB_OUTPUT: 'single',
        // Metro + React Compiler + bundle web dépassent le heap par défaut.
        NODE_OPTIONS: '--max-old-space-size=6144',
        SKIP_ENV_VALIDATION: 'true',
        NEXT_PUBLIC_SUPABASE_URL:
          process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'https://placeholder.supabase.co',
        NEXT_PUBLIC_SUPABASE_ANON_KEY:
          process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? 'placeholder-anon-key',
      },
    },
  ],
});

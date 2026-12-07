import path from 'node:path';

import { defineConfig } from '@playwright/test';

/**
 * Banc navigateur isolé : il ne dépend ni de la base, ni de l'API, ni du
 * tunnel VPS. Il sert la vraie carte avec le CSS du thème sur 127.0.0.1.
 */
export default defineConfig({
  testDir: '.',
  testMatch: '**/*.spec.ts',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: { baseURL: 'http://127.0.0.1:4317', trace: 'retain-on-failure' },
  webServer: {
    // Vite résout `--config` depuis sa racine : on se place dans le banc.
    cwd: path.join(process.cwd(), 'tests/browser'),
    command: 'pnpm exec vite --config vite.config.mts',
    url: 'http://127.0.0.1:4317',
    reuseExistingServer: true,
    timeout: 120_000,
  },
});

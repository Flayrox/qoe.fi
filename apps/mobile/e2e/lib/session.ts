// Session de test pour le web Expo : utilise une vraie session GoTrue
// (e2e/lib/auth.ts) et la pose dans le localStorage Supabase attendu par
// l'app. Retourne null si le stack de test n'est pas joignable.
import fs from 'node:fs';
import path from 'node:path';

import type { Page } from '@playwright/test';

import { createBrowserSession, supabaseReachable } from '../../../../e2e/lib/auth';

export const E2E_PASSWORD = 'e2e-pass-123!';

function mobileEnv(): Record<string, string> {
  const out: Record<string, string> = {};
  try {
    const raw = fs.readFileSync(path.resolve(__dirname, '../../.env'), 'utf8');
    for (const line of raw.split('\n')) {
      const m = line.match(/^([A-Z0-9_]+)="?([^"\n]*)"?$/);
      if (m) out[m[1]] = m[2];
    }
  } catch {
    // .env absent : valeurs par défaut ci-dessous
  }
  return out;
}

/** Pose une session réelle dans localStorage avant le boot de l'app. */
export async function seedMobileSession(
  page: Page
): Promise<{ email: string; userId: string } | null> {
  if (!(await supabaseReachable())) return null;
  try {
    const session = await createBrowserSession();
    const parsed = JSON.parse(session.cookieValue) as {
      access_token: string;
      refresh_token: string;
      expires_at: number;
      user: { id: string; email: string };
    };
    const env = mobileEnv();
    const supabaseUrl = env.EXPO_PUBLIC_SUPABASE_URL ?? 'http://127.0.0.1:54321';
    const storageKey = `sb-${new URL(supabaseUrl).hostname.split('.')[0]}-auth-token`;
    const stored = {
      access_token: parsed.access_token,
      refresh_token: parsed.refresh_token,
      token_type: 'bearer',
      expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      user: parsed.user,
    };
    await page.addInitScript(
      ({ key, value }) => {
        try {
          localStorage.setItem(key, value);
        } catch {
          // stockage indisponible
        }
      },
      { key: storageKey, value: JSON.stringify(stored) }
    );
    return { email: session.email, userId: parsed.user.id };
  } catch {
    return null;
  }
}

/** Crée un compte réel GoTrue + ligne User, pour tester le formulaire de connexion. */
export async function createLoginAccount(): Promise<{ email: string } | null> {
  if (!(await supabaseReachable())) return null;
  try {
    const session = await createBrowserSession();
    return { email: session.email };
  } catch {
    return null;
  }
}

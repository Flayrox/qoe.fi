/**
 * F916 — le vrai chemin, sans doublure.
 *
 * Les tests voisins (`me.test.ts`, `cached-queries.test.ts`, `pages-hardening`)
 * remplacent `@qoe/sdk/actions/utils/go-client` par une copie de son contrat :
 * une régression dans le client réel ne les fait pas rougir (vérifié par
 * mutation en retirant la branche « 401 + rendu → null » : tout restait vert).
 *
 * Ici, seul le réseau est simulé (`fetch` + la session Supabase) : le test
 * traverse `fetchMeWithSync` → `fetchMeProfile` → `getRequestDbUser` →
 * `MainLayout`, exactement la pile de la trace « Token invalide ou expiré ».
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Ports loopback en refus immédiat : aucune résolution DNS parasite (les tests
// qui chargent tout le layout importent aussi le chargeur i18n, qui interroge Go).
process.env.QOE_API_URL = 'http://127.0.0.1:9';

// Le layout lecteur tire tout l'arbre applicatif : l'import coûte plusieurs
// secondes sous charge parallèle, sans rapport avec la propriété testée.
const LAYOUT_IMPORT_TIMEOUT_MS = 30_000;

const auth = vi.hoisted(() => ({
  getUser: vi.fn(),
  getSession: vi.fn(),
  refreshSession: vi.fn(),
  signOut: vi.fn(),
}));

vi.mock('@qoe/supabase/server', () => ({
  createClient: vi.fn(async () => ({ auth })),
}));
vi.mock('next/headers', () => ({ headers: vi.fn(async () => new Headers({ host: 'qoe.test' })) }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/link', () => ({ default: () => null }));
vi.mock('@qoe/sdk/actions/legal', () => ({
  fetchPendingAcceptances: vi.fn(async () => []),
  fetchLegalDocumentsToAccept: vi.fn(async () => []),
}));
vi.mock('@qoe/i18n/server', () => ({
  getLanguage: vi.fn(async () => 'fr'),
  initI18n: vi.fn(async () => {}),
  getStaticTranslations: vi.fn(async () => ({ loadTranslations: async () => ({}) })),
}));
vi.mock('@qoe/config', async () => {
  const actual = await vi.importActual<Record<string, unknown>>('@qoe/config');
  return { ...actual, getStudioAppUrl: () => 'https://studio.qoe.test' };
});
vi.mock('@qoe/config/routes', async () => {
  const actual = await vi.importActual<Record<string, unknown>>('@qoe/config/routes');
  return { ...actual };
});

const okJson = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
const errJson = (status: number, error: string) => ({
  ok: false,
  status,
  headers: new Headers({ 'Content-Type': 'application/json' }),
  json: async () => ({ error }),
});

const profile = {
  id: 'u-1',
  email: 'lecteur@qoe.fi',
  name: 'Camille',
  username: 'camille',
  logoUrl: null,
  onboardingText: null,
  role: 'user',
  walletBalanceCents: 0,
  hasCompletedOnboarding: true,
};

describe('lecteur — 401 Go sur le vrai chemin', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
    auth.getUser.mockReset().mockResolvedValue({ data: { user: { id: 'u-1' } } });
    auth.getSession.mockReset().mockResolvedValue({
      data: {
        session: { access_token: 'live-jwt', expires_at: Math.floor(Date.now() / 1000) + 3600 },
      },
    });
    auth.refreshSession.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it(
    'rend la coquille en invité quand Go refuse la session (401)',
    async () => {
      fetchMock.mockResolvedValue(errJson(401, 'Token invalide ou expiré'));
      const { getRequestDbUser } = await import('@/lib/cached-queries');
      const { default: MainLayout } = await import('../(reader)/layout');

      await expect(getRequestDbUser('u-401-a', true)).resolves.toBeNull();
      await expect(MainLayout({ children: null })).resolves.toBeTruthy();
    },
    LAYOUT_IMPORT_TIMEOUT_MS
  );

  it('garde un 401 strict hors rendu : une Server Action doit voir le refus', async () => {
    fetchMock.mockResolvedValue(errJson(401, 'Token invalide ou expiré'));
    const { fetchMeProfile } = await import('@/lib/me');

    await expect(fetchMeProfile()).rejects.toMatchObject({ status: 401 });
  });

  it(
    'remonte une vraie panne (503) au lieu de déconnecter',
    async () => {
      fetchMock.mockResolvedValue(errJson(503, 'Backend momentanément indisponible'));
      const { getRequestDbUser } = await import('@/lib/cached-queries');
      const { default: MainLayout } = await import('../(reader)/layout');

      await expect(getRequestDbUser('u-503-a', true)).rejects.toMatchObject({ status: 503 });
      await expect(MainLayout({ children: null })).rejects.toMatchObject({ status: 503 });
    },
    LAYOUT_IMPORT_TIMEOUT_MS
  );

  it('rafraîchit un jeton expiré avant d’appeler Go, sans 401', async () => {
    auth.getSession.mockResolvedValue({
      data: {
        session: { access_token: 'dead-jwt', expires_at: Math.floor(Date.now() / 1000) - 60 },
      },
    });
    auth.refreshSession.mockResolvedValue({ data: { session: { access_token: 'fresh-jwt' } } });
    fetchMock.mockResolvedValue(okJson(profile));

    const { getRequestDbUser } = await import('@/lib/cached-queries');
    const user = await getRequestDbUser('u-fresh-a', true);

    expect(user?.username).toBe('camille');
    expect(auth.refreshSession).toHaveBeenCalledTimes(1);
    const headers = (fetchMock.mock.calls[0][1] as RequestInit).headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer fresh-jwt');
  });
});

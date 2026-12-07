import { describe, it, expect, vi, beforeEach } from 'vitest';
import { goFetch } from '@qoe/sdk/actions/utils/go-client';
import { fetchMeProfile } from './me';
import type { MeProfile } from './cached-queries';

vi.mock('@qoe/sdk/actions/utils/go-client', () => {
  const goFetch = vi.fn();
  return {
    goFetch,
    // Réplique du contrat du SDK : 404 → sync, 401 + `authenticated` → null.
    fetchMeWithSync: vi.fn(async (options: { authenticated?: boolean } = {}) => {
      try {
        return await goFetch('/v1/me');
      } catch (err: unknown) {
        const status = (err as { status?: number })?.status;
        if (status === 404) {
          await goFetch('/v1/me/sync', { method: 'POST' });
          return await goFetch('/v1/me');
        }
        if (status === 401 && options.authenticated) return null;
        throw err;
      }
    }),
  };
});

const mockGoFetch = vi.mocked(goFetch);

const profile: MeProfile = {
  id: 'u1',
  email: 'alice@test.dev',
  name: 'Alice',
  username: 'alice',
  logoUrl: null,
  onboardingText: null,
  pronouns: null,
  role: 'user',
  walletBalanceCents: 0,
  hasCompletedOnboarding: false,
  isCertified: false,
  advancedSettingsMode: false,
  readingLanguages: [],
  createdAt: '2026-01-01T00:00:00Z',
  followsCount: 0,
  mutedWordsCount: 0,
};

const statusErr = (status: number) =>
  Object.assign(new Error('Utilisateur introuvable'), { status });

describe('fetchMeProfile', () => {
  beforeEach(() => mockGoFetch.mockReset());

  it('retourne le profil directement si /v1/me répond', async () => {
    mockGoFetch.mockResolvedValueOnce(profile);
    await expect(fetchMeProfile()).resolves.toBe(profile);
    expect(mockGoFetch).toHaveBeenCalledTimes(1);
  });

  it('`/v1/me` en 404 → auto-réparation : POST /v1/me/sync puis relit le profil', async () => {
    mockGoFetch
      .mockRejectedValueOnce(statusErr(404)) // GET /v1/me → ligne absente
      .mockResolvedValueOnce({ created: true }) // POST /v1/me/sync
      .mockResolvedValueOnce(profile); // GET /v1/me relu
    await expect(fetchMeProfile()).resolves.toBe(profile);
    expect(mockGoFetch.mock.calls.map((c) => [c[0], c[1]?.method])).toEqual([
      ['/v1/me', undefined],
      ['/v1/me/sync', 'POST'],
      ['/v1/me', undefined],
    ]);
  });

  it('propage les erreurs non-404 sans appeler /v1/me/sync', async () => {
    const err = new Error('Go API 500');
    mockGoFetch.mockRejectedValueOnce(err);
    await expect(fetchMeProfile()).rejects.toBe(err);
    expect(mockGoFetch).toHaveBeenCalledTimes(1);
  });

  // Régression du 2026-12-07 : « Token invalide ou expiré » (401 Go) faisait
  // tomber /home en 500 alors que le visiteur n'était qu'un anonyme mal cookie.
  it('rend `null` en mode rendu quand Go refuse la session (401)', async () => {
    mockGoFetch.mockRejectedValueOnce(statusErr(401));

    await expect(fetchMeProfile({ authenticated: true })).resolves.toBeNull();
    expect(mockGoFetch).toHaveBeenCalledTimes(1);
  });

  it('lève toujours un 401 hors mode rendu : une Server Action doit le voir', async () => {
    mockGoFetch.mockRejectedValueOnce(statusErr(401));

    await expect(fetchMeProfile()).rejects.toMatchObject({ status: 401 });
  });
});

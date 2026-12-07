import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

process.env.QOE_API_URL = 'http://localhost:8080';

const mockFetch = vi.fn();

/**
 * Auth Supabase pilotable : les tests de jeton ont besoin de décider si la
 * session stockée est encore bonne et ce que rend un rafraîchissement.
 */
const auth = vi.hoisted(() => ({ getSession: vi.fn(), refreshSession: vi.fn() }));

vi.mock('@qoe/supabase/server', () => ({
  createClient: vi.fn().mockResolvedValue({ auth }),
}));

import { fetchMeWithSync } from '../actions/utils/go-client';

function okResponse(body: unknown) {
  return {
    ok: true,
    status: 200,
    headers: new Headers({ 'Content-Type': 'application/json' }),
    json: async () => body,
  };
}

function errorResponse(status: number, errorMsg = 'Not found') {
  return {
    ok: false,
    status,
    headers: new Headers({ 'Content-Type': 'application/json' }),
    json: async () => ({ error: errorMsg }),
  };
}

const nowSeconds = () => Math.floor(Date.now() / 1000);

describe('fetchMeWithSync', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', mockFetch);
    mockFetch.mockReset();
    auth.getSession.mockReset();
    auth.refreshSession.mockReset();
    // Par défaut : une session saine, comme le middleware la laisse en cookie.
    auth.getSession.mockResolvedValue({ data: { session: { access_token: 'fake-jwt' } } });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renvoie directement le profil si /v1/me réussit', async () => {
    mockFetch.mockResolvedValueOnce(okResponse({ id: 'u1', email: 'test@qoe.fi' }));

    const user = await fetchMeWithSync();
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockFetch.mock.calls[0][0]).toBe('http://localhost:8080/v1/me');
    expect(user).toEqual({ id: 'u1', email: 'test@qoe.fi' });
  });

  it('appelle /v1/me/sync puis re-exécute /v1/me si 404', async () => {
    mockFetch
      .mockResolvedValueOnce(errorResponse(404, 'User not found'))
      .mockResolvedValueOnce(okResponse({ created: true }))
      .mockResolvedValueOnce(okResponse({ id: 'u1', email: 'test@qoe.fi' }));

    const user = await fetchMeWithSync();
    expect(mockFetch).toHaveBeenCalledTimes(3);
    expect(mockFetch.mock.calls[0][0]).toBe('http://localhost:8080/v1/me');
    expect(mockFetch.mock.calls[1][0]).toBe('http://localhost:8080/v1/me/sync');
    expect(mockFetch.mock.calls[1][1]?.method).toBe('POST');
    expect(mockFetch.mock.calls[2][0]).toBe('http://localhost:8080/v1/me');
    expect(user).toEqual({ id: 'u1', email: 'test@qoe.fi' });
  });

  it('propage l’erreur si le status n’est pas 404', async () => {
    mockFetch.mockResolvedValueOnce(errorResponse(500, 'Server error'));

    await expect(fetchMeWithSync()).rejects.toThrow('Server error');
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  describe('session refusée (401 Go)', () => {
    it('rend `null` pour un rendu : la page reste anonyme au lieu de tomber', async () => {
      mockFetch.mockResolvedValueOnce(errorResponse(401, 'Token invalide ou expiré'));

      await expect(fetchMeWithSync({ authenticated: true })).resolves.toBeNull();
      // Aucune tentative de synchronisation sur un refus d’authentification.
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it('lève hors mode rendu : une Server Action doit voir le refus', async () => {
      mockFetch.mockResolvedValueOnce(errorResponse(401, 'Token invalide ou expiré'));

      await expect(fetchMeWithSync()).rejects.toMatchObject({ status: 401 });
    });
  });

  describe('jeton envoyé à Go', () => {
    it('rafraîchit un jeton expiré et transmet le jeton frais', async () => {
      auth.getSession.mockResolvedValue({
        data: { session: { access_token: 'dead-jwt', expires_at: nowSeconds() - 10 } },
      });
      auth.refreshSession.mockResolvedValue({
        data: { session: { access_token: 'fresh-jwt' } },
      });
      mockFetch.mockResolvedValueOnce(okResponse({ id: 'u1' }));

      await fetchMeWithSync();

      expect(auth.refreshSession).toHaveBeenCalledTimes(1);
      const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
      expect((init.headers as Record<string, string>)['Authorization']).toBe('Bearer fresh-jwt');
    });

    it('garde le jeton encore valide sans rafraîchir', async () => {
      auth.getSession.mockResolvedValue({
        data: { session: { access_token: 'live-jwt', expires_at: nowSeconds() + 3600 } },
      });
      mockFetch.mockResolvedValueOnce(okResponse({ id: 'u1' }));

      await fetchMeWithSync();

      expect(auth.refreshSession).not.toHaveBeenCalled();
      const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
      expect((init.headers as Record<string, string>)['Authorization']).toBe('Bearer live-jwt');
    });

    it('rafraîchit aussi à moins d’une minute de l’expiration', async () => {
      auth.getSession.mockResolvedValue({
        data: { session: { access_token: 'almost-dead', expires_at: nowSeconds() + 30 } },
      });
      auth.refreshSession.mockResolvedValue({
        data: { session: { access_token: 'fresh-jwt' } },
      });
      mockFetch.mockResolvedValueOnce(okResponse({ id: 'u1' }));

      await fetchMeWithSync();

      expect(auth.refreshSession).toHaveBeenCalledTimes(1);
    });

    it('part sans Authorization quand il n’y a pas de session', async () => {
      auth.getSession.mockResolvedValue({ data: { session: null } });
      mockFetch.mockResolvedValueOnce(errorResponse(401, 'Token invalide ou expiré'));

      await expect(fetchMeWithSync({ authenticated: true })).resolves.toBeNull();
      const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
      expect((init.headers as Record<string, string>)['Authorization']).toBeUndefined();
    });

    it('garde le jeton courant si le rafraîchissement échoue', async () => {
      auth.getSession.mockResolvedValue({
        data: { session: { access_token: 'dead-jwt', expires_at: nowSeconds() - 10 } },
      });
      auth.refreshSession.mockRejectedValue(new Error('auth injoignable'));
      mockFetch.mockResolvedValueOnce(okResponse({ id: 'u1' }));

      await fetchMeWithSync();

      const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
      expect((init.headers as Record<string, string>)['Authorization']).toBe('Bearer dead-jwt');
    });
  });
});

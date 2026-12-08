import { beforeEach, describe, expect, it, vi } from 'vitest';

const { goFetch } = vi.hoisted(() => ({ goFetch: vi.fn() }));

vi.mock('@qoe/sdk/actions/utils/go-client', () => ({ goFetch }));

const { fetchTenantRecommendations } = await import('../tenant-data');

function httpError(status: number): Error & { status: number } {
  return Object.assign(new Error(`Go API ${status}`), { status });
}

describe('fetchTenantRecommendations', () => {
  let warn: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    goFetch.mockReset();
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  it('rend les recommandations renvoyées par l’API', async () => {
    goFetch.mockResolvedValue({
      items: [{ id: 'p1', name: 'Pub', slug: 'pub', subdomain: 'pub' }],
    });

    await expect(fetchTenantRecommendations('climat')).resolves.toHaveLength(1);
    expect(goFetch).toHaveBeenCalledWith('/v1/publishers/by-domain/climat/recommendations');
  });

  it('traite un 404 (publisher inexistant) comme « aucune recommandation », sans erreur', async () => {
    goFetch.mockRejectedValue(httpError(404));

    await expect(fetchTenantRecommendations('inconnu-xyz')).resolves.toEqual([]);
    expect(warn).not.toHaveBeenCalled();
  });

  it('avertit toujours quand l’API tombe vraiment', async () => {
    goFetch.mockRejectedValue(httpError(503));

    await expect(fetchTenantRecommendations('inconnu-xyz')).resolves.toEqual([]);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('accepte une réponse sans items', async () => {
    goFetch.mockResolvedValue({});

    await expect(fetchTenantRecommendations('climat')).resolves.toEqual([]);
  });
});

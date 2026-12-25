import { describe, expect, it, vi } from 'vitest';
import { checkApiStatus, parseApiStatus } from '../service-status';

describe('service-status — sonde publique', () => {
  it('lit {status:"ok"} comme opérationnel et tout le reste comme dégradé', () => {
    expect(parseApiStatus({ status: 'ok' })).toBe('operational');
    expect(parseApiStatus({ status: 'draining' })).toBe('degraded');
    expect(parseApiStatus(null)).toBe('degraded');
    expect(parseApiStatus([])).toBe('degraded');
  });

  it('répond opérationnel sur 200 + status ok, avec un signal de timeout', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ status: 'ok' }),
    });
    expect(await checkApiStatus({ apiUrl: 'https://api.test/', fetchImpl })).toBe('operational');
    const [url, init] = fetchImpl.mock.calls[0] as [
      string,
      { cache?: string; signal?: AbortSignal },
    ];
    expect(url).toBe('https://api.test/healthz');
    expect(init.cache).toBe('no-store');
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('répond dégradé sur un statut HTTP non-OK, indisponible sur panne ou absence d’URL', async () => {
    const failing = vi.fn().mockRejectedValue(new Error('down'));
    expect(await checkApiStatus({ apiUrl: 'https://api.test', fetchImpl: failing })).toBe(
      'unavailable'
    );
    const notOk = vi.fn().mockResolvedValue({ ok: false, json: async () => ({ status: 'ok' }) });
    expect(await checkApiStatus({ apiUrl: 'https://api.test', fetchImpl: notOk })).toBe('degraded');
    expect(await checkApiStatus({ apiUrl: '  ' })).toBe('unavailable');
  });
});

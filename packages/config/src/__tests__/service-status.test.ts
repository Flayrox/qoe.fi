import { describe, expect, it } from 'vitest';
import {
  MAINTENANCE_PATH,
  checkApiStatus,
  isMaintenanceModeEnabled,
  parseApiStatus,
  parseMaintenanceConfig,
  shouldBypassMaintenance,
} from '../service-status';

describe('@qoe/config/service-status — sonde et maintenance', () => {
  it('classe la réponse /healthz sans jamais lever', async () => {
    expect(parseApiStatus({ status: 'ok' })).toBe('operational');
    expect(parseApiStatus({ status: 'down' })).toBe('degraded');
    expect(parseApiStatus(null)).toBe('degraded');

    const ok = await checkApiStatus({
      apiUrl: 'http://api.test/',
      fetchImpl: (async () =>
        new Response(JSON.stringify({ status: 'ok' }), { status: 200 })) as typeof fetch,
    });
    expect(ok).toBe('operational');

    const down = await checkApiStatus({
      apiUrl: 'http://api.test',
      fetchImpl: (async () => {
        throw new Error('offline');
      }) as typeof fetch,
    });
    expect(down).toBe('unavailable');

    const degraded = await checkApiStatus({
      apiUrl: 'http://api.test',
      fetchImpl: (async () => new Response('nope', { status: 503 })) as typeof fetch,
    });
    expect(degraded).toBe('degraded');

    expect(await checkApiStatus({ apiUrl: '   ' })).toBe('unavailable');
  });

  it('lit le mode maintenance et ses options depuis l’environnement', () => {
    expect(isMaintenanceModeEnabled({})).toBe(false);
    expect(isMaintenanceModeEnabled({ QOE_MAINTENANCE_MODE: '0' })).toBe(false);
    expect(isMaintenanceModeEnabled({ QOE_MAINTENANCE_MODE: ' TRUE ' })).toBe(true);

    expect(parseMaintenanceConfig({ QOE_MAINTENANCE_MODE: '1' })).toEqual({ enabled: true });
    expect(
      parseMaintenanceConfig({
        QOE_MAINTENANCE_MODE: 'on',
        QOE_MAINTENANCE_MESSAGE: '  Mise à jour en cours  ',
        QOE_MAINTENANCE_UNTIL: '2026-12-31T10:00:00Z',
      })
    ).toEqual({
      enabled: true,
      message: 'Mise à jour en cours',
      until: '2026-12-31T10:00:00.000Z',
    });
    expect(
      parseMaintenanceConfig({
        QOE_MAINTENANCE_MODE: '1',
        QOE_MAINTENANCE_MESSAGE: 'x'.repeat(600),
        QOE_MAINTENANCE_UNTIL: 'demain',
      })
    ).toEqual({ enabled: true, message: 'x'.repeat(500) });
  });

  it('garde les pages utiles et les assets accessibles en maintenance', () => {
    expect(shouldBypassMaintenance(MAINTENANCE_PATH)).toBe(true);
    expect(shouldBypassMaintenance('/statut')).toBe(true);
    expect(shouldBypassMaintenance('/quoi-de-neuf')).toBe(true);
    expect(shouldBypassMaintenance('/legal/cookies')).toBe(true);
    expect(shouldBypassMaintenance('/support')).toBe(true);
    expect(shouldBypassMaintenance('/_next/static/chunk.js')).toBe(true);
    expect(shouldBypassMaintenance('/healthz')).toBe(true);
    expect(shouldBypassMaintenance('/robots.txt')).toBe(true);

    expect(shouldBypassMaintenance('/')).toBe(false);
    expect(shouldBypassMaintenance('/home')).toBe(false);
    expect(shouldBypassMaintenance('/article/mon-billet')).toBe(false);
  });
});

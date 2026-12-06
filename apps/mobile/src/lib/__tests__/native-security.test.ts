import { describe, expect, it } from 'vitest';

import appConfig from '../../../app.json';

const app = appConfig.expo as {
  ios: { infoPlist: Record<string, unknown> };
  android: { allowBackup: boolean; blockedPermissions: string[] };
  updates?: { url?: string };
};

describe('configuration native — durcissement', () => {
  it('interdit le HTTP arbitraire iOS et n’expose que le réseau local', () => {
    const ats = app.ios.infoPlist.NSAppTransportSecurity as Record<string, unknown>;
    expect(ats.NSAllowsArbitraryLoads).toBe(false);
    expect(ats.NSAllowsLocalNetworking).toBe(true);
  });

  it('force les mises à jour OTA en HTTPS', () => {
    expect(app.updates?.url).toMatch(/^https:\/\//);
  });

  it('désactive la sauvegarde Android et retire les permissions inutiles', () => {
    expect(app.android.allowBackup).toBe(false);
    expect(app.android.blockedPermissions).toEqual(
      expect.arrayContaining([
        'android.permission.RECORD_AUDIO',
        'android.permission.CAMERA',
        'android.permission.SYSTEM_ALERT_WINDOW',
      ])
    );
  });
});

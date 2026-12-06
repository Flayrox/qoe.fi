import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

const mobileRoot = process.cwd();

function read(relative: string): string {
  return readFileSync(resolve(mobileRoot, relative), 'utf8');
}

describe('configuration native — durcissement', () => {
  it('interdit le HTTP arbitraire iOS et n’expose que le réseau local', () => {
    const app = JSON.parse(read('app.json')) as {
      expo: { ios: { infoPlist: Record<string, unknown> } };
    };
    const ats = app.expo.ios.infoPlist.NSAppTransportSecurity as Record<string, unknown>;
    expect(ats.NSAllowsArbitraryLoads).toBe(false);
    expect(ats.NSAllowsLocalNetworking).toBe(true);

    const plist = read('ios/Qoe/Info.plist');
    expect(plist).toContain('<key>NSAllowsArbitraryLoads</key>');
    expect(plist).not.toMatch(/<key>NSAllowsArbitraryLoads<\/key>\s*<true\/>/);
  });

  it('force les mises à jour OTA en HTTPS dans les projets natifs', () => {
    expect(read('ios/Qoe/Supporting/Expo.plist')).toContain(
      '<string>https://updates.qoe.fi</string>'
    );
    const manifest = read('android/app/src/main/AndroidManifest.xml');
    expect(manifest).toContain('android:value="https://updates.qoe.fi"');
    expect(manifest).not.toContain('http://localhost:3999');
  });

  it('désactive la sauvegarde Android et retire les permissions inutiles', () => {
    const app = JSON.parse(read('app.json')) as {
      expo: { android: { allowBackup: boolean; blockedPermissions: string[] } };
    };
    expect(app.expo.android.allowBackup).toBe(false);
    expect(app.expo.android.blockedPermissions).toEqual(
      expect.arrayContaining([
        'android.permission.RECORD_AUDIO',
        'android.permission.CAMERA',
        'android.permission.SYSTEM_ALERT_WINDOW',
      ])
    );

    const manifest = read('android/app/src/main/AndroidManifest.xml');
    expect(manifest).toContain('android:allowBackup="false"');
    expect(manifest).not.toContain('android.permission.RECORD_AUDIO');
    expect(manifest).not.toContain('android.permission.SYSTEM_ALERT_WINDOW');
  });
});

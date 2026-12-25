import { describe, expect, it } from 'vitest';
import { getMobileSurfaces } from '@qoe/config/surfaces';

// 🔒 Ces listes sont figées : elles prouvent que les onglets consommés par
// `app-tabs.tsx` / `app-tabs.web.tsx` viennent du manifeste partagé et qu'une
// entrée retirée ou renommée ne passe pas inaperçue. Le branchement réel des
// deux fichiers est verrouillé par `app-tabs.wiring.test.ts` et le check 11
// d'`arch-audit.mjs`.
describe('onglets mobile issus du manifeste', () => {
  it('natif : feed, explorer, activité, profil', () => {
    const tabs = getMobileSurfaces('native');
    expect(tabs.map((tab) => tab.id)).toEqual([
      'mobile.feed',
      'mobile.explore',
      'mobile.notifications',
      'mobile.profile',
    ]);
    expect(tabs.map((tab) => tab.routeName)).toEqual([
      'index',
      'explore',
      'notifications',
      'profile',
    ]);
  });

  it('web : feed, explorer, activité, messages, profil', () => {
    const tabs = getMobileSurfaces('web');
    expect(tabs.map((tab) => tab.id)).toEqual([
      'mobile.feed',
      'mobile.explore',
      'mobile.notifications',
      'mobile.messages',
      'mobile.profile',
    ]);
    expect(tabs.map((tab) => tab.routeName)).toEqual([
      'index',
      'explore',
      'notifications',
      'messages',
      'profile',
    ]);
    expect(tabs.map((tab) => tab.path)).toEqual([
      '/',
      '/explore',
      '/notifications',
      '/messages',
      '/profile',
    ]);
  });
});

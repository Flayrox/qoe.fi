import { describe, expect, it } from 'vitest';

import {
  isVerifiedAccount,
  resolveDisplayName,
  resolveInitials,
  resolvePublicHandle,
  shouldShowPublicHandle,
} from '../identity';
import { CREATOR_HUB_PILLARS, getMobileSurfaces, getStudioMobileSurfaces } from '../surfaces';

describe('identité partagée', () => {
  it('résout le handle public sans jamais le fabriquer', () => {
    expect(resolvePublicHandle({ username: '@camille' })).toBe('camille');
    expect(resolvePublicHandle({ username: null, subdomain: 'media-clair' })).toBe('media-clair');
    expect(resolvePublicHandle({})).toBe('');
  });

  it('choisit le nom affiché dans l’ordre nom → handle → repli', () => {
    expect(resolveDisplayName({ name: 'Camille Martin', username: 'camille' })).toBe(
      'Camille Martin'
    );
    expect(resolveDisplayName({ name: '  ', username: 'camille' })).toBe('camille');
    expect(resolveDisplayName(null, 'Un utilisateur')).toBe('Un utilisateur');
    expect(resolveDisplayName({})).toBe('Utilisateur');
  });

  it('n’active le badge vérifié que sur le champ serveur isCertified', () => {
    expect(isVerifiedAccount({ isCertified: true })).toBe(true);
    expect(isVerifiedAccount({ isCertified: false })).toBe(false);
    expect(isVerifiedAccount(null)).toBe(false);
  });

  it('masque un handle identique au nom affiché', () => {
    expect(shouldShowPublicHandle('Camille', 'camille')).toBe(false);
    expect(shouldShowPublicHandle('Camille Martin', 'camille')).toBe(true);
    expect(shouldShowPublicHandle('Camille', '')).toBe(false);
  });

  it('calcule des initiales de repli stables', () => {
    expect(resolveInitials('Camille Martin', 'camille')).toBe('CM');
    expect(resolveInitials(null, 'media-clair')).toBe('MC');
    expect(resolveInitials('Qoe', 'qoe')).toBe('QO');
    expect(resolveInitials(null, null)).toBe('?');
  });
});

describe('surfaces studio mobile', () => {
  it('expose les sections créateur sans polluer onglets et sidebar lecteur', () => {
    const studio = getStudioMobileSurfaces();
    const labels = studio.map((s) => s.defaultLabel);
    expect(labels).toContain('Analytics');
    expect(labels).toContain('Médiathèque');
    expect(labels).toContain('Newsletters');
    expect(labels).toContain('Développeur');
    expect(labels).toContain('Réglages');
    expect(studio.every((s) => s.showInSidebar === false && s.showInCmdK === false)).toBe(true);

    const mobileIds = getMobileSurfaces('native').map((s) => s.id);
    expect(mobileIds).not.toContain('mobile.studio.analytics');
    expect(mobileIds).not.toContain('mobile.studio.team');
  });

  it('déclare des chemins absolus et un pôle CreatorHubPillar pour chaque entrée', () => {
    const validPillars = new Set<string>(CREATOR_HUB_PILLARS);
    for (const surface of getStudioMobileSurfaces()) {
      expect(surface.path.startsWith('/studio/')).toBe(true);
      expect(surface.studioGroup && validPillars.has(surface.studioGroup)).toBe(true);
      expect(surface.keywords.length).toBeGreaterThan(0);
    }
  });
});

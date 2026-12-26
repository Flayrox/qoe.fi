import { describe, expect, it } from 'vitest';

import {
  SCROLL_CHROME_THRESHOLDS,
  getBottomChromePolicy,
  resolveBottomChromeMode,
} from './bottom-chrome-policy';

describe('bottom-chrome-policy', () => {
  it('résout le mode adapté à chaque type de route', () => {
    expect(resolveBottomChromeMode(['(tabs)', 'index'])).toBe('tabs-morph');
    expect(resolveBottomChromeMode(['(tabs)', 'profile'])).toBe('tabs-morph');
    expect(resolveBottomChromeMode(['user', '[username]'])).toBe('profile-dock');
    expect(resolveBottomChromeMode(['user', '[username]', 'follow'])).toBe('none');
    expect(resolveBottomChromeMode(['thought', '[id]'])).toBe('reply-capsule');
    expect(resolveBottomChromeMode(['article', '[slug]'])).toBe('reader-toolbar');
    expect(resolveBottomChromeMode(['compose'])).toBe('none');
    expect(resolveBottomChromeMode(['studio', 'index'])).toBe('none');
  });

  it('garantit la visibilité continue du dock sur le profil tiers et zéro flou bas permanent', () => {
    const profileDock = getBottomChromePolicy('profile-dock');
    expect(profileDock.keepsBottomNav).toBe(true);
    expect(profileDock.morphsOnScroll).toBe(false);
    expect(profileDock.usesBottomEdgeBlur).toBe(false);

    const tabsMorph = getBottomChromePolicy('tabs-morph');
    expect(tabsMorph.keepsBottomNav).toBe(true);
    expect(tabsMorph.morphsOnScroll).toBe(true);
    expect(tabsMorph.usesBottomEdgeBlur).toBe(false);

    const reply = getBottomChromePolicy('reply-capsule');
    expect(reply.keepsBottomNav).toBe(false);
    expect(reply.usesBottomEdgeBlur).toBe(false);
  });

  it('expose des seuils de scroll cumulés cohérents', () => {
    expect(SCROLL_CHROME_THRESHOLDS.collapseMinY).toBeGreaterThan(
      SCROLL_CHROME_THRESHOLDS.topRestoreY
    );
    expect(SCROLL_CHROME_THRESHOLDS.downAccumThreshold).toBeGreaterThan(
      SCROLL_CHROME_THRESHOLDS.upAccumThreshold
    );
  });
});

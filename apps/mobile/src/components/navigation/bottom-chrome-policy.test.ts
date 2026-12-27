import { describe, expect, it } from 'vitest';

import {
  CHROME_METRICS,
  SCROLL_CHROME_THRESHOLDS,
  getBottomChromePolicy,
  isStudioRootRoute,
  resolveBottomChromeMode,
  resolveStudioTabIndex,
} from './bottom-chrome-policy';

describe('bottom-chrome-policy', () => {
  it('résout le mode adapté à chaque type de route', () => {
    expect(resolveBottomChromeMode(['(tabs)', 'index'])).toBe('tabs-morph');
    expect(resolveBottomChromeMode(['(tabs)', 'profile'])).toBe('tabs-morph');
    expect(resolveBottomChromeMode(['user', '[username]'])).toBe('profile-dock');
    expect(resolveBottomChromeMode(['user', '[username]', 'follow'])).toBe('none');
    expect(resolveBottomChromeMode(['thought', '[id]'])).toBe('reply-capsule');
    expect(resolveBottomChromeMode(['article', '[slug]'])).toBe('reader-toolbar');
    expect(resolveBottomChromeMode(['compose'])).toBe('compose-modal');
    expect(resolveBottomChromeMode(['studio', 'index'])).toBe('studio-tabs');
    expect(resolveBottomChromeMode(['studio', 'articles'])).toBe('studio-tabs');
    expect(resolveBottomChromeMode(['studio', 'analytics'])).toBe('studio-tabs');
    expect(resolveBottomChromeMode(['studio', 'audience'])).toBe('studio-tabs');
    expect(resolveBottomChromeMode(['studio', 'articles', 'new'])).toBe('none');
    expect(resolveBottomChromeMode(['studio', 'settings'])).toBe('none');
    expect(resolveStudioTabIndex(['studio', 'articles'])).toBe(1);
    expect(isStudioRootRoute(['studio', 'analytics'])).toBe(true);
    expect(isStudioRootRoute(['studio', 'articles', '[id]'])).toBe(false);
  });

  it('garantit la tab bar persistante sur onglets + profil tiers + racines Studio et zéro flou bas', () => {
    const studioTabs = getBottomChromePolicy('studio-tabs');
    expect(studioTabs.showsTabBar).toBe(true);
    expect(studioTabs.fabMode).toBe('article');
    expect(studioTabs.morphsOnScroll).toBe(true);
    expect(studioTabs.usesBottomEdgeBlur).toBe(false);
    const profileDock = getBottomChromePolicy('profile-dock');
    expect(profileDock.showsTabBar).toBe(true);
    expect(profileDock.fabMode).toBe('mention');
    expect(profileDock.morphsOnScroll).toBe(true);
    expect(profileDock.usesBottomEdgeBlur).toBe(false);

    const tabsMorph = getBottomChromePolicy('tabs-morph');
    expect(tabsMorph.showsTabBar).toBe(true);
    expect(tabsMorph.fabMode).toBe('compose');
    expect(tabsMorph.morphsOnScroll).toBe(true);
    expect(tabsMorph.usesBottomEdgeBlur).toBe(false);

    const composeModal = getBottomChromePolicy('compose-modal');
    expect(composeModal.freezesTabBar).toBe(true);

    const reply = getBottomChromePolicy('reply-capsule');
    expect(reply.showsTabBar).toBe(true);
    expect(reply.fabMode).toBe('none');
    expect(reply.morphsOnScroll).toBe(true);
    expect(reply.usesBottomEdgeBlur).toBe(false);
  });

  it('expose des métriques chrome et seuils de scroll cohérents', () => {
    expect(CHROME_METRICS.buttonSize).toBe(40);
    expect(CHROME_METRICS.buttonRadius).toBe(20);
    expect(SCROLL_CHROME_THRESHOLDS.collapseMinY).toBeGreaterThan(
      SCROLL_CHROME_THRESHOLDS.topRestoreY
    );
    expect(SCROLL_CHROME_THRESHOLDS.downAccumThreshold).toBeGreaterThan(
      SCROLL_CHROME_THRESHOLDS.upAccumThreshold
    );
  });
});

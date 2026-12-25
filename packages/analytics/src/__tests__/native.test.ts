import { describe, expect, it, vi } from 'vitest';

import {
  buildUmamiBody,
  classifyReadingStatus,
  consentPrefersOptOut,
  createMobileAnalytics,
  normalizeMobileAnalyticsPath,
  sanitizeAnalyticsData,
} from '../native';

describe('normalizeMobileAnalyticsPath', () => {
  it('normalise les routes dynamiques sans identifiant ni requête', () => {
    expect(normalizeMobileAnalyticsPath('/')).toBe('/mobile');
    expect(normalizeMobileAnalyticsPath('/explore?q=secret#top')).toBe('/mobile/explore');
    expect(normalizeMobileAnalyticsPath('/article/mon-slug?ref=email')).toBe(
      '/mobile/article/[slug]'
    );
    expect(normalizeMobileAnalyticsPath('/user/alice')).toBe('/mobile/user/[username]');
    expect(normalizeMobileAnalyticsPath('/user/alice/follow')).toBe(
      '/mobile/user/[username]/follow'
    );
    expect(normalizeMobileAnalyticsPath('/thought/p-42')).toBe('/mobile/thought/[id]');
    expect(normalizeMobileAnalyticsPath('/conversation/c-1')).toBe('/mobile/conversation/[id]');
    expect(normalizeMobileAnalyticsPath('/post/abc/quote')).toBe('/mobile/post/[id]/[kind]');
    expect(normalizeMobileAnalyticsPath('/legal/cookies')).toBe('/mobile/legal/[slug]');
  });
});

describe('sanitizeAnalyticsData', () => {
  it('retire les clés personnelles et borne les chaînes', () => {
    const out = sanitizeAnalyticsData({
      slug: 'article-1',
      length: 42,
      status: 'READ_COMPLETE',
      email: 'x@y.z',
      username: 'alice',
      userId: 'u1',
      content: 'texte privé',
      long: 'a'.repeat(300),
      nested: { secret: true },
    });
    expect(out).toEqual({
      slug: 'article-1',
      length: 42,
      status: 'READ_COMPLETE',
      long: 'a'.repeat(120),
    });
  });

  it('retourne undefined si rien ne reste', () => {
    expect(sanitizeAnalyticsData({ email: 'x@y.z' })).toBeUndefined();
    expect(sanitizeAnalyticsData()).toBeUndefined();
  });
});

describe('buildUmamiBody', () => {
  it('construit une vue de page sans nom d’événement', () => {
    const body = buildUmamiBody({
      websiteId: 'site-1',
      deviceId: 'mob-anon',
      url: '/mobile/feed',
      title: 'Feed',
      language: 'fr-FR',
    });
    expect(body).toEqual({
      type: 'event',
      payload: {
        website: 'site-1',
        hostname: 'qoe.fi',
        url: '/mobile/feed',
        id: 'mob-anon',
        title: 'Feed',
        language: 'fr-FR',
      },
    });
  });

  it('construit un événement avec données filtrées et nom borné', () => {
    const body = buildUmamiBody({
      websiteId: 'site-1',
      deviceId: 'mob-anon',
      url: '/mobile/article/[slug]',
      event: 'article_viewed'.repeat(10),
      data: { articleId: 'art-1', slug: 'hello', email: 'a@b.c' },
    });
    expect(body?.payload.name).toHaveLength(50);
    expect(body?.payload.data).toEqual({ articleId: 'art-1', slug: 'hello' });
  });

  it('refuse sans websiteId ou identifiant d’appareil', () => {
    expect(buildUmamiBody({ websiteId: '', deviceId: 'd', url: '/mobile' })).toBeNull();
    expect(buildUmamiBody({ websiteId: 's', deviceId: '', url: '/mobile' })).toBeNull();
  });
});

describe('createMobileAnalytics', () => {
  it('envoie vu de page et événement au même endpoint Umami', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true });
    const analytics = createMobileAnalytics({
      endpoint: 'https://qoe.fi/_q/api/send',
      websiteId: 'site-1',
      getDeviceId: () => 'mob-anon',
      isDisabled: () => false,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    await analytics.trackPageview('/article/mon-slug');
    await analytics.trackEvent('login_completed', { method: 'email', email: 'x@y.z' });

    expect(fetchImpl).toHaveBeenCalledTimes(2);
    const first = JSON.parse(fetchImpl.mock.calls[0]![1].body);
    expect(first).toEqual({
      type: 'event',
      payload: {
        website: 'site-1',
        hostname: 'qoe.fi',
        url: '/mobile/article/[slug]',
        id: 'mob-anon',
      },
    });
    const second = JSON.parse(fetchImpl.mock.calls[1]![1].body);
    expect(second.payload.name).toBe('login_completed');
    expect(second.payload.data).toEqual({ method: 'email' });
    expect(second.payload.id).toBe('mob-anon');
  });

  it('ne envoie rien quand le suivi est refusé ou non configuré', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true });
    const disabled = createMobileAnalytics({
      endpoint: 'https://qoe.fi/_q/api/send',
      websiteId: 'site-1',
      getDeviceId: () => 'mob-anon',
      isDisabled: () => true,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    await disabled.trackPageview('/');
    await disabled.trackEvent('login_completed');
    expect(fetchImpl).not.toHaveBeenCalled();

    const unconfigured = createMobileAnalytics({
      endpoint: '',
      websiteId: '',
      getDeviceId: () => 'mob-anon',
      isDisabled: () => false,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    await unconfigured.trackPageview('/');
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('avale les pannes réseau sans lever', async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new Error('offline'));
    const analytics = createMobileAnalytics({
      endpoint: 'https://qoe.fi/_q/api/send',
      websiteId: 'site-1',
      getDeviceId: () => 'mob-anon',
      isDisabled: () => false,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    await expect(analytics.trackPageview('/')).resolves.toBeUndefined();
  });
});

describe('consentPrefersOptOut', () => {
  it('suit la décision serveur seulement si elle existe', () => {
    expect(consentPrefersOptOut(null)).toBeNull();
    expect(consentPrefersOptOut({ analytics: false, updatedAt: '' })).toBeNull();
    expect(consentPrefersOptOut({ analytics: false, updatedAt: '2026-12-25T10:00:00Z' })).toBe(
      true
    );
    expect(consentPrefersOptOut({ analytics: true, updatedAt: '2026-12-25T10:00:00Z' })).toBe(
      false
    );
  });
});

describe('classifyReadingStatus exporté', () => {
  it('classe une lecture complète', () => {
    expect(classifyReadingStatus(180, 90, 5)).toBe('READ_COMPLETE');
  });
});

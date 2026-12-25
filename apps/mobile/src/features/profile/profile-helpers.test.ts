import { describe, expect, it } from 'vitest';

import {
  buildProfileTabs,
  extractDomainLabel,
  formatProfileMetric,
  formatRevenueMetric,
  formatTierPrice,
  isOwnProfile,
  resolveHeaderSubtitleCount,
  resolveProfileHandle,
} from './profile-helpers';

describe('profile-helpers', () => {
  it('construit les onglets selon isOwn et isMedia', () => {
    expect(buildProfileTabs({ isOwn: false, isMedia: false })).toEqual([
      { key: 'thoughts' },
      { key: 'replies' },
      { key: 'articles' },
    ]);

    expect(buildProfileTabs({ isOwn: true, isMedia: false })).toEqual([
      { key: 'thoughts' },
      { key: 'replies' },
      { key: 'articles' },
      { key: 'saved', locked: true },
    ]);

    expect(buildProfileTabs({ isOwn: false, isMedia: true })).toEqual([
      { key: 'thoughts' },
      { key: 'replies' },
      { key: 'articles' },
      { key: 'about' },
    ]);

    expect(buildProfileTabs({ isOwn: true, isMedia: true })).toEqual([
      { key: 'thoughts' },
      { key: 'replies' },
      { key: 'articles' },
      { key: 'saved', locked: true },
      { key: 'about' },
    ]);
  });

  it('formate les métriques compactes sans valeur négative ni NaN', () => {
    expect(formatProfileMetric(0, 'fr')).toBe('0');
    expect(formatProfileMetric(-5, 'fr')).toBe('0');
    expect(formatProfileMetric(Number.NaN, 'fr')).toBe('0');
    expect(formatProfileMetric(1250, 'fr')).toBe('1,2\u202Fk');
    expect(formatProfileMetric(1250, 'en')).toBe('1.2k');
  });

  it('formate les revenus MRR et prix des formules selon la locale', () => {
    expect(formatRevenueMetric(12500, 'fr')).toMatch(/125.*€/);
    expect(formatRevenueMetric(12500, 'en')).toMatch(/€.*125|125.*€/);
    expect(formatRevenueMetric(0, 'fr')).toMatch(/0.*€/);
    expect(formatTierPrice(490, 'fr')).toMatch(/4,90.*€/);
    expect(formatTierPrice(490, 'en')).toMatch(/4\.90/);
  });

  it('extrait un nom de domaine propre', () => {
    expect(extractDomainLabel('https://www.qoe.fi/articles')).toBe('qoe.fi');
    expect(extractDomainLabel('lejournal.fr/about')).toBe('lejournal.fr');
    expect(extractDomainLabel('')).toBe('');
  });

  it('résout le handle et détecte le propriétaire du profil', () => {
    const profile = {
      id: 'pub_1',
      ownerUserId: 'usr_1',
      name: 'Alice',
      slug: 'alice-slug',
      subdomain: 'alice',
      customDomain: null,
      heroText: null,
      logoUrl: null,
      headerImageUrl: null,
      isCertified: false,
      isFollowing: false,
      createdAt: '2026-01-01T00:00:00Z',
      type: 'PERSONAL' as const,
      _count: { followers: 10, following: 5, articles: 2 },
    };

    expect(resolveProfileHandle(profile)).toBe('alice');
    expect(isOwnProfile(profile, { id: 'usr_1', username: 'other' })).toBe(true);
    expect(isOwnProfile(profile, { id: 'usr_2', publisherId: 'pub_1' })).toBe(true);
    expect(isOwnProfile(profile, { id: 'usr_2', username: 'ALICE' })).toBe(true);
    expect(isOwnProfile(profile, { id: 'usr_2', username: 'bob' })).toBe(false);
    expect(isOwnProfile(profile, null)).toBe(false);
  });

  it('calcule le sous-titre du header replié', () => {
    expect(
      resolveHeaderSubtitleCount({
        thoughtsCount: 1,
        hasMoreThoughts: false,
        articlesCount: 0,
        locale: 'fr',
        singularThought: 'pensée',
        pluralThoughts: 'pensées',
        singularArticle: 'article',
        pluralArticles: 'articles',
      })
    ).toBe('1 pensée');

    expect(
      resolveHeaderSubtitleCount({
        thoughtsCount: 20,
        hasMoreThoughts: true,
        articlesCount: 3,
        locale: 'fr',
        singularThought: 'pensée',
        pluralThoughts: 'pensées',
        singularArticle: 'article',
        pluralArticles: 'articles',
      })
    ).toBe('20+ pensées');

    expect(
      resolveHeaderSubtitleCount({
        thoughtsCount: 0,
        hasMoreThoughts: false,
        articlesCount: 4,
        locale: 'fr',
        singularThought: 'pensée',
        pluralThoughts: 'pensées',
        singularArticle: 'article',
        pluralArticles: 'articles',
      })
    ).toBe('4 articles');
  });
});

import { describe, expect, it } from 'vitest';

import {
  buildDiscoverRows,
  computeEngagementCount,
  countActiveFilters,
  DEFAULT_EXPLORE_FILTERS,
  extractTrendingTags,
  flattenDiscoverArticles,
  flattenDiscoverCreators,
  formatReadingTimeLabel,
  normalizeArticleHit,
  selectEditorialHero,
  TRENDING_PREVIEW_LIMIT,
  type DiscoverArticleHit,
  type DiscoverCreatorHit,
  type DiscoverShelf,
} from './explore-helpers';

function makeArticle(id: string, coverImage: string | null): DiscoverArticleHit {
  return {
    id,
    slug: `slug-${id}`,
    title: `Titre ${id}`,
    excerpt: `Extrait ${id}`,
    coverImage,
    readingTime: 6,
    publishedAt: '2026-12-20T10:00:00.000Z',
    authorId: 'a1',
    author: {
      id: 'a1',
      name: 'Alice',
      username: 'alice',
      logoUrl: null,
      isCertified: true,
    },
    publisher: {
      id: 'p1',
      name: 'Journal Qoe',
      slug: 'journal-qoe',
      subdomain: 'journal',
      customDomain: null,
      logoUrl: null,
      type: 'MEDIA',
    },
    category: { id: 'c1', name: 'Tech', slug: 'tech' },
    likesCount: 10,
    repostsCount: 2,
    commentsCount: 3,
    isLiked: false,
    isBookmarked: false,
    isReposted: false,
  };
}

function makeCreator(id: string): DiscoverCreatorHit {
  return {
    id,
    name: `Creator ${id}`,
    username: `creator_${id}`,
    subdomain: null,
    customDomain: null,
    logoUrl: null,
    heroText: 'Journaliste indépendant',
    isCertified: false,
    affinityScore: 0.9,
    recentArticleTitle: null,
    subscribersCount: 1200,
  };
}

const SHELVES: DiscoverShelf[] = [
  {
    kind: 'out_of_bubble',
    id: 's1',
    title: 'À découvrir',
    articles: [makeArticle('a1', null), makeArticle('a2', 'https://cdn.example/cover-2.jpg')],
  },
  {
    kind: 'suggested_creators',
    id: 's2',
    title: 'Créateurs',
    articles: [makeArticle('a2', 'https://cdn.example/cover-2.jpg'), makeArticle('a3', null)],
    creators: [makeCreator('c1'), makeCreator('c2'), makeCreator('c1')],
  },
];

describe('explore-helpers', () => {
  it('sélectionne le 1er article à couverture comme hero éditorial', () => {
    const hero = selectEditorialHero(SHELVES);
    expect(hero?.article.id).toBe('a2');
    expect(hero?.shelfTitle).toBe('À découvrir');
  });

  it('se replie sur le 1er article si aucune couverture n’est présente', () => {
    const noCover: DiscoverShelf[] = [
      { kind: 'out_of_bubble', id: 's1', title: 'Étagère', articles: [makeArticle('a1', null)] },
    ];
    expect(selectEditorialHero(noCover)?.article.id).toBe('a1');
    expect(selectEditorialHero([])).toBeNull();
  });

  it('déduplique les articles et créateurs entre étagères', () => {
    expect(flattenDiscoverArticles(SHELVES, 'a2').map((a) => a.id)).toEqual(['a1', 'a3']);
    expect(flattenDiscoverCreators(SHELVES).map((c) => c.id)).toEqual(['c1', 'c2']);
  });

  it('extrait et classe les hashtags tendance sans doublon de casse', () => {
    const tags = extractTrendingTags([
      { id: '1', content: 'Débat sur #Climat et #Tech', tags: ['climat'] },
      { id: '2', content: 'Encore #tech et #Énergie', tags: [] },
    ]);
    expect(tags.slice(0, 2)).toEqual(['climat', 'Tech']);
    expect(tags).toContain('Énergie');
  });

  it('compte les filtres actifs par onglet et au global', () => {
    expect(countActiveFilters(DEFAULT_EXPLORE_FILTERS)).toBe(0);
    const active = {
      articleSort: 'recent' as const,
      articleLanguage: 'fr',
      articleCategoryId: '',
      thoughtSince: 7 as const,
      tagOnly: true,
      usersVerified: true,
    };
    expect(countActiveFilters(active, { tab: 'articles' })).toBe(2);
    expect(countActiveFilters(active, { tab: 'thoughts', hasQueryTag: false })).toBe(1);
    expect(countActiveFilters(active, { tab: 'thoughts', hasQueryTag: true })).toBe(2);
    expect(countActiveFilters(active, { tab: 'users' })).toBe(1);
    expect(countActiveFilters(active, { hasQueryTag: true })).toBe(5);
  });

  it('borne les tendances à 5 entrées max en mode Pour vous et Tendances', () => {
    const trendingPosts = Array.from({ length: 12 }, (_, idx) => ({
      id: `p${idx + 1}`,
      content: `Pensée tendance #${idx + 1} #actu`,
      likeCount: 100 - idx,
      repostCount: 10,
      replyCount: 5,
    }));
    const rowsForYou = buildDiscoverRows({
      filter: 'for_you',
      shelves: SHELVES,
      trendingPosts,
      trendingTags: ['actu'],
      labels: {
        trending: 'Tendances',
        seeMore: 'Voir plus',
        articles: 'Articles',
        creators: 'Créateurs',
      },
    });
    const trendRows = rowsForYou.filter((r) => r.kind === 'trending_post');
    expect(trendRows).toHaveLength(TRENDING_PREVIEW_LIMIT);
    expect(rowsForYou[0]?.kind).toBe('hero');

    const rowsTrending = buildDiscoverRows({
      filter: 'trending',
      shelves: SHELVES,
      trendingPosts,
      trendingTags: ['actu'],
      labels: {
        trending: 'Tendances',
        seeMore: 'Voir plus',
        articles: 'Articles',
        creators: 'Créateurs',
      },
    });
    expect(rowsTrending.filter((r) => r.kind === 'trending_post')).toHaveLength(
      TRENDING_PREVIEW_LIMIT
    );
  });

  it('normalise les hits Meilisearch et formate durée de lecture / engagement', () => {
    const hit = normalizeArticleHit(
      {
        title: 'Enquête énergie',
        slug: 'enquete-energie',
        publisherId: 'p1',
        coverUrl: 'https://cdn.example/c.jpg',
        readingTime: 7.4,
        isPremium: true,
      },
      0,
      'Article'
    );
    expect(hit.coverImage).toBe('https://cdn.example/c.jpg');
    expect(hit.isPremium).toBe(true);
    expect(formatReadingTimeLabel(hit.readingTime)).toBe('7 min');
    expect(formatReadingTimeLabel(0)).toBeNull();
    expect(computeEngagementCount({ likeCount: 4, repostCount: 2, replyCount: 1 })).toBe(7);
  });
});

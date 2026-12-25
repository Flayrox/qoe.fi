// =====================================================================
// 🧭 explore-helpers.ts — Modèles, filtres & composition éditoriale
// =====================================================================
// Logique pure testée en Node (`explore-helpers.test.ts`) : sélection du
// hero éditorial, déduplication des articles/créateurs, extraction des
// hashtags tendance, comptage des filtres actifs et normalisation des hits.
// =====================================================================

import type { QoeApiClient } from '@qoe/sdk/mobile';

type UnwrapOk<T> = T extends { ok: true; data: infer D } ? D : never;

export type DiscoverShelf = UnwrapOk<
  Awaited<ReturnType<QoeApiClient['getDiscover']>>
>['shelves'][number];
export type DiscoverArticleHit = NonNullable<DiscoverShelf['articles']>[number];
export type DiscoverCreatorHit = NonNullable<DiscoverShelf['creators']>[number];
export type SearchThoughtHit = UnwrapOk<
  Awaited<ReturnType<QoeApiClient['searchThoughts']>>
>['thoughts'][number];
export type SearchUserHit = UnwrapOk<Awaited<ReturnType<QoeApiClient['searchUsers']>>>[number];

export type SearchTab = 'articles' | 'thoughts' | 'users';
export type DiscoverFilter = 'for_you' | 'trending' | 'articles' | 'thoughts' | 'creators';
export type ThoughtPeriod = 0 | 1 | 7 | 30;
export type ArticleSort = 'relevance' | 'recent' | 'oldest';

export interface ExploreFilters {
  articleSort: ArticleSort;
  articleLanguage: string;
  articleCategoryId: string;
  thoughtSince: ThoughtPeriod;
  tagOnly: boolean;
  usersVerified: boolean;
}

export const DEFAULT_EXPLORE_FILTERS: ExploreFilters = {
  articleSort: 'relevance',
  articleLanguage: '',
  articleCategoryId: '',
  thoughtSince: 0,
  tagOnly: false,
  usersVerified: false,
};

export const TRENDING_PREVIEW_LIMIT = 5;
export const TRENDING_EXPANDED_LIMIT = 12;

export const DISCOVER_FILTERS: readonly {
  key: DiscoverFilter;
  labelKey: string;
  label: string;
}[] = [
  { key: 'for_you', labelKey: 'explore.filter_for_you', label: 'Pour vous' },
  { key: 'trending', labelKey: 'explore.filter_trending', label: 'Tendances' },
  { key: 'articles', labelKey: 'explore.filter_articles', label: 'Articles' },
  { key: 'thoughts', labelKey: 'explore.filter_thoughts', label: 'Pensées' },
  { key: 'creators', labelKey: 'explore.filter_creators', label: 'Créateurs' },
];

export const THOUGHT_PERIODS: readonly {
  value: ThoughtPeriod;
  labelKey: string;
  label: string;
}[] = [
  { value: 0, labelKey: 'explore.period_all', label: 'Tout' },
  { value: 1, labelKey: 'explore.period_day', label: '24 h' },
  { value: 7, labelKey: 'explore.period_week', label: '7 jours' },
  { value: 30, labelKey: 'explore.period_month', label: '30 jours' },
];

export const ARTICLE_SORTS: readonly {
  value: ArticleSort;
  labelKey: string;
  label: string;
}[] = [
  { value: 'relevance', labelKey: 'explore.sort_relevance', label: 'Pertinence' },
  { value: 'recent', labelKey: 'explore.sort_recent', label: 'Récents' },
  { value: 'oldest', labelKey: 'explore.sort_oldest', label: 'Anciens' },
];

export const ARTICLE_LANGUAGES: readonly {
  code: string;
  labelKey: string;
  label: string;
}[] = [
  { code: 'fr', labelKey: 'explore.lang_fr', label: 'Français' },
  { code: 'en', labelKey: 'explore.lang_en', label: 'English' },
  { code: 'es', labelKey: 'explore.lang_es', label: 'Español' },
  { code: 'de', labelKey: 'explore.lang_de', label: 'Deutsch' },
  { code: 'it', labelKey: 'explore.lang_it', label: 'Italiano' },
  { code: 'pt', labelKey: 'explore.lang_pt', label: 'Português' },
];

export interface TrendingPostLike {
  id: string;
  content: string;
  tags?: string[] | null;
  createdAt?: string | null;
  likeCount?: number | null;
  repostCount?: number | null;
  replyCount?: number | null;
  imageUrl?: string | null;
  author?: {
    id?: string | null;
    name?: string | null;
    username?: string | null;
    logoUrl?: string | null;
    isCertified?: boolean | null;
    type?: string | null;
  } | null;
}

export interface NormalizedArticleHit {
  id: string;
  title: string;
  slug?: string;
  publisherId?: string;
  subdomain?: string;
  publisherName?: string;
  publisherLogo?: string | null;
  authorName?: string | null;
  authorUsername?: string | null;
  authorLogo?: string | null;
  excerpt?: string | null;
  coverImage?: string | null;
  categoryName?: string | null;
  readingTime?: number | null;
  publishedAt?: string | null;
  isPremium?: boolean;
}

export interface EditorialHeroSelection {
  article: DiscoverArticleHit;
  shelfTitle: string;
}

function asNonEmptyString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function asPositiveNumber(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return null;
  return value;
}

/** Normalise un hit de recherche article Meilisearch aux champs facultatifs. */
export function normalizeArticleHit(
  raw: Record<string, unknown>,
  fallbackIndex: number,
  fallbackTitle: string
): NormalizedArticleHit {
  const id =
    asNonEmptyString(raw.id) ??
    asNonEmptyString(raw.slug) ??
    asNonEmptyString(raw.title) ??
    `article-${fallbackIndex}`;

  const coverImage = asNonEmptyString(raw.coverImage) ?? asNonEmptyString(raw.coverUrl) ?? null;

  return {
    id,
    title: asNonEmptyString(raw.title) ?? fallbackTitle,
    slug: asNonEmptyString(raw.slug),
    publisherId: asNonEmptyString(raw.publisherId),
    subdomain: asNonEmptyString(raw.subdomain),
    publisherName: asNonEmptyString(raw.publisherName) ?? asNonEmptyString(raw.subdomain),
    publisherLogo: asNonEmptyString(raw.publisherLogo) ?? null,
    authorName: asNonEmptyString(raw.authorName) ?? null,
    authorUsername: asNonEmptyString(raw.authorUsername) ?? null,
    authorLogo: asNonEmptyString(raw.authorLogo) ?? null,
    excerpt: asNonEmptyString(raw.excerpt) ?? null,
    coverImage,
    categoryName: asNonEmptyString(raw.categoryName) ?? asNonEmptyString(raw.category) ?? null,
    readingTime: asPositiveNumber(raw.readingTime),
    publishedAt: asNonEmptyString(raw.publishedAt) ?? null,
    isPremium: raw.isPremium === true,
  };
}

/** Compte l'engagement total d'une pensée tendance. */
export function computeEngagementCount(post: {
  likeCount?: number | null;
  repostCount?: number | null;
  replyCount?: number | null;
}): number {
  const likes = typeof post.likeCount === 'number' && post.likeCount > 0 ? post.likeCount : 0;
  const reposts =
    typeof post.repostCount === 'number' && post.repostCount > 0 ? post.repostCount : 0;
  const replies = typeof post.replyCount === 'number' && post.replyCount > 0 ? post.replyCount : 0;
  return likes + reposts + replies;
}

/** Formate une durée de lecture en minutes (`6 min`), null si absente. */
export function formatReadingTimeLabel(minutes: number | null | undefined): string | null {
  if (typeof minutes !== 'number' || !Number.isFinite(minutes) || minutes <= 0) return null;
  return `${Math.max(1, Math.round(minutes))} min`;
}

/** Extrait et classe les hashtags issus des pensées tendance. */
export function extractTrendingTags(
  posts: readonly TrendingPostLike[],
  limit: number = 8
): string[] {
  const counts = new Map<string, { label: string; count: number }>();
  const addTag = (raw: string) => {
    const label = raw.replace(/^#/, '').trim();
    if (!label) return;
    const key = label.toLocaleLowerCase();
    const existing = counts.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      counts.set(key, { label, count: 1 });
    }
  };

  for (const post of posts) {
    for (const tag of post.tags ?? []) addTag(tag);
    for (const match of post.content.matchAll(/#([\p{L}\p{N}_]{2,40})/gu)) {
      addTag(match[1]);
    }
  }

  return [...counts.values()]
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, limit)
    .map((entry) => entry.label);
}

/** Choisit le 1er article avec couverture pour le Hero éditorial (sinon le 1er article). */
export function selectEditorialHero(
  shelves: readonly DiscoverShelf[]
): EditorialHeroSelection | null {
  let firstFallback: EditorialHeroSelection | null = null;

  for (const shelf of shelves) {
    for (const article of shelf.articles ?? []) {
      if (!firstFallback) {
        firstFallback = { article, shelfTitle: shelf.title };
      }
      if (article.coverImage && article.coverImage.trim().length > 0) {
        return { article, shelfTitle: shelf.title };
      }
    }
  }

  return firstFallback;
}

/** Déduplique les articles de découverte en préservant l'ordre des étagères. */
export function flattenDiscoverArticles(
  shelves: readonly DiscoverShelf[],
  excludeId?: string
): DiscoverArticleHit[] {
  const seen = new Set<string>();
  if (excludeId) seen.add(excludeId);
  const result: DiscoverArticleHit[] = [];

  for (const shelf of shelves) {
    for (const article of shelf.articles ?? []) {
      if (!article.id || seen.has(article.id)) continue;
      seen.add(article.id);
      result.push(article);
    }
  }

  return result;
}

/** Déduplique les créateurs recommandés en préservant l'ordre des étagères. */
export function flattenDiscoverCreators(shelves: readonly DiscoverShelf[]): DiscoverCreatorHit[] {
  const seen = new Set<string>();
  const result: DiscoverCreatorHit[] = [];

  for (const shelf of shelves) {
    for (const creator of shelf.creators ?? []) {
      if (!creator.id || seen.has(creator.id)) continue;
      seen.add(creator.id);
      result.push(creator);
    }
  }

  return result;
}

/** Compte les filtres actifs (au global ou pour un onglet donné). */
export function countActiveFilters(
  filters: ExploreFilters,
  options?: { tab?: SearchTab; hasQueryTag?: boolean }
): number {
  const tab = options?.tab;
  const hasQueryTag = options?.hasQueryTag ?? true;
  let count = 0;

  if (!tab || tab === 'articles') {
    if (filters.articleSort !== 'relevance') count += 1;
    if (filters.articleLanguage) count += 1;
    if (filters.articleCategoryId) count += 1;
  }
  if (!tab || tab === 'thoughts') {
    if (filters.thoughtSince > 0) count += 1;
    if (filters.tagOnly && hasQueryTag) count += 1;
  }
  if (!tab || tab === 'users') {
    if (filters.usersVerified) count += 1;
  }

  return count;
}

export type DiscoverRow =
  | { kind: 'hero'; key: string; hero: EditorialHeroSelection }
  | {
      kind: 'section_header';
      key: string;
      title: string;
      actionLabel?: string;
      actionTarget?: DiscoverFilter;
    }
  | { kind: 'trending_tags'; key: string; tags: readonly string[] }
  | { kind: 'trending_post'; key: string; post: TrendingPostLike; rank: number }
  | { kind: 'article'; key: string; article: DiscoverArticleHit }
  | { kind: 'creator'; key: string; creator: DiscoverCreatorHit };

export interface BuildDiscoverRowsInput {
  filter: DiscoverFilter;
  shelves: readonly DiscoverShelf[];
  trendingPosts: readonly TrendingPostLike[];
  trendingTags: readonly string[];
  labels: {
    trending: string;
    seeMore: string;
    articles: string;
    creators: string;
  };
}

/** Construit la liste plate typée pour `FlashList` selon le filtre actif. */
export function buildDiscoverRows({
  filter,
  shelves,
  trendingPosts,
  trendingTags,
  labels,
}: BuildDiscoverRowsInput): DiscoverRow[] {
  const rows: DiscoverRow[] = [];
  const hero = selectEditorialHero(shelves);
  const articles = flattenDiscoverArticles(
    shelves,
    filter === 'for_you' || filter === 'articles' ? hero?.article.id : undefined
  );
  const creators = flattenDiscoverCreators(shelves);

  if (filter === 'for_you') {
    if (hero) {
      rows.push({ kind: 'hero', key: `hero-${hero.article.id}`, hero });
    }

    if (trendingPosts.length > 0) {
      rows.push({
        kind: 'section_header',
        key: 'header-trending',
        title: labels.trending,
        actionLabel: trendingPosts.length > TRENDING_PREVIEW_LIMIT ? labels.seeMore : undefined,
        actionTarget: trendingPosts.length > TRENDING_PREVIEW_LIMIT ? 'trending' : undefined,
      });
      if (trendingTags.length > 0) {
        rows.push({ kind: 'trending_tags', key: 'trending-tags', tags: trendingTags });
      }
      trendingPosts.slice(0, TRENDING_PREVIEW_LIMIT).forEach((post, idx) => {
        rows.push({ kind: 'trending_post', key: `trend-${post.id}`, post, rank: idx + 1 });
      });
    }

    if (articles.length > 0) {
      rows.push({
        kind: 'section_header',
        key: 'header-articles',
        title: labels.articles,
        actionLabel: articles.length > 6 ? labels.seeMore : undefined,
        actionTarget: articles.length > 6 ? 'articles' : undefined,
      });
      articles.slice(0, 6).forEach((article) => {
        rows.push({ kind: 'article', key: `art-${article.id}`, article });
      });
    }

    if (creators.length > 0) {
      rows.push({
        kind: 'section_header',
        key: 'header-creators',
        title: labels.creators,
        actionLabel: creators.length > 6 ? labels.seeMore : undefined,
        actionTarget: creators.length > 6 ? 'creators' : undefined,
      });
      creators.slice(0, 6).forEach((creator) => {
        rows.push({ kind: 'creator', key: `creator-${creator.id}`, creator });
      });
    }

    return rows;
  }

  if (filter === 'trending') {
    if (trendingPosts.length > 0) {
      rows.push({
        kind: 'section_header',
        key: 'header-trending',
        title: labels.trending,
      });
      if (trendingTags.length > 0) {
        rows.push({ kind: 'trending_tags', key: 'trending-tags', tags: trendingTags });
      }
      trendingPosts.slice(0, TRENDING_PREVIEW_LIMIT).forEach((post, idx) => {
        rows.push({ kind: 'trending_post', key: `trend-${post.id}`, post, rank: idx + 1 });
      });
    }
    return rows;
  }

  if (filter === 'articles') {
    if (hero) {
      rows.push({ kind: 'hero', key: `hero-${hero.article.id}`, hero });
    }
    if (articles.length > 0) {
      rows.push({
        kind: 'section_header',
        key: 'header-articles',
        title: labels.articles,
      });
      articles.forEach((article) => {
        rows.push({ kind: 'article', key: `art-${article.id}`, article });
      });
    }
    return rows;
  }

  if (filter === 'thoughts') {
    if (trendingPosts.length > 0) {
      rows.push({
        kind: 'section_header',
        key: 'header-thoughts',
        title: labels.trending,
      });
      if (trendingTags.length > 0) {
        rows.push({ kind: 'trending_tags', key: 'trending-tags', tags: trendingTags });
      }
      trendingPosts.slice(0, TRENDING_EXPANDED_LIMIT).forEach((post, idx) => {
        rows.push({ kind: 'trending_post', key: `trend-${post.id}`, post, rank: idx + 1 });
      });
    }
    return rows;
  }

  if (filter === 'creators') {
    if (creators.length > 0) {
      rows.push({
        kind: 'section_header',
        key: 'header-creators',
        title: labels.creators,
      });
      creators.forEach((creator) => {
        rows.push({ kind: 'creator', key: `creator-${creator.id}`, creator });
      });
    }
  }

  return rows;
}

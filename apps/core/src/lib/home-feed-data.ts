import { createClient } from '@qoe/supabase/server';
import type { FeedSlice } from '@/lib/feed-types';
import { getRequestDbUser, getCachedPromos } from '@/lib/cached-queries';
import { goFetch } from '@qoe/sdk/actions/utils/go-client';
import {
  buildVectorFeedPage,
  mapArticleToFeedItem,
  mapPublisherToAuthor,
  mapSliceToFeedItem,
  type ArticleWithDetails,
  type FeedItem,
  type HydrateArticle,
  type HydratePublisher,
} from '@/lib/vector-feed';
import type { ComponentProps } from 'react';
import type { FeedDashboard } from '@/app/(reader)/home/FeedDashboard';

// ── Bundle Go de la home (GET /v1/home/feed) ─────────────────────────────────
interface HomeFeedGroup {
  articles: HydrateArticle[];
  thoughts: FeedSlice[];
}

interface OnboardingCreatorDTO {
  id: string;
  name: string | null;
  slug?: string | null;
  subdomain?: string | null;
  logoUrl: string | null;
  heroText: string | null;
  isCertified: boolean;
}

interface OnboardingDataDTO {
  categories: {
    id: string;
    name: string;
    slug: string;
    icon: string;
    subtopics: { id: string; name: string; slug: string; tags?: string[] }[];
  }[];
  suggestedCreators: OnboardingCreatorDTO[];
}

interface SuggestedCreatorDTO {
  id: string;
  name: string;
  username: string;
  subdomain?: string | null;
  customDomain?: string | null;
  logoUrl: string | null;
  heroText?: string | null;
  isCertified: boolean;
  affinityScore: number;
  recentArticleTitle?: string | null;
  subscribersCount: number;
}

interface SemanticTrendingTopicDTO {
  id: string;
  topicName: string;
  description: string;
  count: number;
  growthRate: string;
}

// Auteur suivi dont les contenus sont masqués du flux Suivis (fiche 06 §9 :
// jamais de suppression silencieuse). Miroir de HiddenAuthor (Go).
export interface HiddenAuthor {
  authorId: string;
  reason: 'restricted' | 'suspended';
  until: string | null;
}

interface HomeFeedResult {
  followedCreators: HydratePublisher[];
  followedUserIds: string[];
  following: HomeFeedGroup;
  discover: HomeFeedGroup;
  recommended: HomeFeedGroup;
  bookmarks: HydrateArticle[];
  highlightsCount: number;
  activityData: number[];
  mutedWords: string[];
  featuredArticle: HydrateArticle | null;
  followingHidden: HiddenAuthor[];
  // Langues explicites qui filtrent Explorer/Recommandé. Vide = fail-open.
  discoveryLanguages?: string[];
}

type ArticleFeedItem = ReturnType<typeof mapArticleToFeedItem>;

interface HomeData {
  followingArticles: FeedItem[];
  recommendationArticles: FeedItem[];
  discoverArticles: FeedItem[];
  bookmarks: ArticleFeedItem[];
  followedCreators: ReturnType<typeof mapPublisherToAuthor>[];
  followedAuthorIds: string[];
  initialFollowsCount: number;
  initialBookmarksCount: number;
  initialHighlightsCount: number;
  mutedWords: string[];
  featuredArticle: ArticleFeedItem | null;
  widgetRecArticles: ArticleFeedItem[];
  activityData?: number[];
  followingHidden: HiddenAuthor[];
  discoveryLanguages: string[];
}

const mapHydrated = (a: HydrateArticle): ArticleFeedItem =>
  mapArticleToFeedItem({
    category: null,
    likes: [],
    _count: { likes: 0, replies: 0, reposts: 0 },
    ...a,
  });

function list<TItem>(v: TItem[] | null | undefined): TItem[] {
  return v ?? [];
}

const feedItemDate = (item: FeedItem): Date | string =>
  'createdAt' in item ? item.createdAt : item.post.createdAt;

const mergeTimeline = (articles: FeedItem[], thoughts: FeedSlice[], userId?: string): FeedItem[] =>
  [...list(articles), ...list(thoughts).map((s) => mapSliceToFeedItem(s, userId))].sort(
    (a, b) => new Date(feedItemDate(b)).getTime() - new Date(feedItemDate(a)).getTime()
  );

// Exportée pour les tests (mapper pur) : le bundle Go vers les props.
// followingHidden passe tel quel (tableau, jamais null — contrat Go).
export function homeDataFromGo(h: HomeFeedResult, userId?: string): HomeData {
  return {
    followingArticles: mergeTimeline(
      list(h.following.articles).map(mapHydrated),
      h.following.thoughts,
      userId
    ),
    recommendationArticles: mergeTimeline(
      list(h.recommended.articles).map(mapHydrated),
      h.recommended.thoughts,
      userId
    ),
    discoverArticles: mergeTimeline(
      list(h.discover.articles).map(mapHydrated),
      h.discover.thoughts,
      userId
    ),
    bookmarks: list(h.bookmarks).map(mapHydrated),
    followedCreators: list(h.followedCreators).map((p) => mapPublisherToAuthor(p)),
    followedAuthorIds: list(h.followedUserIds),
    initialFollowsCount: list(h.followedCreators).length,
    initialBookmarksCount: list(h.bookmarks).length,
    initialHighlightsCount: h.highlightsCount ?? 0,
    mutedWords: list(h.mutedWords).map((w) => w.toLowerCase()),
    featuredArticle: h.featuredArticle ? mapHydrated(h.featuredArticle) : null,
    widgetRecArticles: list(h.recommended.articles).slice(0, 5).map(mapHydrated),
    activityData: h.activityData,
    followingHidden: list(h.followingHidden),
    discoveryLanguages: list(h.discoveryLanguages).map((l) => l.toLowerCase()),
  };
}

// ⚠️ Panne Go tolérée → contenu dégradé, jamais un 500 : la home et la page
// article qui réutilisent ce chargeur restent consultables (même réflexe que
// les pages lecteur de L20b2b1).
async function fetchOnboardingData(): Promise<OnboardingDataDTO | null> {
  return goFetch<OnboardingDataDTO>('/v1/home/onboarding').catch(() => null);
}

async function fetchSuggestedCreators(): Promise<SuggestedCreatorDTO[]> {
  return goFetch<SuggestedCreatorDTO[]>('/v1/home/suggested-creators?limit=4').catch(() => []);
}

async function fetchSemanticTrends(): Promise<SemanticTrendingTopicDTO[]> {
  return goFetch<SemanticTrendingTopicDTO[]>('/v1/home/semantic-trends?limit=5').catch(() => []);
}

/**
 * Forme vide du bundle `GET /v1/home/feed` : le foyer s'affiche sans contenu
 * plutôt que de renvoyer une erreur quand le backend est indisponible.
 */
const EMPTY_HOME_FEED: HomeFeedResult = {
  followedCreators: [],
  followedUserIds: [],
  following: { articles: [], thoughts: [] },
  discover: { articles: [], thoughts: [] },
  recommended: { articles: [], thoughts: [] },
  bookmarks: [],
  highlightsCount: 0,
  activityData: [],
  mutedWords: [],
  featuredArticle: null,
  followingHidden: [],
  discoveryLanguages: [],
};

export type FeedDashboardBaseProps = ComponentProps<typeof FeedDashboard>;

export async function loadHomeFeedData() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Étape 1 : dbUser + onboarding + données partagées (Go — /v1/me + /v1/home/onboarding).
  const [dbUser, onboardingData] = await Promise.all([
    user ? getRequestDbUser(user.id) : null,
    fetchOnboardingData(),
  ]);

  const needsOnboarding = Boolean(
    dbUser && dbUser.role === 'user' && !dbUser.hasCompletedOnboarding
  );

  // Étape 2 : bundle Go de la home (backend-of-record, requis en Phase 3).
  const bundle = await goFetch<HomeFeedResult>('/v1/home/feed').catch(() => null);
  const home = homeDataFromGo(bundle ?? EMPTY_HOME_FEED, user?.id);

  // Moteur vectoriel Two-Tower pour l'onglet « Pour vous » (Go).
  const vectorFeedPagePromise = buildVectorFeedPage({
    userId: user?.id ?? null,
    limit: 20,
    offset: 0,
  });

  const [vectorFeedPage, suggestedCreators, trends, promos] = await Promise.all([
    vectorFeedPagePromise,
    fetchSuggestedCreators(),
    fetchSemanticTrends(),
    getCachedPromos(),
  ]);

  // Flux « Pour vous » : moteur vectoriel (première page ici, scroll via /api/feed/personalized).
  let recommendationArticles: FeedItem[] = vectorFeedPage?.items ?? [];
  const feedHasMore = vectorFeedPage?.hasMore ?? false;
  if (recommendationArticles.length === 0) {
    recommendationArticles = home.recommendationArticles;
  }

  return {
    dbUser,
    followingArticles: home.followingArticles,
    recommendationArticles,
    feedHasMore,
    discoverArticles: home.discoverArticles,
    bookmarks: home.bookmarks,
    followedCreators: home.followedCreators,
    suggestedCreators,
    semanticTrends: trends,
    initialFollowsCount: home.initialFollowsCount,
    followedAuthorIds: home.followedAuthorIds,
    initialBookmarksCount: home.initialBookmarksCount,
    initialHighlightsCount: home.initialHighlightsCount,
    mutedWords: home.mutedWords,
    featuredArticle: home.featuredArticle,
    recommendedArticles: home.widgetRecArticles,
    trends: trends.map((t) => ({ id: t.id, hashtag: t.topicName, count: t.count })),
    promos: promos.map((p) => ({
      id: p.id,
      title: p.title,
      description: p.description,
      ctaText: p.ctaText,
      ctaUrl: p.ctaUrl,
      imageUrl: p.imageUrl,
      isActive: p.isActive,
    })),
    needsOnboarding,
    onboardingCategories: onboardingData?.categories ?? [],
    onboardingSuggestedCreators: onboardingData?.suggestedCreators ?? [],
    activityData: home.activityData,
    followingHidden: home.followingHidden,
    discoveryLanguages: home.discoveryLanguages,
  };
}

// =====================================================================
// 🧭 ExploreScreen — Découverte & Recherche X × Instagram (v2)
// =====================================================================
// - Header flottant Liquid Glass sous `useSafeAreaInsets().top` :
//   `NativeSearchPill` + bouton `SlidersHorizontal` avec pastille filtre.
// - État Focus immédiat (avant la 1re lettre) : vue `Récents` persistée
//   (`AsyncStorage`, max 10, dédup, × individuel, Tout effacer) + hashtags.
// - 1 seule ligne de chips fines (`NativeFilterChip`) sans requête ;
//   `NativeStickyTabs` + 1 chip `Filtres (N)` ouvrant `NativeSheet` avec requête.
// - Composition éditoriale X × Instagram : Hero 16:10 Newsreader, Tendances
//   compactes (3–5 max), Articles `compact` (72×72 R=10), Créateurs avec
//   bouton `Suivre` inline optimiste (`playHaptic('Medium')`).
// - `FlashList` infini (`onEndReached`), `RefreshControl`, `EdgeFadeView`,
//   `useScrollCoordination`, 100 % Lucide, 0 hex brut, 0 `'fr-FR'`.
// =====================================================================

import { formatCompactCount, timeAgoCompact } from '@qoe/formatters';
import { getI18n } from '@qoe/i18n/core';
import { FlashList, type FlashListProps } from '@shopify/flash-list';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import {
  ChevronRight,
  Clock,
  Hash,
  Heart,
  MessageCircle,
  Repeat2,
  RotateCcw,
  Search,
  SearchX,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react-native';
import {
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
} from 'react';
import {
  Keyboard,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { EdgeFadeView } from 'react-native-edge-fade';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useDrawerHorizontalScrollProps } from '@/components/drawer/drawer-context';
import { useScrollCoordination } from '@/components/scroll/scroll-context';
import {
  NATIVE_RADII,
  NativeAvatar,
  NativeEditorialCard,
  NativeEmptyState,
  NativeErrorState,
  NativeFilterChip,
  NativeGlassSurface,
  NativeLoadingState,
  NativeScreen,
  NativeSearchPill,
  NativeStickyTabs,
  NativeText,
  NativeTimestamp,
  NativeUserHandle,
  useNativeTheme,
  useToast,
} from '@/components/ui';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

import { ExploreFiltersSheet } from './explore-filters-sheet';
import {
  buildDiscoverRows,
  computeEngagementCount,
  countActiveFilters,
  DEFAULT_EXPLORE_FILTERS,
  DISCOVER_FILTERS,
  extractTrendingTags,
  formatReadingTimeLabel,
  normalizeArticleHit,
  type DiscoverCreatorHit,
  type DiscoverFilter,
  type DiscoverRow,
  type ExploreFilters,
  type NormalizedArticleHit,
  type SearchTab,
  type SearchThoughtHit,
  type SearchUserHit,
} from './explore-helpers';
import { ExploreResultsSkeleton, ExploreSkeleton } from './explore-skeleton';
import {
  addRecentAccount,
  addRecentSearch,
  deleteRecentSearch,
  loadRecentAccounts,
  loadRecentSearches,
  normalizeSearchQuery,
  recordRecentAccount,
  recordRecentSearch,
  removeRecentSearch,
  wipeRecentAccounts,
  wipeRecentSearches,
  type RecentAccount,
} from './recent-searches';

const FADE_CURVE = {
  type: 'stops' as const,
  values: [1, 0.7, 0.38, 0.14, 0.04, 0] as [number, number, ...number[]],
};

const AnimatedDiscoverList = Animated.createAnimatedComponent(
  FlashList as unknown as ComponentType<FlashListProps<DiscoverRow>>
);
const AnimatedArticleList = Animated.createAnimatedComponent(
  FlashList as unknown as ComponentType<FlashListProps<NormalizedArticleHit>>
);
const AnimatedThoughtList = Animated.createAnimatedComponent(
  FlashList as unknown as ComponentType<FlashListProps<SearchThoughtHit>>
);
const AnimatedUserList = Animated.createAnimatedComponent(
  FlashList as unknown as ComponentType<FlashListProps<SearchUserHit>>
);

type FollowSnapshot = {
  following: boolean;
  followersCount?: number;
};

export function ExploreScreen() {
  const { palette, scheme } = useNativeTheme();
  const insets = useSafeAreaInsets();
  const { show: showToast } = useToast();
  const { onScrollHandler } = useScrollCoordination();
  const horizontalScrollProps = useDrawerHorizontalScrollProps();
  const locale = getI18n().locale || 'fr';

  const params = useLocalSearchParams<{ q?: string }>();
  const initialQuery = typeof params.q === 'string' ? params.q : '';

  const [input, setInput] = useState(initialQuery);
  const [debounced, setDebounced] = useState(initialQuery.trim());
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [discoverFilter, setDiscoverFilter] = useState<DiscoverFilter>('for_you');
  const [tab, setTab] = useState<SearchTab>('articles');
  const [filters, setFilters] = useState<ExploreFilters>(DEFAULT_EXPLORE_FILTERS);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [recentAccounts, setRecentAccounts] = useState<RecentAccount[]>([]);
  const [followOverrides, setFollowOverrides] = useState<Record<string, FollowSnapshot>>({});
  const pendingFollowIds = useRef(new Set<string>());
  const blurTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const trimmedInput = input.trim();
  const showSearchResults = trimmedInput.length > 0;
  const hasDebouncedQuery = debounced.length > 0;
  const showRecentsView = isSearchFocused && !showSearchResults;
  const queryTag = trimmedInput.startsWith('#') ? trimmedInput.slice(1).trim() : '';
  const debouncedQueryTag = debounced.startsWith('#') ? debounced.slice(1).trim() : '';

  // Charge l'historique persistant dès le montage.
  useEffect(() => {
    let active = true;
    void loadRecentSearches().then((items) => {
      if (active) setRecentSearches(items);
    });
    void loadRecentAccounts().then((items) => {
      if (active) setRecentAccounts(items);
    });
    return () => {
      active = false;
      if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
    };
  }, []);

  // Lien de tag depuis une pensée : /explore?q=... préremplit la recherche.
  useEffect(() => {
    if (typeof params.q === 'string') {
      setInput(params.q);
      setDebounced(params.q.trim());
    }
  }, [params.q]);

  // Debounce réseau 300 ms (les onglets réagissent immédiatement sur `trimmedInput`).
  useEffect(() => {
    const id = setTimeout(() => setDebounced(input.trim()), 300);
    return () => clearTimeout(id);
  }, [input]);

  // Désactive automatiquement `tagOnly` si la requête ne commence plus par `#`.
  useEffect(() => {
    if (!queryTag && filters.tagOnly) {
      setFilters((prev) => ({ ...prev, tagOnly: false }));
    }
  }, [queryTag, filters.tagOnly]);

  const cancelBlurTimer = useCallback(() => {
    if (blurTimerRef.current) {
      clearTimeout(blurTimerRef.current);
      blurTimerRef.current = null;
    }
  }, []);

  const commitRecentSearch = useCallback((raw: string) => {
    const normalized = normalizeSearchQuery(raw);
    if (!normalized) return;
    setRecentSearches((prev) => addRecentSearch(prev, normalized));
    void recordRecentSearch(normalized).then(setRecentSearches);
  }, []);

  const applyQuickQuery = useCallback(
    (raw: string) => {
      cancelBlurTimer();
      const normalized = normalizeSearchQuery(raw);
      if (!normalized) return;
      playHaptic('Selection');
      setInput(normalized);
      setDebounced(normalized);
      setIsSearchFocused(false);
      commitRecentSearch(normalized);
      Keyboard.dismiss();
    },
    [cancelBlurTimer, commitRecentSearch]
  );

  const handleRemoveRecent = useCallback(
    (query: string) => {
      cancelBlurTimer();
      playHaptic('Light');
      setRecentSearches((prev) => removeRecentSearch(prev, query));
      void deleteRecentSearch(query).then(setRecentSearches);
    },
    [cancelBlurTimer]
  );

  const handleClearAllRecents = useCallback(() => {
    cancelBlurTimer();
    playHaptic('Medium');
    setRecentSearches([]);
    setRecentAccounts([]);
    void wipeRecentSearches();
    void wipeRecentAccounts();
  }, [cancelBlurTimer]);

  const handleSearchFocus = useCallback(() => {
    cancelBlurTimer();
    setIsSearchFocused(true);
  }, [cancelBlurTimer]);

  const handleSearchBlur = useCallback(() => {
    cancelBlurTimer();
    // Délai court sur Web/tactile pour laisser les clics `Récents` s'exécuter avant fermeture.
    blurTimerRef.current = setTimeout(
      () => {
        setIsSearchFocused(false);
      },
      Platform.OS === 'web' ? 180 : 120
    );
  }, [cancelBlurTimer]);

  const handleSearchCancel = useCallback(() => {
    cancelBlurTimer();
    setInput('');
    setDebounced('');
    setIsSearchFocused(false);
    Keyboard.dismiss();
  }, [cancelBlurTimer]);

  const handleSubmitSearch = useCallback(() => {
    const q = normalizeSearchQuery(input);
    if (!q) return;
    setDebounced(q);
    commitRecentSearch(q);
    setIsSearchFocused(false);
  }, [input, commitRecentSearch]);

  const handleResetFilters = useCallback(() => {
    setFilters(DEFAULT_EXPLORE_FILTERS);
  }, []);

  // ── Requêtes découverte ───────────────────────────────────────
  const discoverQuery = useQuery({
    queryKey: ['discover'],
    queryFn: async () => {
      const res = await apiClient.getDiscover();
      if (!res.ok) throw new Error(res.error);
      return res.data.shelves;
    },
    enabled: !showSearchResults,
  });

  const trendingQuery = useQuery({
    queryKey: ['feed', 'trending', 20],
    queryFn: async () => {
      const res = await apiClient.getTrendingFeed({ limit: 20 });
      if (!res.ok) throw new Error(res.error);
      return res.data.items ?? [];
    },
    enabled: !showSearchResults,
    staleTime: 60_000,
  });

  const trendingPosts = useMemo(
    () => (trendingQuery.data ?? []).map((slice) => slice.targetPost).filter(Boolean),
    [trendingQuery.data]
  );

  const trendingTags = useMemo(() => extractTrendingTags(trendingPosts, 8), [trendingPosts]);

  // ── Catégories d'articles (partagées avec la feuille Filtres) ─
  const searchCategoriesQuery = useQuery({
    queryKey: ['search', 'article-categories'],
    queryFn: async () => {
      const res = await apiClient.getArticleSearchCategories();
      if (!res.ok) throw new Error(res.error);
      return res.data.categories ?? [];
    },
    enabled: showSearchResults || filtersOpen,
    staleTime: 300_000,
  });
  const searchCategories = searchCategoriesQuery.data ?? [];

  // ── Requêtes recherche (paginées infinies) ────────────────────
  const articlesQuery = useInfiniteQuery({
    queryKey: [
      'search',
      'articles',
      debounced,
      filters.articleCategoryId,
      filters.articleLanguage,
      filters.articleSort,
    ],
    queryFn: async ({ pageParam }: { pageParam: string | undefined }) => {
      const res = await apiClient.searchArticles(debounced, {
        limit: 20,
        ...(pageParam ? { cursor: pageParam } : {}),
        ...(filters.articleCategoryId ? { categoryId: filters.articleCategoryId } : {}),
        ...(filters.articleLanguage ? { language: filters.articleLanguage } : {}),
        ...(filters.articleSort !== 'relevance' ? { sort: filters.articleSort } : {}),
      });
      if (!res.ok) throw new Error(res.error);
      const fallbackTitle = t('explore.article_fallback', 'Article');
      const rawHits = (res.data.hits ?? []) as Record<string, unknown>[];
      return {
        hits: rawHits.map((raw, idx) => normalizeArticleHit(raw, idx, fallbackTitle)),
        nextCursor: res.data.nextCursor ?? null,
        estimatedTotalHits: res.data.estimatedTotalHits ?? 0,
      };
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled: hasDebouncedQuery && tab === 'articles',
  });

  const articleHits = useMemo(
    () => articlesQuery.data?.pages.flatMap((page) => page.hits) ?? [],
    [articlesQuery.data]
  );
  const articleTotal = articlesQuery.data?.pages[0]?.estimatedTotalHits ?? 0;

  const thoughtsQuery = useInfiniteQuery({
    queryKey: [
      'search',
      'thoughts',
      debounced,
      filters.thoughtSince,
      filters.tagOnly,
      debouncedQueryTag,
    ],
    queryFn: async ({ pageParam }: { pageParam: string | undefined }) => {
      const res = await apiClient.searchThoughts(debounced, {
        limit: 30,
        ...(pageParam ? { cursor: pageParam } : {}),
        ...(filters.thoughtSince > 0 ? { sinceDays: filters.thoughtSince } : {}),
        ...(filters.tagOnly && debouncedQueryTag ? { tag: debouncedQueryTag } : {}),
      });
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled: hasDebouncedQuery && tab === 'thoughts',
  });

  const thoughtHits = useMemo(
    () => thoughtsQuery.data?.pages.flatMap((page) => page.thoughts ?? []) ?? [],
    [thoughtsQuery.data]
  );

  const usersQuery = useInfiniteQuery({
    queryKey: ['search', 'users', debounced, filters.usersVerified],
    queryFn: async ({ pageParam }: { pageParam: number }) => {
      const res = await apiClient.searchUsers(debounced, {
        limit: 30,
        offset: pageParam,
        ...(filters.usersVerified ? { verified: true } : {}),
      });
      if (!res.ok) throw new Error(res.error);
      return res.data ?? [];
    },
    initialPageParam: 0 as number,
    getNextPageParam: (lastPage, allPages) =>
      lastPage.length === 30 ? allPages.length * 30 : undefined,
    enabled: hasDebouncedQuery && tab === 'users',
  });

  const userHits = useMemo(
    () => usersQuery.data?.pages.flatMap((page) => page) ?? [],
    [usersQuery.data]
  );

  // ── Follow optimiste inline ───────────────────────────────────
  const handleToggleFollow = useCallback(
    async (publisherId: string, initialFollowing = false, initialCount?: number) => {
      if (!publisherId || pendingFollowIds.current.has(publisherId)) return;
      pendingFollowIds.current.add(publisherId);

      const previous = followOverrides[publisherId] ?? {
        following: initialFollowing,
        followersCount: initialCount,
      };
      const optimisticNext: FollowSnapshot = {
        following: !previous.following,
        followersCount:
          typeof previous.followersCount === 'number'
            ? Math.max(0, previous.followersCount + (previous.following ? -1 : 1))
            : undefined,
      };

      playHaptic('Medium');
      setFollowOverrides((prev) => ({ ...prev, [publisherId]: optimisticNext }));

      try {
        const res = await apiClient.toggleFollowUser(publisherId);
        if (!res.ok) throw new Error(res.error);
        setFollowOverrides((prev) => ({
          ...prev,
          [publisherId]: {
            following: res.data.following,
            followersCount: res.data.followersCount,
          },
        }));
      } catch {
        setFollowOverrides((prev) => ({ ...prev, [publisherId]: previous }));
        playHaptic('Error');
        showToast(t('explore.follow_error', 'Impossible de mettre à jour l’abonnement'), 'error');
      } finally {
        pendingFollowIds.current.delete(publisherId);
      }
    },
    [followOverrides, showToast]
  );

  // ── Navigation ────────────────────────────────────────────────
  const openArticle = useCallback(
    (slug?: string, publisherId?: string, fromSearch?: boolean) => {
      if (!slug || !publisherId) return;
      if (fromSearch && trimmedInput) commitRecentSearch(trimmedInput);
      router.push({
        pathname: '/article/[slug]',
        params: { slug, publisherId },
      });
    },
    [commitRecentSearch, trimmedInput]
  );

  const openThought = useCallback(
    (id: string, fromSearch?: boolean) => {
      if (fromSearch && trimmedInput) commitRecentSearch(trimmedInput);
      router.push({ pathname: '/thought/[id]', params: { id } });
    },
    [commitRecentSearch, trimmedInput]
  );

  const openProfile = useCallback(
    (username?: string | null, fromSearch?: boolean, meta?: Omit<RecentAccount, 'username'>) => {
      if (!username) return;
      if (fromSearch && trimmedInput) commitRecentSearch(trimmedInput);
      const entry: RecentAccount = {
        username,
        name: meta?.name?.trim() || username,
        logoUrl: meta?.logoUrl ?? null,
        type: meta?.type ?? null,
      };
      setRecentAccounts((prev) => addRecentAccount(prev, entry));
      void recordRecentAccount(entry).then(setRecentAccounts);
      router.push({ pathname: '/user/[username]', params: { username } });
    },
    [commitRecentSearch, trimmedInput]
  );

  // ── Composition éditoriale découverte ─────────────────────────
  const discoverRows = useMemo(
    () =>
      buildDiscoverRows({
        filter: discoverFilter,
        shelves: discoverQuery.data ?? [],
        trendingPosts,
        trendingTags,
        labels: {
          trending: t('explore.trending_title', 'Tendances'),
          seeMore: t('explore.see_more', 'Voir plus'),
          articles: t('explore.discover_articles_title', 'Articles à découvrir'),
          creators: t('explore.discover_creators_title', 'Créateurs recommandés'),
        },
      }),
    [discoverFilter, discoverQuery.data, trendingPosts, trendingTags]
  );

  const activeTabFilterCount = countActiveFilters(filters, {
    tab,
    hasQueryTag: Boolean(queryTag),
  });
  const totalFilterCount = countActiveFilters(filters, {
    hasQueryTag: Boolean(queryTag),
  });
  const headerBadgeCount = showSearchResults ? activeTabFilterCount : totalFilterCount;

  const isWaitingDebounce = showSearchResults && debounced !== trimmedInput;
  const activeIsPending =
    isWaitingDebounce ||
    (tab === 'articles'
      ? articlesQuery.isPending
      : tab === 'thoughts'
        ? thoughtsQuery.isPending
        : usersQuery.isPending);
  const activeIsError =
    !isWaitingDebounce &&
    (tab === 'articles'
      ? articlesQuery.isError
      : tab === 'thoughts'
        ? thoughtsQuery.isError
        : usersQuery.isError);
  const activeIsFetching =
    isWaitingDebounce ||
    (tab === 'articles'
      ? articlesQuery.isFetching
      : tab === 'thoughts'
        ? thoughtsQuery.isFetching
        : usersQuery.isFetching);
  const activeIsRefetching =
    tab === 'articles'
      ? articlesQuery.isRefetching
      : tab === 'thoughts'
        ? thoughtsQuery.isRefetching
        : usersQuery.isRefetching;

  const refetchActive = useCallback(() => {
    if (tab === 'articles') void articlesQuery.refetch();
    else if (tab === 'thoughts') void thoughtsQuery.refetch();
    else void usersQuery.refetch();
  }, [tab, articlesQuery, thoughtsQuery, usersQuery]);

  const refetchDiscover = useCallback(() => {
    void discoverQuery.refetch();
    void trendingQuery.refetch();
  }, [discoverQuery, trendingQuery]);

  const searchTabItems = useMemo(
    () => [
      { key: 'articles' as const, label: t('explore.tab_articles', 'Articles') },
      { key: 'thoughts' as const, label: t('explore.tab_thoughts', 'Pensées') },
      { key: 'users' as const, label: t('explore.tab_users', 'Comptes') },
    ],
    []
  );

  // ── Rendu bouton Suivre inline optimiste ──────────────────────
  const renderFollowButton = useCallback(
    (publisherId: string, labelSeed?: string) => {
      const snap = followOverrides[publisherId];
      const following = snap?.following ?? false;
      const label = following ? t('explore.following', 'Suivi') : t('explore.follow', 'Suivre');
      return (
        <Pressable
          onPress={() => void handleToggleFollow(publisherId)}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel={labelSeed ? `${label} ${labelSeed}` : label}
          accessibilityState={{ selected: following }}
          style={({ pressed }) => [
            styles.followPill,
            following
              ? {
                  backgroundColor: palette.surfaceElevated,
                  borderColor: palette.borderStrong,
                  borderWidth: StyleSheet.hairlineWidth,
                }
              : {
                  backgroundColor: palette.text,
                  borderColor: palette.text,
                  borderWidth: StyleSheet.hairlineWidth,
                },
            pressed ? { opacity: 0.78 } : null,
          ]}
        >
          <NativeText
            variant="caption"
            color={following ? palette.text : palette.background}
            style={styles.followLabel}
            numberOfLines={1}
          >
            {label}
          </NativeText>
        </Pressable>
      );
    },
    [followOverrides, handleToggleFollow, palette]
  );

  // ── Rendu ligne créateur ──────────────────────────────────────
  const renderCreatorRow = useCallback(
    (
      creator: Pick<
        DiscoverCreatorHit,
        'id' | 'name' | 'username' | 'logoUrl' | 'isCertified' | 'heroText' | 'subscribersCount'
      > & { subdomain?: string | null; slug?: string | null; type?: string | null },
      fromSearch: boolean
    ) => {
      const followersOverride = followOverrides[creator.id]?.followersCount;
      const count = followersOverride ?? creator.subscribersCount ?? 0;
      const handleTarget = creator.username || creator.slug || creator.subdomain;

      return (
        <Pressable
          onPress={() =>
            openProfile(handleTarget, fromSearch, {
              name: creator.name,
              logoUrl: creator.logoUrl,
              type: creator.type,
            })
          }
          android_ripple={{ color: palette.scrim, borderless: false }}
          accessibilityRole="button"
          accessibilityLabel={creator.name || handleTarget || creator.id}
          style={({ pressed }) => [
            styles.creatorRow,
            {
              backgroundColor: pressed ? palette.surfaceElevated : palette.background,
              borderBottomColor: palette.border,
            },
          ]}
        >
          <NativeAvatar
            user={{
              name: creator.name,
              username: creator.username,
              logoUrl: creator.logoUrl,
              type: creator.type ?? 'PERSONAL',
            }}
            size="md"
            recyclingKey={creator.id}
          />

          <View style={styles.creatorBody}>
            <NativeUserHandle
              user={{
                name: creator.name,
                username: creator.username,
                subdomain: creator.subdomain,
                isCertified: creator.isCertified,
                type: creator.type ?? 'PERSONAL',
              }}
              size="sm"
              handle="below"
              numberOfLines={1}
            />
            {count > 0 ? (
              <NativeText variant="caption" tone="secondary" tabularNums numberOfLines={1}>
                {`${formatCompactCount(count, { locale })} ${t('profile.subscribers', 'abonnés')}`}
              </NativeText>
            ) : creator.heroText ? (
              <NativeText variant="caption" tone="secondary" numberOfLines={1}>
                {creator.heroText}
              </NativeText>
            ) : null}
          </View>

          {renderFollowButton(creator.id, creator.name || creator.username || undefined)}
        </Pressable>
      );
    },
    [followOverrides, locale, openProfile, palette, renderFollowButton]
  );

  // ── Rendu d'une ligne de découverte (FlashList) ───────────────
  const renderDiscoverItem = useCallback(
    ({ item }: { item: DiscoverRow }) => {
      if (item.kind === 'hero') {
        const { article } = item.hero;
        return (
          <View style={styles.heroWrap}>
            <NativeEditorialCard
              variant="hero"
              title={article.title}
              coverUrl={article.coverImage}
              author={article.author}
              publication={article.publisher}
              category={article.category?.name}
              readingTimeLabel={formatReadingTimeLabel(article.readingTime)}
              publishedAtLabel={
                article.publishedAt ? timeAgoCompact(article.publishedAt, { locale }) : null
              }
              recyclingKey={`hero-${article.id}`}
              onPress={() => openArticle(article.slug, article.publisher?.id, false)}
            />
          </View>
        );
      }

      if (item.kind === 'section_header') {
        return (
          <View style={[styles.sectionHeader, { backgroundColor: palette.background }]}>
            <NativeText variant="heading" numberOfLines={1} style={styles.sectionTitle}>
              {item.title}
            </NativeText>
            {item.actionLabel && item.actionTarget ? (
              <Pressable
                onPress={() => {
                  playHaptic('Selection');
                  const target = item.actionTarget as DiscoverFilter;
                  startTransition(() => setDiscoverFilter(target));
                }}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={item.actionLabel}
                style={({ pressed }) => [styles.seeMoreBtn, pressed ? { opacity: 0.65 } : null]}
              >
                <NativeText variant="footnoteStrong" tone="brand">
                  {item.actionLabel}
                </NativeText>
                <ChevronRight size={14} color={palette.primary} strokeWidth={2.2} />
              </Pressable>
            ) : null}
          </View>
        );
      }

      if (item.kind === 'trending_tags') {
        return (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.tagRail}
            style={{ backgroundColor: palette.background }}
            {...horizontalScrollProps}
          >
            {item.tags.map((tag) => (
              <NativeFilterChip
                key={tag}
                label={tag}
                icon={<Hash size={13} color={palette.textSecondary} strokeWidth={2} />}
                onPress={() => applyQuickQuery(`#${tag}`)}
                accessibilityLabel={t('explore.trending_tag', 'Rechercher le hashtag {tag}', {
                  tag,
                })}
              />
            ))}
          </ScrollView>
        );
      }

      if (item.kind === 'trending_post') {
        const post = item.post;
        const engagement = computeEngagementCount(post);
        const authorName = post.author?.name || post.author?.username || 'Qoe';
        return (
          <Pressable
            onPress={() => openThought(post.id, false)}
            android_ripple={{ color: palette.scrim, borderless: false }}
            accessibilityRole="button"
            accessibilityLabel={`${authorName}: ${post.content}`}
            style={({ pressed }) => [
              styles.trendRow,
              {
                backgroundColor: pressed ? palette.surfaceElevated : palette.background,
                borderBottomColor: palette.border,
              },
            ]}
          >
            <View style={styles.trendRank}>
              <NativeText variant="footnoteStrong" tone="tertiary" tabularNums>
                {item.rank}
              </NativeText>
            </View>
            <View style={styles.trendBody}>
              <View style={styles.trendMeta}>
                <NativeText variant="caption" tone="secondary" numberOfLines={1}>
                  {post.author?.username ? `@${post.author.username}` : authorName}
                </NativeText>
                {post.createdAt ? (
                  <NativeTimestamp
                    timestamp={post.createdAt}
                    dot
                    locale={locale}
                    interactive={false}
                  />
                ) : null}
              </View>
              <NativeText variant="callout" numberOfLines={2}>
                {post.content}
              </NativeText>
              <View style={styles.engagementRow}>
                {(post.likeCount ?? 0) > 0 ? (
                  <View style={styles.statItem}>
                    <Heart size={13} color={palette.textTertiary} strokeWidth={1.85} />
                    <NativeText variant="caption" tone="secondary" tabularNums>
                      {formatCompactCount(post.likeCount ?? 0, { locale })}
                    </NativeText>
                  </View>
                ) : null}
                {(post.repostCount ?? 0) > 0 ? (
                  <View style={styles.statItem}>
                    <Repeat2 size={13} color={palette.textTertiary} strokeWidth={1.85} />
                    <NativeText variant="caption" tone="secondary" tabularNums>
                      {formatCompactCount(post.repostCount ?? 0, { locale })}
                    </NativeText>
                  </View>
                ) : null}
                {(post.replyCount ?? 0) > 0 ? (
                  <View style={styles.statItem}>
                    <MessageCircle size={13} color={palette.textTertiary} strokeWidth={1.85} />
                    <NativeText variant="caption" tone="secondary" tabularNums>
                      {formatCompactCount(post.replyCount ?? 0, { locale })}
                    </NativeText>
                  </View>
                ) : null}
                {engagement === 0 ? (
                  <NativeText variant="caption" tone="tertiary">
                    {t('explore.open_thought', 'Lire la pensée')}
                  </NativeText>
                ) : null}
              </View>
            </View>
            <ChevronRight size={15} color={palette.textTertiary} strokeWidth={1.85} />
          </Pressable>
        );
      }

      if (item.kind === 'article') {
        const article = item.article;
        return (
          <NativeEditorialCard
            variant="compact"
            title={article.title}
            coverUrl={article.coverImage}
            author={article.author}
            publication={article.publisher}
            category={article.category?.name}
            readingTimeLabel={formatReadingTimeLabel(article.readingTime)}
            publishedAtLabel={
              article.publishedAt ? timeAgoCompact(article.publishedAt, { locale }) : null
            }
            recyclingKey={`art-${article.id}`}
            onPress={() => openArticle(article.slug, article.publisher?.id, false)}
            onPressAuthor={
              article.author?.username
                ? () => openProfile(article.author.username, false)
                : undefined
            }
          />
        );
      }

      return renderCreatorRow(item.creator, false);
    },
    [
      applyQuickQuery,
      horizontalScrollProps,
      locale,
      openArticle,
      openProfile,
      openThought,
      palette,
      renderCreatorRow,
    ]
  );

  // ── Rendu résultat article (FlashList) ────────────────────────
  const renderArticleHit = useCallback(
    ({ item }: { item: NormalizedArticleHit }) => (
      <NativeEditorialCard
        variant="compact"
        title={item.title}
        coverUrl={item.coverImage}
        author={
          item.authorName || item.authorUsername
            ? {
                name: item.authorName ?? item.authorUsername,
                username: item.authorUsername,
                logoUrl: item.authorLogo,
              }
            : null
        }
        publication={
          item.publisherName
            ? {
                name: item.publisherName,
                slug: item.subdomain,
                logoUrl: item.publisherLogo,
              }
            : null
        }
        category={item.categoryName}
        readingTimeLabel={formatReadingTimeLabel(item.readingTime)}
        publishedAtLabel={item.publishedAt ? timeAgoCompact(item.publishedAt, { locale }) : null}
        isPremium={Boolean(item.isPremium)}
        recyclingKey={`search-art-${item.id}`}
        onPress={() => openArticle(item.slug, item.publisherId, true)}
      />
    ),
    [locale, openArticle]
  );

  // ── Rendu résultat pensée (FlashList) ─────────────────────────
  const renderThoughtHit = useCallback(
    ({ item }: { item: SearchThoughtHit }) => (
      <Pressable
        onPress={() => openThought(item.id, true)}
        android_ripple={{ color: palette.scrim, borderless: false }}
        accessibilityRole="button"
        accessibilityLabel={item.content}
        style={({ pressed }) => [
          styles.thoughtHitRow,
          {
            backgroundColor: pressed ? palette.surfaceElevated : palette.background,
            borderBottomColor: palette.border,
          },
        ]}
      >
        <NativeAvatar
          user={{
            name: item.authorName,
            username: item.authorUsername,
            logoUrl: item.authorLogo,
            type: 'PERSONAL',
          }}
          size="sm"
          recyclingKey={`search-thought-${item.id}`}
        />
        <View style={styles.thoughtHitBody}>
          <NativeUserHandle
            user={{
              name: item.authorName,
              username: item.authorUsername,
              isCertified: item.isCertified,
              type: 'PERSONAL',
            }}
            size="sm"
            handle="inline"
            timestamp={item.createdAt ? timeAgoCompact(item.createdAt, { locale }) : undefined}
          />
          <NativeText variant="callout" numberOfLines={3}>
            {item.content}
          </NativeText>
          {item.imageUrl ? (
            <Image
              source={{ uri: item.imageUrl }}
              recyclingKey={`search-thought-img-${item.id}`}
              style={[
                styles.thoughtThumb,
                { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
              ]}
              contentFit="cover"
              transition={160}
            />
          ) : null}
          <View style={styles.engagementRow}>
            {item.likeCount > 0 ? (
              <View style={styles.statItem}>
                <Heart size={13} color={palette.textTertiary} strokeWidth={1.85} />
                <NativeText variant="caption" tone="secondary" tabularNums>
                  {formatCompactCount(item.likeCount, { locale })}
                </NativeText>
              </View>
            ) : null}
            {item.repostCount > 0 ? (
              <View style={styles.statItem}>
                <Repeat2 size={13} color={palette.textTertiary} strokeWidth={1.85} />
                <NativeText variant="caption" tone="secondary" tabularNums>
                  {formatCompactCount(item.repostCount, { locale })}
                </NativeText>
              </View>
            ) : null}
            {item.replyCount > 0 ? (
              <View style={styles.statItem}>
                <MessageCircle size={13} color={palette.textTertiary} strokeWidth={1.85} />
                <NativeText variant="caption" tone="secondary" tabularNums>
                  {formatCompactCount(item.replyCount, { locale })}
                </NativeText>
              </View>
            ) : null}
          </View>
        </View>
      </Pressable>
    ),
    [locale, openThought, palette]
  );

  // ── Rendu résultat compte (FlashList) ─────────────────────────
  const renderUserHit = useCallback(
    ({ item }: { item: SearchUserHit }) =>
      renderCreatorRow(
        {
          id: item.id,
          name: item.name || item.username || item.id,
          username: item.username || item.slug || item.subdomain || '',
          subdomain: item.subdomain,
          slug: item.slug,
          logoUrl: item.logoUrl,
          isCertified: item.isCertified,
          heroText: item.heroText,
          subscribersCount: 0,
          type: (item as { type?: string | null }).type ?? 'PERSONAL',
        },
        true
      ),
    [renderCreatorRow]
  );

  // ── Pied infini ───────────────────────────────────────────────
  const renderFooter = (hasNext: boolean, isFetchingNext: boolean) => {
    if (!hasNext && !isFetchingNext) return null;
    return <NativeLoadingState inline style={styles.footerLoader} />;
  };

  const discoverLoading = discoverQuery.isPending && trendingQuery.isPending;
  const discoverEmpty = !discoverLoading && !discoverQuery.isError && discoverRows.length === 0;

  return (
    <NativeScreen edges={[]}>
      {/* ─── Header flottant sous safe-area (Liquid Glass sur contrôles seuls) ─── */}
      <View
        style={[
          styles.headerContainer,
          {
            paddingTop: Math.max(insets.top, 8) + 6,
            backgroundColor: palette.background,
            borderBottomColor: showSearchResults ? 'transparent' : palette.border,
          },
        ]}
      >
        {!showRecentsView && !showSearchResults ? (
          <View style={styles.titleRow}>
            <NativeText variant="title" numberOfLines={1}>
              {t('explore.title', 'Explorer')}
            </NativeText>
          </View>
        ) : null}

        <View style={styles.searchRow}>
          <NativeSearchPill
            variant="glass"
            value={input}
            onChangeText={setInput}
            onFocus={handleSearchFocus}
            onBlur={handleSearchBlur}
            onCancel={handleSearchCancel}
            onSubmitEditing={handleSubmitSearch}
            showCancelOnFocus
            placeholder={t('explore.placeholder', 'Rechercher sur Qoe')}
            accessibilityLabel={t('explore.search_label', 'Rechercher sur Qoe')}
            clearAccessibilityLabel={t('common.clear', 'Effacer')}
            cancelLabel={t('common.cancel', 'Annuler')}
            loading={showSearchResults && activeIsFetching}
            style={styles.searchPillFlex}
          />

          <Pressable
            onPress={() => {
              cancelBlurTimer();
              playHaptic('Light');
              setFiltersOpen(true);
            }}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={t('explore.filters_open', 'Ouvrir les filtres')}
            style={({ pressed }) => [styles.filterIconWrap, pressed ? { opacity: 0.78 } : null]}
          >
            <NativeGlassSurface
              tier="chrome"
              borderRadius={NATIVE_RADII.pill}
              colorScheme={scheme}
              style={styles.filterIconSurface}
            >
              <SlidersHorizontal
                size={17}
                color={headerBadgeCount > 0 ? palette.primary : palette.text}
                strokeWidth={2}
              />
            </NativeGlassSurface>
            {headerBadgeCount > 0 ? (
              <View style={[styles.badgeDot, { backgroundColor: palette.primary }]}>
                <NativeText variant="micro" tone="onPrimary" tabularNums scale={false}>
                  {headerBadgeCount}
                </NativeText>
              </View>
            ) : null}
          </Pressable>
        </View>

        {/* 1 seule ligne de chips fines — Découverte vs Recherche */}
        {showSearchResults ? (
          <>
            <NativeStickyTabs<SearchTab>
              items={searchTabItems}
              value={tab}
              onChange={(next) => {
                playHaptic('Selection');
                setTab(next);
              }}
              scrollable={false}
            />
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.singleChipRail}
              {...horizontalScrollProps}
            >
              <NativeFilterChip
                label={t('explore.filters_title', 'Filtres')}
                selected={activeTabFilterCount > 0}
                count={activeTabFilterCount > 0 ? activeTabFilterCount : undefined}
                icon={
                  <SlidersHorizontal
                    size={13.5}
                    color={activeTabFilterCount > 0 ? palette.primary : palette.textSecondary}
                    strokeWidth={2}
                  />
                }
                onPress={() => {
                  playHaptic('Light');
                  setFiltersOpen(true);
                }}
                accessibilityLabel={t('explore.filters_open', 'Ouvrir les filtres')}
              />
              {totalFilterCount > 0 ? (
                <NativeFilterChip
                  label={t('explore.filters_reset', 'Réinitialiser')}
                  variant="outline"
                  icon={<RotateCcw size={13} color={palette.textSecondary} strokeWidth={2} />}
                  onPress={() => {
                    playHaptic('Light');
                    handleResetFilters();
                  }}
                  accessibilityLabel={t('explore.filters_reset', 'Réinitialiser')}
                />
              ) : null}
            </ScrollView>
          </>
        ) : !showRecentsView ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.singleChipRail}
            {...horizontalScrollProps}
          >
            {DISCOVER_FILTERS.map((item) => {
              const label = t(item.labelKey, item.label);
              return (
                <NativeFilterChip
                  key={item.key}
                  label={label}
                  selected={discoverFilter === item.key}
                  onPress={() => {
                    playHaptic('Selection');
                    startTransition(() => setDiscoverFilter(item.key));
                  }}
                  accessibilityLabel={label}
                />
              );
            })}
          </ScrollView>
        ) : null}
      </View>

      {/* ─── Corps principal ─── */}
      {showRecentsView ? (
        <ScrollView
          style={{ flex: 1, backgroundColor: palette.background }}
          contentContainerStyle={styles.recentsContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.recentsHeader}>
            <NativeText variant="subheading">{t('explore.recents_title', 'Récents')}</NativeText>
            {recentSearches.length > 0 || recentAccounts.length > 0 ? (
              <Pressable
                onPress={handleClearAllRecents}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={t('explore.recents_clear_all', 'Tout effacer')}
                style={({ pressed }) => [styles.clearAllBtn, pressed ? { opacity: 0.65 } : null]}
              >
                <Trash2 size={14} color={palette.textSecondary} strokeWidth={1.9} />
                <NativeText variant="footnoteStrong" tone="secondary">
                  {t('explore.recents_clear_all', 'Tout effacer')}
                </NativeText>
              </Pressable>
            ) : null}
          </View>

          {recentAccounts.length > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.recentAvatarsRail}
              {...horizontalScrollProps}
            >
              {recentAccounts.map((acc) => (
                <Pressable
                  key={acc.username}
                  onPress={() => {
                    cancelBlurTimer();
                    playHaptic('Light');
                    openProfile(acc.username, false, {
                      name: acc.name,
                      logoUrl: acc.logoUrl,
                      type: acc.type,
                    });
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={acc.name || acc.username}
                  style={({ pressed }) => [
                    styles.recentAvatarItem,
                    pressed ? { opacity: 0.7 } : null,
                  ]}
                >
                  <NativeAvatar
                    user={{
                      name: acc.name,
                      username: acc.username,
                      logoUrl: acc.logoUrl,
                      type: acc.type,
                    }}
                    size="lg"
                  />
                  <NativeText
                    variant="micro"
                    tone="secondary"
                    numberOfLines={1}
                    align="center"
                    style={styles.recentAvatarLabel}
                  >
                    {acc.name || acc.username}
                  </NativeText>
                </Pressable>
              ))}
            </ScrollView>
          ) : null}

          {recentSearches.length === 0 && recentAccounts.length === 0 ? (
            <NativeText variant="footnote" tone="tertiary" style={styles.recentsEmpty}>
              {t('explore.recents_empty', 'Vos recherches récentes apparaîtront ici.')}
            </NativeText>
          ) : (
            <View>
              {recentSearches.map((entry) => (
                <View key={entry} style={[styles.recentRow, { borderBottomColor: palette.border }]}>
                  <Pressable
                    onPress={() => applyQuickQuery(entry)}
                    accessibilityRole="button"
                    accessibilityLabel={entry}
                    style={({ pressed }) => [
                      styles.recentRowMain,
                      pressed ? { opacity: 0.7 } : null,
                    ]}
                  >
                    <Clock size={16} color={palette.textTertiary} strokeWidth={1.85} />
                    <NativeText variant="callout" numberOfLines={1} style={styles.recentText}>
                      {entry}
                    </NativeText>
                  </Pressable>
                  <Pressable
                    onPress={() => handleRemoveRecent(entry)}
                    hitSlop={10}
                    accessibilityRole="button"
                    accessibilityLabel={t('explore.recents_remove', 'Retirer {query}', {
                      query: entry,
                    })}
                    style={({ pressed }) => [
                      styles.recentRemoveBtn,
                      pressed ? { opacity: 0.6 } : null,
                    ]}
                  >
                    <X size={16} color={palette.textTertiary} strokeWidth={2} />
                  </Pressable>
                </View>
              ))}
            </View>
          )}

          {trendingTags.length > 0 ? (
            <View style={styles.quickTagsSection}>
              <NativeText variant="overline" tone="secondary" style={styles.quickTagsLabel}>
                {t('explore.trending_tags_title', 'Hashtags tendance').toLocaleUpperCase()}
              </NativeText>
              <View style={styles.quickTagsWrap}>
                {trendingTags.map((tag) => (
                  <NativeFilterChip
                    key={tag}
                    label={tag}
                    icon={<Hash size={13} color={palette.textSecondary} strokeWidth={2} />}
                    onPress={() => applyQuickQuery(`#${tag}`)}
                    accessibilityLabel={t('explore.trending_tag', 'Rechercher le hashtag {tag}', {
                      tag,
                    })}
                  />
                ))}
              </View>
            </View>
          ) : null}
        </ScrollView>
      ) : (
        <EdgeFadeView
          mode="blur"
          bottom={0}
          blurRadius={18}
          curve={FADE_CURVE}
          style={styles.listWrap}
        >
          {!showSearchResults ? (
            discoverLoading ? (
              <ExploreSkeleton />
            ) : discoverQuery.isError && trendingPosts.length === 0 ? (
              <NativeErrorState
                message={t('explore.discover_error', 'Découverte indisponible')}
                onRetry={refetchDiscover}
                retryLabel={t('common.retry', 'Réessayer')}
              />
            ) : discoverEmpty ? (
              <NativeEmptyState
                icon={<Search size={30} color={palette.textSecondary} strokeWidth={1.8} />}
                message={t('explore.hint', 'Recherchez des articles, pensées et comptes sur Qoe.')}
              />
            ) : (
              <AnimatedDiscoverList
                data={discoverRows}
                keyExtractor={(item) => item.key}
                getItemType={(item) => item.kind}
                renderItem={renderDiscoverItem}
                onScroll={onScrollHandler}
                scrollEventThrottle={16}
                keyboardShouldPersistTaps="handled"
                refreshControl={
                  <RefreshControl
                    refreshing={discoverQuery.isRefetching || trendingQuery.isRefetching}
                    onRefresh={refetchDiscover}
                    tintColor={palette.primary}
                  />
                }
                contentContainerStyle={styles.listContent}
              />
            )
          ) : activeIsPending ? (
            <ExploreResultsSkeleton count={5} />
          ) : activeIsError ? (
            <NativeErrorState
              message={t('explore.error', 'Recherche indisponible')}
              onRetry={refetchActive}
              retryLabel={t('common.retry', 'Réessayer')}
            />
          ) : tab === 'articles' ? (
            articleHits.length === 0 ? (
              <NativeEmptyState
                icon={<SearchX size={30} color={palette.textSecondary} strokeWidth={1.8} />}
                message={t('explore.no_results', 'Aucun article trouvé pour cette recherche.')}
                action={
                  totalFilterCount > 0
                    ? {
                        label: t('explore.filters_reset', 'Réinitialiser'),
                        onPress: handleResetFilters,
                        variant: 'secondary',
                      }
                    : undefined
                }
              />
            ) : (
              <AnimatedArticleList
                data={articleHits}
                keyExtractor={(item) => item.id}
                renderItem={renderArticleHit}
                onScroll={onScrollHandler}
                scrollEventThrottle={16}
                keyboardShouldPersistTaps="handled"
                onEndReached={() => {
                  if (articlesQuery.hasNextPage && !articlesQuery.isFetchingNextPage) {
                    void articlesQuery.fetchNextPage();
                  }
                }}
                onEndReachedThreshold={0.4}
                refreshControl={
                  <RefreshControl
                    refreshing={activeIsRefetching}
                    onRefresh={refetchActive}
                    tintColor={palette.primary}
                  />
                }
                ListHeaderComponent={
                  articleTotal > 0 ? (
                    <NativeText
                      variant="caption"
                      tone="secondary"
                      tabularNums
                      style={styles.countNote}
                    >
                      {t('explore.results_count', '{count} résultats', {
                        count: formatCompactCount(articleTotal, { locale }),
                      })}
                    </NativeText>
                  ) : null
                }
                ListFooterComponent={renderFooter(
                  Boolean(articlesQuery.hasNextPage),
                  articlesQuery.isFetchingNextPage
                )}
                contentContainerStyle={styles.listContent}
              />
            )
          ) : tab === 'thoughts' ? (
            thoughtHits.length === 0 ? (
              <NativeEmptyState
                icon={<SearchX size={30} color={palette.textSecondary} strokeWidth={1.8} />}
                message={t('explore.no_thoughts', 'Aucune pensée trouvée pour cette recherche.')}
              />
            ) : (
              <AnimatedThoughtList
                data={thoughtHits}
                keyExtractor={(item) => item.id}
                renderItem={renderThoughtHit}
                onScroll={onScrollHandler}
                scrollEventThrottle={16}
                keyboardShouldPersistTaps="handled"
                onEndReached={() => {
                  if (thoughtsQuery.hasNextPage && !thoughtsQuery.isFetchingNextPage) {
                    void thoughtsQuery.fetchNextPage();
                  }
                }}
                onEndReachedThreshold={0.4}
                refreshControl={
                  <RefreshControl
                    refreshing={activeIsRefetching}
                    onRefresh={refetchActive}
                    tintColor={palette.primary}
                  />
                }
                ListFooterComponent={renderFooter(
                  Boolean(thoughtsQuery.hasNextPage),
                  thoughtsQuery.isFetchingNextPage
                )}
                contentContainerStyle={styles.listContent}
              />
            )
          ) : userHits.length === 0 ? (
            <NativeEmptyState
              icon={<SearchX size={30} color={palette.textSecondary} strokeWidth={1.8} />}
              message={t('explore.no_users', 'Aucun compte trouvé pour cette recherche.')}
            />
          ) : (
            <AnimatedUserList
              data={userHits}
              keyExtractor={(item) => item.id}
              renderItem={renderUserHit}
              onScroll={onScrollHandler}
              scrollEventThrottle={16}
              keyboardShouldPersistTaps="handled"
              onEndReached={() => {
                if (usersQuery.hasNextPage && !usersQuery.isFetchingNextPage) {
                  void usersQuery.fetchNextPage();
                }
              }}
              onEndReachedThreshold={0.4}
              refreshControl={
                <RefreshControl
                  refreshing={activeIsRefetching}
                  onRefresh={refetchActive}
                  tintColor={palette.primary}
                />
              }
              ListFooterComponent={renderFooter(
                Boolean(usersQuery.hasNextPage),
                usersQuery.isFetchingNextPage
              )}
              contentContainerStyle={styles.listContent}
            />
          )}
        </EdgeFadeView>
      )}

      {/* ─── Sheet Filtres Liquid Glass ─── */}
      <ExploreFiltersSheet
        visible={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        activeTab={tab}
        hasQueryTag={Boolean(queryTag)}
        filters={filters}
        categories={searchCategories}
        bottomInset={insets.bottom}
        onChange={setFilters}
        onReset={handleResetFilters}
      />
    </NativeScreen>
  );
}

const styles = StyleSheet.create({
  headerContainer: {
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  titleRow: {
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingBottom: 10,
  },
  searchPillFlex: {
    flex: 1,
    minWidth: 0,
  },
  filterIconWrap: {
    position: 'relative',
    width: 38,
    height: 38,
    flexShrink: 0,
  },
  filterIconSurface: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeDot: {
    position: 'absolute',
    top: -3,
    right: -3,
    minWidth: 17,
    height: 17,
    borderRadius: NATIVE_RADII.pill,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  singleChipRail: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  listWrap: {
    flex: 1,
  },
  listContent: {
    paddingBottom: 112,
  },
  heroWrap: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 18,
    paddingBottom: 8,
    gap: 12,
  },
  sectionTitle: {
    flex: 1,
    minWidth: 0,
  },
  seeMoreBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    flexShrink: 0,
  },
  tagRail: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingBottom: 10,
  },
  trendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  trendRank: {
    width: 18,
    alignItems: 'center',
    alignSelf: 'flex-start',
    paddingTop: 2,
    flexShrink: 0,
  },
  trendBody: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  trendMeta: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  engagementRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginTop: 2,
  },
  statItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  creatorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  creatorBody: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  followPill: {
    minHeight: 32,
    paddingHorizontal: 14,
    borderRadius: NATIVE_RADII.pill,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  followLabel: {
    fontWeight: '600',
  },
  thoughtHitRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  thoughtHitBody: {
    flex: 1,
    minWidth: 0,
    gap: 6,
  },
  thoughtThumb: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: NATIVE_RADII.md,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    marginTop: 2,
  },
  countNote: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 6,
  },
  footerLoader: {
    paddingVertical: 16,
  },
  recentsContent: {
    paddingBottom: 112,
  },
  recentsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 8,
  },
  clearAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  recentsEmpty: {
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  recentAvatarsRail: {
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 14,
    gap: 14,
  },
  recentAvatarItem: {
    width: 60,
    alignItems: 'center',
    gap: 6,
  },
  recentAvatarLabel: {
    width: 60,
  },
  recentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 16,
    paddingRight: 8,
    minHeight: 48,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  recentRowMain: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
  },
  recentText: {
    flex: 1,
    minWidth: 0,
  },
  recentRemoveBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  quickTagsSection: {
    paddingHorizontal: 16,
    paddingTop: 20,
    gap: 10,
  },
  quickTagsLabel: {
    paddingBottom: 2,
  },
  quickTagsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
});

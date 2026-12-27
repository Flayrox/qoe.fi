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
import { router, useLocalSearchParams } from 'expo-router';
import {
  ChevronRight,
  Hash,
  RotateCcw,
  Search,
  SearchX,
  SlidersHorizontal,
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
import { Keyboard, Platform, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { EdgeFadeView } from 'react-native-edge-fade';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useDrawerHorizontalScrollProps } from '@/components/drawer/drawer-context';
import { useScrollCoordination } from '@/components/scroll/scroll-context';
import {
  NATIVE_RADII,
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
  useNativeTheme,
  useToast,
} from '@/components/ui';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

import { ExploreFiltersSheet } from './explore-filters-sheet';
import {
  buildDiscoverRows,
  countActiveFilters,
  DEFAULT_EXPLORE_FILTERS,
  DISCOVER_FILTERS,
  extractTrendingTags,
  formatReadingTimeLabel,
  normalizeArticleHit,
  type DiscoverFilter,
  type DiscoverRow,
  type ExploreFilters,
  type NormalizedArticleHit,
  type SearchTab,
  type SearchThoughtHit,
  type SearchUserHit,
} from './explore-helpers';
import { ExploreRecentsView } from './explore-recents-view';
import {
  ExploreCreatorRow,
  ExploreThoughtHitRow,
  ExploreTrendingPostRow,
  type ExploreCreatorRowData,
} from './explore-row-cards';
import { ExploreResultsSkeleton, ExploreSkeleton } from './explore-skeleton';
import { exploreStyles as styles } from './explore-styles';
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

  // ── Rendu ligne créateur ──────────────────────────────────────
  const renderCreatorRow = useCallback(
    (creator: ExploreCreatorRowData, fromSearch: boolean) => {
      const snap = followOverrides[creator.id];
      const handleTarget = creator.username || creator.slug || creator.subdomain;

      return (
        <ExploreCreatorRow
          creator={creator}
          following={snap?.following ?? false}
          followersCount={snap?.followersCount ?? creator.subscribersCount ?? 0}
          locale={locale}
          onPress={() =>
            openProfile(handleTarget, fromSearch, {
              name: creator.name,
              logoUrl: creator.logoUrl,
              type: creator.type,
            })
          }
          onToggleFollow={(id) => void handleToggleFollow(id)}
        />
      );
    },
    [followOverrides, handleToggleFollow, locale, openProfile]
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
        return (
          <ExploreTrendingPostRow
            item={item}
            locale={locale}
            onPress={() => openThought(item.post.id, false)}
          />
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
      <ExploreThoughtHitRow
        item={item}
        locale={locale}
        onPress={() => openThought(item.id, true)}
      />
    ),
    [locale, openThought]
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
        <ExploreRecentsView
          recentSearches={recentSearches}
          recentAccounts={recentAccounts}
          trendingTags={trendingTags}
          onClearAll={handleClearAllRecents}
          onCancelBlur={cancelBlurTimer}
          onOpenProfile={openProfile}
          onApplyQuickQuery={applyQuickQuery}
          onRemoveRecent={handleRemoveRecent}
        />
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

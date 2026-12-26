// =====================================================================
// 🏠 FeedScreen — Flux unifié bord-à-bord (pensées + articles)
// =====================================================================
// - P0 Fix saut de scroll : `unread` reste en file d'attente jusqu'au
//   tap sur la pill Liquid Glass (`↑ X nouvelles pensées` + avatars),
//   qui flush + remonte en douceur (`scrollToOffset(0)`).
// - Articles actifs sur `Pour vous` ET `Suivis` (`following: tab === ...`)
//   et paginés dans `onEndReached`.
// - Séparation hairline bord-à-bord (0 gap vide 8px), `EdgeFadeView`
//   haut + bas, `startTransition` sur changement d'onglet, 0 legacy.
// =====================================================================

import {
  useInfiniteFeed,
  type ApiResponse,
  type FeedArticle,
  type FeedFetcherFn,
  type FeedSlice,
} from '@qoe/sdk/mobile';
import { FlashList, type FlashListProps, type FlashListRef } from '@shopify/flash-list';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { router, useNavigation } from 'expo-router';
import { ArrowUp } from 'lucide-react-native';
import { startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { EdgeFadeView } from 'react-native-edge-fade';
import Animated, { FadeInDown, FadeOutUp } from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { ArticleCard } from '@/components/article/article-card';
import { DynamicMorphingHeader } from '@/components/header/DynamicMorphingHeader';
import { useScrollCoordination } from '@/components/scroll/scroll-context';
import { ThoughtFeedSlice } from '@/components/thought/thought-feed-slice';
import {
  NATIVE_RADII,
  NativeAvatarStack,
  NativeLoadingState,
  NativeText,
  PostFeedLoadingPlaceholder,
  useNativeTheme,
  type NativeAvatarUser,
} from '@/components/ui';
import { feedSliceId, mergeAdoptedSlices } from '@/features/feed/feed-pill';
import { FeedEmptyState, FeedEndOfFeed, FeedErrorState } from '@/features/feed/feed-states';
import { useRealtimeFeedPill } from '@/hooks/use-realtime-feed-pill';
import { useReduceMotion } from '@/hooks/use-user-settings';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

type FeedRow = { kind: 'thought'; slice: FeedSlice } | { kind: 'article'; article: FeedArticle };

const AnimatedFlashList = Animated.createAnimatedComponent(
  FlashList as unknown as React.ComponentType<FlashListProps<FeedRow>>
);

type FeedTab = 'for_you' | 'following';

export function FeedScreen() {
  const { palette } = useNativeTheme();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const [tab, setTab] = useState<FeedTab>('for_you');
  /** Pensées adoptées (pill tapée) : gardées visibles jusqu'au prochain refetch. */
  const [adopted, setAdopted] = useState<FeedSlice[]>([]);
  const { scrollY, isScrollingDown, onScrollHandler } = useScrollCoordination();
  const listRef = useRef<FlashListRef<FeedRow>>(null);

  // Onglet initial selon la préférence serveur « Feed par défaut ».
  const { data: userSettings } = useQuery({
    queryKey: ['settings', 'user-settings'],
    queryFn: async () => {
      const res = await apiClient.getUserSettings();
      if (!res.ok) return null;
      return res.data;
    },
    staleTime: 60_000,
  });

  const appliedDefaultFeed = useRef(false);
  useEffect(() => {
    if (appliedDefaultFeed.current) return;
    if (userSettings?.defaultFeed === 'FOLLOWING') {
      appliedDefaultFeed.current = true;
      setTab('following');
    }
  }, [userSettings]);

  const fetcher: FeedFetcherFn<FeedSlice> = useCallback(
    async ({ cursor, limit }) => {
      const res =
        tab === 'following'
          ? await apiClient.getFeed({ cursor: cursor ?? undefined, limit })
          : await apiClient.getTrendingFeed({ cursor: cursor ?? undefined, limit });
      if (!res.ok) {
        throw new Error(res.error);
      }
      const response: ApiResponse<FeedSlice[]> = {
        data: res.data.items,
        meta: { cursor: res.data.nextCursor, hasMore: res.data.hasMore },
      };
      return response;
    },
    [tab]
  );

  // ── Pensées (infini) ─────────────────────────────────────────
  const {
    data,
    hasNextPage,
    isFetching,
    fetchNextPage,
    refetch,
    isPending,
    isError,
    isRefetching,
  } = useInfiniteFeed<FeedSlice>({
    type: tab === 'following' ? 'following' : 'for-you',
    limit: 20,
    minVisibleQuota: 20,
    fetcher,
  });

  // ── Articles récents (infini, Pour vous ET Suivis) ───────────
  const articles = useInfiniteQuery({
    queryKey: ['feed', 'articles', tab],
    queryFn: async ({ pageParam }: { pageParam: number }) => {
      const res = await apiClient.getFeedArticles({
        cursor: pageParam > 0 ? pageParam.toString() : undefined,
        limit: 20,
        following: tab === 'following',
      });
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
    initialPageParam: 0 as number,
    getNextPageParam: (lastPage, allPages) => (lastPage.hasMore ? allPages.length * 20 : undefined),
  });

  const isInitialLoading = isPending || articles.isPending;

  // ── Scroll to Top & Refetch au tap sur l'onglet actif ─────────
  const navigation = useNavigation();
  const lastTabPressTime = useRef(0);

  useEffect(() => {
    const unsubscribe = navigation.addListener('tabPress' as never, () => {
      const now = Date.now();
      const isSpamOrDoubleTap = now - lastTabPressTime.current < 600;
      lastTabPressTime.current = now;

      if (scrollY.value <= 30 || isSpamOrDoubleTap) {
        playHaptic('Medium');
        void refetch();
        void articles.refetch();
      } else {
        playHaptic('Light');
        listRef.current?.scrollToOffset({ offset: 0, animated: true });
      }
    });

    return unsubscribe;
  }, [navigation, refetch, articles, scrollY]);

  const thoughts = useMemo(() => data?.pages.flatMap((page) => page?.data ?? []) ?? [], [data]);
  const articleItems = useMemo(
    () => articles.data?.pages.flatMap((page) => page?.items ?? []) ?? [],
    [articles.data]
  );

  // ── Intercalage pensées + articles par date ──────────────────
  const rows = useMemo<FeedRow[]>(() => {
    const seenThoughts = new Set<string>();
    const allThoughts: FeedSlice[] = [];
    for (const slice of [...adopted, ...thoughts]) {
      const id = feedSliceId(slice);
      if (seenThoughts.has(id)) continue;
      seenThoughts.add(id);
      allThoughts.push(slice);
    }
    const thoughtRows: { ts: number; row: FeedRow }[] = allThoughts.map((slice) => ({
      ts: new Date(slice.targetPost?.createdAt || 0).getTime(),
      row: { kind: 'thought', slice },
    }));
    const articleRows: { ts: number; row: FeedRow }[] = articleItems.map((article) => ({
      ts: new Date(article.createdAt).getTime(),
      row: { kind: 'article', article },
    }));
    return [...thoughtRows, ...articleRows].sort((a, b) => b.ts - a.ts).map((entry) => entry.row);
  }, [thoughts, adopted, articleItems]);

  // ── Pill temps réel (ne préfixe JAMAIS `rows` avant le tap !) ─
  const visibleIds = useMemo(
    () => rows.filter((r) => r.kind === 'thought').map((r) => r.slice.targetPost?.id || r.slice.id),
    [rows]
  );
  const { unreadCount, unread, flush } = useRealtimeFeedPill({ visibleIds });

  const unreadAuthors = useMemo<NativeAvatarUser[]>(() => {
    const seen = new Set<string>();
    const list: NativeAvatarUser[] = [];
    for (const slice of unread) {
      const author = slice.targetPost?.author;
      if (!author) continue;
      const key = author.id || author.username || '';
      if (!key || seen.has(key)) continue;
      seen.add(key);
      list.push({
        id: author.id,
        name: author.name,
        username: author.username,
        logoUrl: author.logoUrl,
      });
      if (list.length >= 3) break;
    }
    return list;
  }, [unread]);

  const onEndReached = useCallback(() => {
    if (hasNextPage && !isFetching && !isRefetching) {
      void fetchNextPage();
    }
    if (articles.hasNextPage && !articles.isFetching && !articles.isRefetching) {
      void articles.fetchNextPage();
    }
  }, [hasNextPage, isFetching, isRefetching, fetchNextPage, articles]);

  const onRefresh = useCallback(async () => {
    setAdopted([]);
    await Promise.all([refetch(), articles.refetch()]);
  }, [refetch, articles]);

  // Tap sur la pill → adopte les nouvelles pensées + scroll en haut.
  const flushNew = useCallback(() => {
    const flushed = flush();
    if (flushed.length === 0) return;
    playHaptic('Light');
    setAdopted((prev) => mergeAdoptedSlices(prev, flushed));
    listRef.current?.scrollToOffset({ offset: 0, animated: true });
  }, [flush]);

  const handleSelectTab = useCallback((newTab: FeedTab) => {
    playHaptic('Selection');
    startTransition(() => {
      setAdopted([]);
      setTab(newTab);
    });
    listRef.current?.scrollToOffset({ offset: 0, animated: true });
  }, []);

  useEffect(() => {
    scrollY.value = 0;
    isScrollingDown.value = false;
  }, [scrollY, isScrollingDown]);

  if (isError && !data) {
    return (
      <SafeAreaView style={[styles.center, { backgroundColor: palette.background }]}>
        <FeedErrorState
          message={t('feed.error', 'Impossible de charger le feed')}
          onRetry={() => void onRefresh()}
        />
      </SafeAreaView>
    );
  }

  const headerTopEdge = insets.top + 54;
  const listTopPadding = insets.top + 60;
  const pillTop = insets.top + 62;
  const hasMoreAny = hasNextPage || articles.hasNextPage;

  return (
    <View style={[styles.container, { backgroundColor: palette.background }]}>
      <DynamicMorphingHeader
        activeTab={tab}
        onSelectTab={handleSelectTab}
        scrollY={scrollY}
        isScrollingDown={isScrollingDown}
        onPressMessages={() => router.push('/messages')}
      />

      <EdgeFadeView
        mode="blur"
        top={headerTopEdge}
        bottom={0}
        blurRadius={18}
        curve={{ type: 'stops', values: [1, 0.7, 0.38, 0.14, 0.04, 0] }}
        style={styles.container}
      >
        <AnimatedFlashList
          ref={listRef as never}
          data={isInitialLoading ? [] : rows}
          contentInsetAdjustmentBehavior="never"
          automaticallyAdjustContentInsets={false}
          automaticallyAdjustsScrollIndicatorInsets={false}
          scrollsToTop
          keyExtractor={(row) =>
            row.kind === 'thought' ? row.slice.id : `article-${row.article.id}`
          }
          renderItem={({ item }) =>
            item.kind === 'thought' ? (
              <ThoughtFeedSlice slice={item.slice} />
            ) : (
              <ArticleCard article={item.article} />
            )
          }
          getItemType={(item) => item.kind}
          onScroll={onScrollHandler}
          scrollEventThrottle={16}
          onEndReached={onEndReached}
          onEndReachedThreshold={0.4}
          refreshing={isRefetching || articles.isRefetching}
          onRefresh={onRefresh}
          ListEmptyComponent={
            isInitialLoading ? (
              <PostFeedLoadingPlaceholder count={6} />
            ) : (
              <FeedEmptyState onExplore={() => router.push('/(tabs)/explore')} />
            )
          }
          ListFooterComponent={
            hasMoreAny ? (
              <NativeLoadingState inline style={styles.footer} />
            ) : rows.length > 0 ? (
              <FeedEndOfFeed />
            ) : null
          }
          contentContainerStyle={[styles.content, { paddingTop: listTopPadding }]}
        />
      </EdgeFadeView>

      {/* Pill temps réel vermillon Qoe (façon X : ↑ [avatars] X nouvelles pensées) */}
      {unreadCount > 0 ? (
        <Animated.View
          entering={reduceMotion ? undefined : FadeInDown.duration(180)}
          exiting={reduceMotion ? undefined : FadeOutUp.duration(140)}
          style={[styles.pillWrap, { top: pillTop }]}
          pointerEvents="box-none"
        >
          <Pressable
            onPress={flushNew}
            accessibilityRole="button"
            accessibilityLabel={t('feed.new_thoughts', 'Nouvelles pensées')}
            style={({ pressed }) => [
              styles.pillSurface,
              {
                backgroundColor: palette.primary,
                shadowColor: palette.shadow,
              },
              pressed ? { opacity: 0.88, transform: [{ scale: 0.96 }] } : null,
            ]}
          >
            <ArrowUp size={15} color={palette.onPrimary} strokeWidth={2.5} />
            {unreadAuthors.length > 0 ? (
              <NativeAvatarStack
                users={unreadAuthors}
                size={20}
                max={3}
                showCount={false}
                cutoutColor={palette.primary}
              />
            ) : null}
            <NativeText variant="footnoteStrong" color={palette.onPrimary} tabularNums>
              {unreadCount}{' '}
              {unreadCount === 1
                ? t('feed.new_thought', 'nouvelle pensée')
                : t('feed.new_thoughts', 'nouvelles pensées')}
            </NativeText>
          </Pressable>
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    padding: 16,
  },
  content: {
    paddingBottom: 112,
    flexGrow: 1,
  },
  footer: {
    paddingVertical: 16,
  },
  pillWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 25,
  },
  pillSurface: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: NATIVE_RADII.pill,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.28,
    shadowRadius: 12,
    elevation: 6,
  },
});

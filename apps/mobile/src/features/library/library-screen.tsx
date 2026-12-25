import { useInfiniteQuery } from '@tanstack/react-query';
import { FlashList } from '@shopify/flash-list';
import { router } from 'expo-router';
import { Lock, MessageSquare } from 'lucide-react-native';
import { useCallback, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { HighlightRowActions } from '@/components/article/highlight-row-actions';
import { CustomSubHeader } from '@/components/header/CustomSubHeader';
import {
  NativeCard,
  NativeEmptyState,
  NativeErrorState,
  NativeLoadingState,
  NativeScreen,
  NativeSegmentedControl,
  NativeText,
  useNativeTheme,
} from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { apiClient } from '@/lib/api';
import { t } from '@/lib/i18n';
import type { BookmarkItem, MyHighlight } from '@qoe/sdk/mobile';

// =====================================================================
// 📚 LibraryScreen — Bibliothèque (sauvegardés + surlignages)
// =====================================================================
// Deux segments :
//   - « Sauvegardés » : articles bookmarkés (GET /v1/bookmarks) — pagination
//     par offset (FlashList infinie).
//   - « Surlignages » : mes surlignages d'articles (GET /v1/me/highlights).
// Tap sur un item → ouvre l'article (route /article/[slug]).
// =====================================================================

type Segment = 'bookmarks' | 'highlights';

export function LibraryScreen() {
  const [segment, setSegment] = useState<Segment>('bookmarks');

  // ── Bookmarks (offset pagination) ────────────────────────────
  const bookmarks = useInfiniteQuery({
    queryKey: ['library', 'bookmarks'],
    queryFn: async ({ pageParam }: { pageParam: number }) => {
      const res = await apiClient.getBookmarks({ offset: pageParam, limit: 20 });
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
    initialPageParam: 0 as number,
    getNextPageParam: (lastPage, allPages) =>
      lastPage.length === 20 ? allPages.length * 20 : undefined,
  });

  // ── Mes surlignages (offset pagination) ──────────────────────
  const highlights = useInfiniteQuery({
    queryKey: ['library', 'highlights'],
    queryFn: async ({ pageParam }: { pageParam: number }) => {
      const res = await apiClient.getMyHighlights({ offset: pageParam, limit: 20 });
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
    initialPageParam: 0 as number,
    getNextPageParam: (lastPage, allPages) =>
      lastPage.length === 20 ? allPages.length * 20 : undefined,
  });

  const bookmarksItems = useMemo(
    () => bookmarks.data?.pages.flatMap((p) => p ?? []) ?? [],
    [bookmarks.data]
  );
  const highlightsItems = useMemo(
    () => highlights.data?.pages.flatMap((p) => p ?? []) ?? [],
    [highlights.data]
  );

  const query = segment === 'bookmarks' ? bookmarks : highlights;
  const items = segment === 'bookmarks' ? bookmarksItems : highlightsItems;

  const onEndReached = useCallback(() => {
    if (query.hasNextPage && !query.isFetching) void query.fetchNextPage();
  }, [query]);

  const segmentHeader = (
    <NativeSegmentedControl
      options={[
        { key: 'bookmarks', label: t('library.bookmarks', 'Sauvegardés') },
        { key: 'highlights', label: t('library.highlights', 'Surlignages') },
      ]}
      value={segment}
      onChange={setSegment}
    />
  );

  return (
    <View style={styles.container}>
      <CustomSubHeader centerComponent={segmentHeader} />

      <NativeScreen edges={['bottom']} contentContainerStyle={styles.safe}>
        {query.isPending ? (
          <NativeLoadingState label={t('common.loading', 'Chargement...')} />
        ) : query.isError ? (
          <NativeErrorState
            message={t('library.error', 'Impossible de charger la bibliothèque')}
            onRetry={() => void query.refetch()}
            retryLabel={t('common.retry', 'Réessayer')}
          />
        ) : (
          <FlashList<BookmarkItem | MyHighlight>
            data={items}
            keyExtractor={(item) => ('bookmarkId' in item ? item.bookmarkId : item.id)}
            renderItem={({ item }) =>
              'bookmarkId' in item ? (
                <BookmarkRow item={item} />
              ) : (
                <HighlightRow item={item as MyHighlight} />
              )
            }
            onEndReached={onEndReached}
            onEndReachedThreshold={0.4}
            refreshing={query.isRefetching}
            onRefresh={() => void query.refetch()}
            ListHeaderComponent={
              <NativeCard
                variant="filled"
                padding="md"
                onPress={() => router.push('/ebooks')}
                accessibilityLabel={t('library.ebooks_entry', 'Mes livres EPUB')}
                style={styles.ebooksEntry}
              >
                <NativeText variant="bodyStrong">
                  {t('library.ebooks_title', 'Mes livres')}
                </NativeText>
                <NativeText variant="caption" tone="secondary" style={styles.ebooksDesc}>
                  {t('library.ebooks_desc', 'Lisez, progressez et exportez vos EPUB personnels')}
                </NativeText>
              </NativeCard>
            }
            ListEmptyComponent={
              <NativeEmptyState
                message={
                  segment === 'bookmarks'
                    ? t('library.no_bookmarks', 'Aucun article sauvegardé')
                    : t('library.no_highlights', 'Aucun surlignage pour le moment')
                }
              />
            }
            ListFooterComponent={query.hasNextPage ? <NativeLoadingState inline /> : null}
            ItemSeparatorComponent={() => <View style={styles.separator} />}
            contentContainerStyle={styles.content}
          />
        )}
      </NativeScreen>
    </View>
  );
}

function BookmarkRow({ item }: { item: BookmarkItem }) {
  const { palette } = useNativeTheme();
  const open = () =>
    router.push({
      pathname: '/article/[slug]',
      params: { slug: item.articleSlug, publisherId: item.publisherId },
    });
  return (
    <NativeCard
      variant="outlined"
      padding="md"
      onPress={open}
      accessibilityLabel={item.articleTitle}
    >
      <NativeText variant="caption" tone="secondary">
        {item.publisherName}
      </NativeText>
      <NativeText variant="bodyStrong" numberOfLines={2} style={styles.rowTitle}>
        {item.articleTitle}
      </NativeText>
      <View style={styles.metaRow}>
        <NativeText variant="caption" tone="secondary">
          {item.readingTime} min
        </NativeText>
        {item.isPremium ? <Lock size={12} color={palette.textSecondary} /> : null}
      </View>
    </NativeCard>
  );
}

function HighlightRow({ item }: { item: MyHighlight }) {
  const { palette } = useNativeTheme();
  const open = () =>
    router.push({
      pathname: '/article/[slug]',
      params: { slug: item.articleSlug, publisherId: item.publisherId },
    });
  return (
    <NativeCard variant="outlined" padding="md">
      <NativeCard variant="plain" padding="none" onPress={open}>
        <NativeText variant="caption" tone="secondary" numberOfLines={1}>
          {item.publisherName} · {item.articleTitle}
        </NativeText>
        <NativeText variant="body" numberOfLines={3} style={styles.highlightText}>
          « {item.text} »
        </NativeText>
        {item.note ? (
          <View style={styles.noteRow}>
            <MessageSquare size={14} color={palette.primary} />
            <NativeText variant="footnote" tone="brand" numberOfLines={2} style={styles.noteText}>
              {item.note}
            </NativeText>
          </View>
        ) : null}
      </NativeCard>
      <View style={styles.rowActions}>
        <HighlightRowActions highlightId={item.id} isPublic={item.isPublic} />
      </View>
    </NativeCard>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safe: { flex: 1, paddingTop: 105 },
  content: {
    padding: Spacing.three,
    paddingBottom: Spacing.lg,
    flexGrow: 1,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: Spacing.one,
  },
  noteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: Spacing.one,
  },
  noteText: { flex: 1 },
  rowActions: {
    marginTop: Spacing.two,
  },
  rowTitle: {
    marginTop: 2,
  },
  highlightText: {
    marginTop: Spacing.one,
    fontStyle: 'italic',
  },
  separator: { height: Spacing.two },
  ebooksEntry: {
    marginBottom: Spacing.two,
    gap: 2,
  },
  ebooksDesc: {
    marginTop: 2,
  },
});

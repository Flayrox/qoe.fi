// =====================================================================
// 📚 LibraryScreen — Bibliothèque (sauvegardés + surlignages)
// =====================================================================
// Deux onglets (`NativeStickyTabs`) :
//   - « Sauvegardés » : articles bookmarkés (GET /v1/bookmarks) en
//     `NativeEditorialCard variant="compact"` (FlashList infinie).
//   - « Surlignages » : mes surlignages d'articles (GET /v1/me/highlights).
// =====================================================================

import { FlashList } from '@shopify/flash-list';
import { useInfiniteQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { BookOpen, Bookmark, ChevronRight, Highlighter, MessageSquare } from 'lucide-react-native';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { timeAgoCompact } from '@qoe/formatters';
import { getI18n } from '@qoe/i18n/core';
import type { BookmarkItem, MyHighlight } from '@qoe/sdk/mobile';

import { HighlightRowActions } from '@/components/article/highlight-row-actions';
import { CustomSubHeader } from '@/components/header/CustomSubHeader';
import {
  NativeAvatar,
  NativeEditorialCard,
  NativeEmptyState,
  NativeErrorState,
  NativeLoadingState,
  NativeStickyTabs,
  NativeText,
  NativeTimestamp,
  NativeUserHandle,
  useNativeTheme,
} from '@/components/ui';
import { SUB_HEADER_OFFSET } from '@/features/settings/settings-ui';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

type Segment = 'bookmarks' | 'highlights';

export function LibraryScreen({ isTabRoot = false }: { isTabRoot?: boolean } = {}) {
  const { palette } = useNativeTheme();
  const insets = useSafeAreaInsets();
  const locale = getI18n().locale || 'fr';
  const [segment, setSegment] = useState<Segment>('bookmarks');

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

  return (
    <View style={[styles.container, { backgroundColor: palette.background }]}>
      <CustomSubHeader
        title={t('library.title', 'Bibliothèque')}
        subtitle={t('library.subtitle', 'Sauvegardés & surlignages')}
        hideBackButton={isTabRoot}
      />

      <View
        style={[
          styles.tabsWrap,
          { paddingTop: insets.top + SUB_HEADER_OFFSET, backgroundColor: palette.background },
        ]}
      >
        <NativeStickyTabs<Segment>
          items={[
            {
              key: 'bookmarks',
              label: t('library.bookmarks', 'Sauvegardés'),
              badge: bookmarksItems.length > 0 ? bookmarksItems.length : undefined,
            },
            {
              key: 'highlights',
              label: t('library.highlights', 'Surlignages'),
              badge: highlightsItems.length > 0 ? highlightsItems.length : undefined,
            },
          ]}
          value={segment}
          onChange={(next) => {
            playHaptic('Selection');
            setSegment(next);
          }}
          scrollable={false}
        />
      </View>

      {query.isPending ? (
        <View style={styles.stateWrap}>
          <NativeLoadingState label={t('common.loading', 'Chargement...')} />
        </View>
      ) : query.isError ? (
        <View style={styles.stateWrap}>
          <NativeErrorState
            message={t('library.error', 'Impossible de charger la bibliothèque')}
            onRetry={() => void query.refetch()}
            retryLabel={t('common.retry', 'Réessayer')}
          />
        </View>
      ) : (
        <FlashList<BookmarkItem | MyHighlight>
          data={items}
          keyExtractor={(item) => ('bookmarkId' in item ? item.bookmarkId : item.id)}
          renderItem={({ item }) =>
            'bookmarkId' in item ? (
              <BookmarkRow item={item} locale={locale} />
            ) : (
              <HighlightRow item={item as MyHighlight} locale={locale} />
            )
          }
          onEndReached={onEndReached}
          onEndReachedThreshold={0.4}
          refreshing={query.isRefetching}
          onRefresh={() => void query.refetch()}
          ListHeaderComponent={
            <Pressable
              onPress={() => {
                playHaptic('Selection');
                router.push('/ebooks');
              }}
              accessibilityRole="button"
              accessibilityLabel={t('library.ebooks_entry', 'Mes livres EPUB')}
              style={({ pressed }) => [
                styles.ebooksEntry,
                {
                  backgroundColor: pressed ? palette.surfaceSelected : palette.surfaceElevated,
                  borderBottomColor: palette.border,
                },
              ]}
            >
              <View style={[styles.ebooksIcon, { backgroundColor: palette.primarySoft }]}>
                <BookOpen size={18} color={palette.primary} strokeWidth={1.9} />
              </View>
              <View style={styles.ebooksBody}>
                <NativeText variant="bodyStrong">
                  {t('library.ebooks_title', 'Mes livres')}
                </NativeText>
                <NativeText variant="caption" tone="secondary" numberOfLines={1}>
                  {t('library.ebooks_desc', 'Lisez, progressez et exportez vos EPUB personnels')}
                </NativeText>
              </View>
              <ChevronRight size={18} color={palette.textTertiary} strokeWidth={2} />
            </Pressable>
          }
          ListEmptyComponent={
            <View style={styles.emptyWrap}>
              <NativeEmptyState
                icon={
                  segment === 'bookmarks' ? (
                    <Bookmark size={28} color={palette.textTertiary} strokeWidth={1.75} />
                  ) : (
                    <Highlighter size={28} color={palette.textTertiary} strokeWidth={1.75} />
                  )
                }
                title={
                  segment === 'bookmarks'
                    ? t('library.no_bookmarks_title', 'Votre pile de lecture est prête')
                    : t('library.no_highlights_title', 'Aucun passage surligné')
                }
                message={
                  segment === 'bookmarks'
                    ? t(
                        'library.no_bookmarks_warm',
                        'Touchez le signet sur un article pour le garder ici et le lire au calme.'
                      )
                    : t(
                        'library.no_highlights_warm',
                        'Surlignez une phrase qui vous touche en lisant pour la retrouver à tout moment.'
                      )
                }
              />
            </View>
          }
          ListFooterComponent={query.hasNextPage ? <NativeLoadingState inline /> : null}
          contentContainerStyle={{
            paddingBottom: isTabRoot ? 112 : Math.max(insets.bottom, 16) + 32,
          }}
        />
      )}
    </View>
  );
}

function BookmarkRow({ item, locale }: { item: BookmarkItem; locale: string }) {
  const open = () => {
    playHaptic('Selection');
    router.push({
      pathname: '/article/[slug]',
      params: { slug: item.articleSlug, publisherId: item.publisherId },
    });
  };

  return (
    <NativeEditorialCard
      variant="compact"
      title={item.articleTitle}
      author={
        item.author
          ? {
              id: item.author.id,
              name: item.author.name,
              username: item.author.username,
              logoUrl: item.author.logoUrl,
            }
          : null
      }
      publication={{
        name: item.publisherName,
        slug: item.publisherSlug,
      }}
      publicationPrefix={t('article.in_publication', 'dans')}
      readingTimeLabel={t('history.minutes', '{minutes} min', { minutes: item.readingTime })}
      publishedAtLabel={timeAgoCompact(item.bookmarkedAt || item.articleCreatedAt, { locale })}
      isPremium={item.isPremium}
      premiumLabel={t('article.premium', 'Premium')}
      onPress={open}
      recyclingKey={item.bookmarkId}
      accessibilityLabel={item.articleTitle}
    />
  );
}

function HighlightRow({ item, locale }: { item: MyHighlight; locale: string }) {
  const { palette } = useNativeTheme();
  const open = () => {
    playHaptic('Selection');
    router.push({
      pathname: '/article/[slug]',
      params: { slug: item.articleSlug, publisherId: item.publisherId },
    });
  };

  return (
    <View
      style={[
        styles.highlightRow,
        { backgroundColor: palette.background, borderBottomColor: palette.border },
      ]}
    >
      <Pressable
        onPress={open}
        accessibilityRole="button"
        accessibilityLabel={item.articleTitle}
        style={({ pressed }) => [styles.highlightPress, pressed ? { opacity: 0.78 } : null]}
      >
        <View style={styles.highlightByline}>
          <NativeAvatar
            user={{
              name: item.publisherName,
              username: item.publisherSlug,
              type: 'MEDIA',
            }}
            size="2xs"
            recyclingKey={item.id}
          />
          <NativeUserHandle
            user={{
              name: item.publisherName,
              username: item.publisherSlug,
              type: 'MEDIA',
            }}
            size="xs"
            handle="hidden"
            timestamp={
              <NativeTimestamp
                timestamp={item.createdAt}
                locale={locale}
                dot
                interactive={false}
                formatRelative={(value, now, loc) => timeAgoCompact(value, { locale: loc, now })}
              />
            }
          />
        </View>
        <NativeText variant="caption" tone="secondary" numberOfLines={1}>
          {item.articleTitle}
        </NativeText>
        <View style={[styles.quoteBar, { borderLeftColor: palette.primary }]}>
          <NativeText variant="editorialBody" numberOfLines={4}>
            « {item.text} »
          </NativeText>
        </View>
        {item.note ? (
          <View style={styles.noteRow}>
            <MessageSquare size={14} color={palette.primary} strokeWidth={1.9} />
            <NativeText variant="footnote" tone="brand" numberOfLines={2} style={styles.noteText}>
              {item.note}
            </NativeText>
          </View>
        ) : null}
      </Pressable>
      <View style={styles.rowActions}>
        <HighlightRowActions highlightId={item.id} isPublic={item.isPublic} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  tabsWrap: {
    flexShrink: 0,
  },
  stateWrap: {
    flex: 1,
    justifyContent: 'center',
    padding: 16,
  },
  emptyWrap: {
    paddingVertical: 48,
    paddingHorizontal: 16,
  },
  ebooksEntry: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  ebooksIcon: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  ebooksBody: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  highlightRow: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  highlightPress: {
    gap: 6,
  },
  highlightByline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minWidth: 0,
  },
  quoteBar: {
    borderLeftWidth: 2,
    paddingLeft: 12,
    paddingVertical: 2,
  },
  noteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  noteText: { flex: 1 },
  rowActions: {
    marginTop: 2,
  },
});

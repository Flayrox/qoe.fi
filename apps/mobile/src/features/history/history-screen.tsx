// =====================================================================
// 🕘 HistoryScreen — Historique de lecture (parité web /v1/me/reading-history)
// =====================================================================
// Sessions des 14 derniers jours, DÉJÀ dédupliquées par article côté Go
// (DISTINCT ON articleId, la plus récente, triée DESC, max 100) : le mobile
// n'a qu'à afficher. Tap sur une ligne → ouvre l'article correspondant.
// =====================================================================

import { useQuery } from '@tanstack/react-query';
import { FlashList } from '@shopify/flash-list';
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useMemo } from 'react';
import { Image, StyleSheet, View } from 'react-native';

import { CustomSubHeader } from '@/components/header/CustomSubHeader';
import {
  NativeBadge,
  NativeCard,
  NativeEmptyState,
  NativeErrorState,
  NativeLoadingState,
  NativeScreen,
  NativeText,
  useNativeTheme,
} from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { apiClient } from '@/lib/api';
import { formatDate } from '@qoe/formatters';
import { t } from '@/lib/i18n';
import type { ReadingHistoryItem } from '@qoe/sdk/mobile';

const HISTORY_DAYS = 14;

export function HistoryScreen() {
  const { palette } = useNativeTheme();

  const query = useQuery({
    queryKey: ['history'],
    queryFn: async () => {
      const res = await apiClient.getMyReadingHistory({ days: HISTORY_DAYS });
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
  });

  const sessions = useMemo(() => query.data?.sessions ?? [], [query.data]);

  return (
    <View style={styles.container}>
      <CustomSubHeader
        title={t('history.title', 'Historique')}
        subtitle={t('history.period', '14 derniers jours')}
      />

      <NativeScreen edges={['bottom']} contentContainerStyle={styles.safe}>
        {query.isPending ? (
          <NativeLoadingState label={t('common.loading', 'Chargement...')} />
        ) : query.isError ? (
          <NativeErrorState
            message={t('history.error', 'Impossible de charger l’historique')}
            onRetry={() => void query.refetch()}
            retryLabel={t('common.retry', 'Réessayer')}
          />
        ) : (
          <FlashList<ReadingHistoryItem>
            data={sessions}
            keyExtractor={(item) => item.id}
            renderItem={({ item }) => <HistoryRow item={item} />}
            refreshing={query.isRefetching}
            onRefresh={() => void query.refetch()}
            ListHeaderComponent={
              sessions.length > 0 ? (
                <NativeText variant="footnote" tone="secondary" style={styles.count}>
                  {t('history.articles_count', '{count} articles', {
                    count: sessions.length,
                  })}
                </NativeText>
              ) : null
            }
            ListEmptyComponent={
              <NativeEmptyState
                icon={
                  <SymbolView
                    name={{ ios: 'clock', android: 'history', web: 'history' }}
                    size={30}
                    tintColor={palette.textSecondary}
                  />
                }
                message={t('history.empty', 'Aucune lecture ces 14 derniers jours.')}
              />
            }
            contentContainerStyle={styles.content}
            ItemSeparatorComponent={() => <View style={styles.separator} />}
          />
        )}
      </NativeScreen>
    </View>
  );
}

function HistoryRow({ item }: { item: ReadingHistoryItem }) {
  const { palette } = useNativeTheme();
  const article = item.article;
  const open = () =>
    router.push({
      pathname: '/article/[slug]',
      params: {
        slug: article.slug,
        publisherId: article.publisher?.id ?? '',
      },
    });

  return (
    <NativeCard variant="outlined" padding="sm" onPress={open} accessibilityLabel={article.title}>
      <View style={styles.rowInner}>
        {article.imageUrl ? (
          <Image source={{ uri: article.imageUrl }} style={styles.thumb} />
        ) : (
          <View style={[styles.thumb, { backgroundColor: palette.backgroundElement }]} />
        )}
        <View style={styles.rowBody}>
          <NativeText variant="callout" numberOfLines={1}>
            {article.title}
          </NativeText>
          <NativeText variant="caption" tone="secondary" numberOfLines={1}>
            {article.publisher?.name ? `${article.publisher.name} · ` : ''}
            {t('history.minutes', '{minutes} min', {
              minutes: article.readingTime,
            })}
            {' · '}
            {formatDate(
              item.createdAt,
              { day: '2-digit', month: '2-digit', year: 'numeric' },
              'fr-FR'
            )}
          </NativeText>
          <View style={styles.badgesRow}>
            <NativeBadge label={item.source} tone="brand" />
            <NativeBadge label={item.status} tone="neutral" />
            <NativeText variant="caption" tone="secondary">
              {t('history.engagement', '{depth}% • {seconds}s', {
                depth: item.scrollDepth,
                seconds: item.dwellSeconds,
              })}
            </NativeText>
          </View>
        </View>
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
  count: {
    marginBottom: Spacing.two,
  },
  separator: { height: Spacing.two },
  rowInner: { flexDirection: 'row', gap: Spacing.three },
  thumb: {
    width: 80,
    height: 56,
    borderRadius: 8,
  },
  rowBody: { flex: 1, minWidth: 0, gap: Spacing.one },
  badgesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Spacing.two,
    marginTop: 2,
  },
});

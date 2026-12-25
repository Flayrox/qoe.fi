// =====================================================================
// 🕘 HistoryScreen — Historique de lecture (parité web /v1/me/reading-history)
// =====================================================================
// Sessions des 14 derniers jours, déjà dédupliquées par article côté Go.
// Rendu éditorial compact (`NativeEditorialCard variant="compact"`),
// horodatage `@qoe/formatters` à la locale active, 100 % Lucide.
// =====================================================================

import { FlashList } from '@shopify/flash-list';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { History } from 'lucide-react-native';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { timeAgoCompact } from '@qoe/formatters';
import { getI18n } from '@qoe/i18n/core';
import type { ReadingHistoryItem } from '@qoe/sdk/mobile';

import { CustomSubHeader } from '@/components/header/CustomSubHeader';
import {
  NativeBadge,
  NativeEditorialCard,
  NativeEmptyState,
  NativeErrorState,
  NativeLoadingState,
  NativeText,
  useNativeTheme,
} from '@/components/ui';
import { SUB_HEADER_OFFSET } from '@/features/settings/settings-ui';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

const HISTORY_DAYS = 14;

export function HistoryScreen() {
  const { palette } = useNativeTheme();
  const insets = useSafeAreaInsets();
  const locale = getI18n().locale || 'fr';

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
    <View style={[styles.container, { backgroundColor: palette.background }]}>
      <CustomSubHeader
        title={t('history.title', 'Historique')}
        subtitle={t('history.period', '14 derniers jours')}
      />

      <View style={[styles.body, { paddingTop: insets.top + SUB_HEADER_OFFSET }]}>
        {query.isPending ? (
          <View style={styles.stateWrap}>
            <NativeLoadingState label={t('common.loading', 'Chargement...')} />
          </View>
        ) : query.isError ? (
          <View style={styles.stateWrap}>
            <NativeErrorState
              message={t('history.error', 'Impossible de charger l’historique')}
              onRetry={() => void query.refetch()}
              retryLabel={t('common.retry', 'Réessayer')}
            />
          </View>
        ) : (
          <FlashList<ReadingHistoryItem>
            data={sessions}
            keyExtractor={(item) => item.id}
            renderItem={({ item }) => <HistoryRow item={item} locale={locale} />}
            refreshing={query.isRefetching}
            onRefresh={() => void query.refetch()}
            ListHeaderComponent={
              sessions.length > 0 ? (
                <View style={[styles.countBar, { borderBottomColor: palette.border }]}>
                  <NativeText variant="footnote" tone="secondary" tabularNums>
                    {t('history.articles_count', '{count} articles', {
                      count: sessions.length,
                    })}
                  </NativeText>
                </View>
              ) : null
            }
            ListEmptyComponent={
              <View style={styles.emptyWrap}>
                <NativeEmptyState
                  icon={<History size={30} color={palette.textTertiary} strokeWidth={1.75} />}
                  message={t('history.empty', 'Aucune lecture ces 14 derniers jours.')}
                />
              </View>
            }
            contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 16) + 32 }}
          />
        )}
      </View>
    </View>
  );
}

function HistoryRow({ item, locale }: { item: ReadingHistoryItem; locale: string }) {
  const { palette } = useNativeTheme();
  const article = item.article;
  const open = () => {
    playHaptic('Selection');
    router.push({
      pathname: '/article/[slug]',
      params: {
        slug: article.slug,
        publisherId: article.publisher?.id ?? '',
      },
    });
  };

  return (
    <View style={[styles.rowWrap, { borderBottomColor: palette.border }]}>
      <NativeEditorialCard
        variant="compact"
        title={article.title}
        coverUrl={article.imageUrl}
        publication={
          article.publisher ? { name: article.publisher.name, slug: article.publisher.slug } : null
        }
        readingTimeLabel={t('history.minutes', '{minutes} min', {
          minutes: article.readingTime,
        })}
        publishedAtLabel={timeAgoCompact(item.createdAt, { locale })}
        recyclingKey={item.id}
        onPress={open}
        accessibilityLabel={article.title}
        style={styles.cardNoBorder}
      />
      <View style={styles.badgesRow}>
        <NativeBadge label={item.source} tone="brand" size="sm" />
        <NativeBadge label={item.status} tone="neutral" size="sm" />
        <NativeText variant="caption" tone="secondary" tabularNums>
          {t('history.engagement', '{depth}% • {seconds}s', {
            depth: item.scrollDepth,
            seconds: item.dwellSeconds,
          })}
        </NativeText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  body: { flex: 1 },
  stateWrap: {
    flex: 1,
    justifyContent: 'center',
    padding: 16,
  },
  emptyWrap: {
    paddingVertical: 48,
    paddingHorizontal: 16,
  },
  countBar: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowWrap: {
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  cardNoBorder: {
    borderBottomWidth: 0,
    paddingBottom: 6,
  },
  badgesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
});

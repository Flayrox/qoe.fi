// =====================================================================
// 🔔 NotificationsScreen — Activité 100 % plein écran
// =====================================================================
// - Aucun split 50/50 (les Messages ont leur propre écran plein écran).
// - Header `CustomSubHeader` (`Activité` + bouton verre `CheckCheck` si
//   non-lus > 0) + 1 ligne fine de `NativeFilterChip`.
// - Groupement temporel natif (`Aujourd'hui`, `Hier`, `7 derniers jours`,
//   `Plus tôt`), mise à jour optimiste au tap / swipe / tout marquer lu.
// - `EdgeFadeView mode="blur" bottom={96}` et `paddingBottom: 112`.
// =====================================================================

import { useInfiniteQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { FlashList, type FlashListProps } from '@shopify/flash-list';
import { Bell, CheckCheck } from 'lucide-react-native';
import { useCallback, useMemo, useState, type ComponentType } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { EdgeFadeView } from 'react-native-edge-fade';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { notificationKeys, type NotificationResult } from '@qoe/sdk/mobile';

import { useDrawerHorizontalScrollProps } from '@/components/drawer/drawer-context';
import { CustomSubHeader } from '@/components/header/CustomSubHeader';
import { LiquidElasticButton } from '@/components/liquid-tab-bar/LiquidElasticButton';
import { useScrollCoordination } from '@/components/scroll/scroll-context';
import {
  NativeEmptyState,
  NativeErrorState,
  NativeFilterChip,
  NativeListSeparator,
  NativeLoadingState,
  NativeText,
  useNativeTheme,
} from '@/components/ui';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

import {
  flattenNotificationSections,
  groupNotificationsByDate,
  type NotificationListItem,
} from './notification-groups';
import { NotificationItem } from './notification-item';

type NotificationFilter = '' | 'mentions' | 'replies' | 'likes' | 'collaborations';

const AnimatedFlashList = Animated.createAnimatedComponent(
  FlashList as ComponentType<FlashListProps<NotificationListItem>>
);

const FILTERS: readonly { key: NotificationFilter; labelKey: string; label: string }[] = [
  { key: '', labelKey: 'notif.filter_all', label: 'Toutes' },
  { key: 'mentions', labelKey: 'notif.filter_mentions', label: 'Mentions' },
  { key: 'replies', labelKey: 'notif.filter_replies', label: 'Réponses' },
  { key: 'likes', labelKey: 'notif.filter_likes', label: 'J’aime' },
  { key: 'collaborations', labelKey: 'notif.filter_collaborations', label: 'Collaborations' },
];

type NotificationPages = InfiniteData<NotificationResult, number>;

export function NotificationsScreen() {
  const { palette } = useNativeTheme();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { onScrollHandler } = useScrollCoordination();
  const horizontalScrollProps = useDrawerHorizontalScrollProps();
  const [filter, setFilter] = useState<NotificationFilter>('');

  const {
    data,
    isPending,
    isError,
    isRefetching,
    refetch,
    fetchNextPage,
    hasNextPage,
    isFetching,
  } = useInfiniteQuery({
    queryKey: notificationKeys.list(filter),
    queryFn: async ({ pageParam }: { pageParam: number }) => {
      const res = await apiClient.getNotifications({
        ...(filter ? { filter } : {}),
        cursor: pageParam ?? 0,
        limit: 30,
      });
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
    initialPageParam: 0 as number,
    getNextPageParam: (lastPage) => {
      if (!lastPage.nextCursor) return undefined;
      const next = Number(lastPage.nextCursor);
      return Number.isFinite(next) ? next : undefined;
    },
  });

  const items = useMemo(() => data?.pages.flatMap((p) => p.notifications) ?? [], [data]);
  const unreadIds = useMemo(() => items.filter((n) => !n.isRead).map((n) => n.id), [items]);
  const unreadCount = unreadIds.length;

  const listData = useMemo<NotificationListItem[]>(() => {
    const sections = groupNotificationsByDate(items);
    return flattenNotificationSections(sections);
  }, [items]);

  const markIdsReadOptimistically = useCallback(
    async (ids: string[]) => {
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      const queryKey = notificationKeys.list(filter);
      const previous = queryClient.getQueryData<NotificationPages>(queryKey);

      queryClient.setQueryData<NotificationPages>(queryKey, (old) => {
        if (!old) return old;
        return {
          ...old,
          pages: old.pages.map((page) => ({
            ...page,
            notifications: page.notifications.map((n) =>
              idSet.has(n.id) ? { ...n, isRead: true } : n
            ),
          })),
        };
      });

      try {
        const res = await apiClient.markNotificationsRead(ids);
        if (!res.ok) {
          queryClient.setQueryData(queryKey, previous);
          return;
        }
        void queryClient.invalidateQueries({ queryKey: notificationKeys.unreadCount() });
      } catch {
        queryClient.setQueryData(queryKey, previous);
      }
    },
    [filter, queryClient]
  );

  const handleMarkOneRead = useCallback(
    (id: string) => {
      void markIdsReadOptimistically([id]);
    },
    [markIdsReadOptimistically]
  );

  const handleMarkAllRead = useCallback(async () => {
    if (unreadIds.length === 0) return;
    playHaptic('Success');
    await markIdsReadOptimistically(unreadIds);
    void queryClient.invalidateQueries({ queryKey: notificationKeys.all });
  }, [unreadIds, markIdsReadOptimistically, queryClient]);

  const onEndReached = useCallback(() => {
    if (hasNextPage && !isFetching) void fetchNextPage();
  }, [hasNextPage, isFetching, fetchNextPage]);

  const headerBottom = insets.top + 56;
  const topFadeDepth = headerBottom + 44;

  return (
    <View style={[styles.container, { backgroundColor: palette.background }]}>
      {/* ─── Header flottant verre liquide (Activité + Tout marquer lu) ─── */}
      <CustomSubHeader
        title={t('notif.title', 'Activité')}
        hideBackButton
        rightComponent={
          unreadCount > 0 ? (
            <LiquidElasticButton
              size={42}
              borderRadius={21}
              onPress={() => void handleMarkAllRead()}
              accessibilityLabel={t('notif.mark_all', 'Tout marquer lu')}
              icon={<CheckCheck size={20} color={palette.primary} strokeWidth={2.2} />}
            />
          ) : undefined
        }
      />

      {/* ─── Rangée unique fine de NativeFilterChip ─── */}
      <View
        style={[
          styles.filtersWrap,
          {
            top: headerBottom,
            backgroundColor: palette.background,
            borderBottomColor: palette.border,
          },
        ]}
      >
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filtersRow}
          {...horizontalScrollProps}
        >
          {FILTERS.map((item) => {
            const active = filter === item.key;
            const label = t(item.labelKey, item.label);
            return (
              <NativeFilterChip
                key={item.key || 'all'}
                label={label}
                selected={active}
                tone="monochrome"
                onPress={() => {
                  if (filter === item.key) return;
                  playHaptic('Selection');
                  setFilter(item.key);
                }}
                accessibilityLabel={label}
              />
            );
          })}
        </ScrollView>
      </View>

      {/* ─── Liste plein écran sans flou bas permanent (le verre de la tab bar réfracte net) ─── */}
      <EdgeFadeView
        mode="blur"
        top={topFadeDepth}
        bottom={0}
        blurRadius={18}
        curve={{ type: 'stops', values: [1, 0.7, 0.38, 0.14, 0.04, 0] }}
        style={styles.container}
      >
        {isPending ? (
          <View style={[styles.stateWrap, { paddingTop: topFadeDepth + 16 }]}>
            <NativeLoadingState label={t('common.loading', 'Chargement...')} />
          </View>
        ) : isError ? (
          <View style={[styles.stateWrap, { paddingTop: topFadeDepth + 16 }]}>
            <NativeErrorState
              message={t('notif.error', 'Impossible de charger les notifications')}
              onRetry={() => void refetch()}
              retryLabel={t('common.retry', 'Réessayer')}
            />
          </View>
        ) : (
          <AnimatedFlashList
            data={listData}
            onScroll={onScrollHandler}
            scrollEventThrottle={16}
            keyExtractor={(entry) => entry.id}
            getItemType={(entry) => entry.kind}
            renderItem={({ item, index }) => {
              if (item.kind === 'header') {
                return (
                  <View style={styles.sectionHeader}>
                    <NativeText variant="footnoteStrong" tone="secondary">
                      {t(item.titleKey, item.defaultTitle)}
                    </NativeText>
                  </View>
                );
              }
              const nextEntry = listData[index + 1];
              const showSeparator = nextEntry?.kind === 'item';
              return (
                <View>
                  <NotificationItem
                    notification={item.notification}
                    onMarkRead={handleMarkOneRead}
                  />
                  {showSeparator ? <NativeListSeparator inset={76} /> : null}
                </View>
              );
            }}
            onEndReached={onEndReached}
            onEndReachedThreshold={0.4}
            refreshing={isRefetching}
            onRefresh={() => void refetch()}
            contentContainerStyle={[styles.listContent, { paddingTop: topFadeDepth + 4 }]}
            ListEmptyComponent={
              <NativeEmptyState
                icon={<Bell size={32} color={palette.textSecondary} strokeWidth={1.75} />}
                message={t('notif.empty', 'Aucune notification pour le moment.')}
              />
            }
            ListFooterComponent={hasNextPage ? <NativeLoadingState inline /> : null}
          />
        )}
      </EdgeFadeView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  filtersWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 90,
    paddingTop: 2,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  filtersRow: {
    paddingHorizontal: 16,
    gap: 8,
    alignItems: 'center',
  },
  stateWrap: {
    flex: 1,
    justifyContent: 'center',
  },
  listContent: {
    flexGrow: 1,
    paddingBottom: 112,
  },
  sectionHeader: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 6,
  },
});

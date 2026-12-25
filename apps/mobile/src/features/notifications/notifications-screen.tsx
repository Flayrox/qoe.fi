// =====================================================================
// 🔔 NotificationsScreen — Centre d'Activité (Notifications 50% + Messages 50%)
// =====================================================================

import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { FlashList } from '@shopify/flash-list';
import { SymbolView } from 'expo-symbols';
import { useCallback, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { CustomSubHeader } from '@/components/header/CustomSubHeader';
import { LiquidElasticButton } from '@/components/liquid-tab-bar/LiquidElasticButton';
import {
  NativeDivider,
  NativeEmptyState,
  NativeErrorState,
  NativeListSeparator,
  NativeLoadingState,
  NativeScreen,
  NativeText,
  useNativeTheme,
} from '@/components/ui';
import { ConversationList } from '@/features/messages/conversation-list';
import { NotificationItem } from '@/features/notifications/notification-item';
import { apiClient } from '@/lib/api';
import { t } from '@/lib/i18n';
import { notificationKeys } from '@qoe/sdk/mobile';

export function NotificationsScreen() {
  const { palette } = useNativeTheme();
  const queryClient = useQueryClient();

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
    queryKey: notificationKeys.list(),
    queryFn: async ({ pageParam }: { pageParam: number }) => {
      const res = await apiClient.getNotifications({ cursor: pageParam ?? 0, limit: 30 });
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
    initialPageParam: 0 as number,
    getNextPageParam: (lastPage, allPages) =>
      lastPage.nextCursor ? allPages.length * 30 : undefined,
  });

  const items = useMemo(() => data?.pages.flatMap((p) => p.notifications) ?? [], [data]);

  const markAllRead = async () => {
    const ids = items.filter((n) => !n.isRead).map((n) => n.id);
    if (ids.length === 0) return;
    await apiClient.markNotificationsRead(ids);
    await queryClient.invalidateQueries({ queryKey: notificationKeys.all });
  };

  const onEndReached = useCallback(() => {
    if (hasNextPage && !isFetching) void fetchNextPage();
  }, [hasNextPage, isFetching, fetchNextPage]);

  return (
    <View style={[styles.container, { backgroundColor: palette.background }]}>
      {/* ─── Header signature flottant (verre liquide) ─── */}
      <CustomSubHeader
        title={t('notif.title', 'Notifications')}
        rightComponent={
          items.some((n) => !n.isRead) ? (
            <LiquidElasticButton
              size={42}
              borderRadius={21}
              onPress={() => void markAllRead()}
              accessibilityLabel={t('notif.mark_all', 'Tout marquer lu')}
              icon={
                <SymbolView
                  name={{ ios: 'checkmark.circle', android: 'done_all', web: 'done_all' }}
                  size={20}
                  tintColor={palette.primary}
                  weight="semibold"
                />
              }
            />
          ) : undefined
        }
      />

      <NativeScreen edges={['bottom']} contentContainerStyle={styles.safe}>
        {/* SECTION 1 (50% HAUT) : NOTIFICATIONS */}
        <View style={styles.halfSection}>
          {isPending ? (
            <NativeLoadingState label={t('common.loading', 'Chargement...')} />
          ) : isError ? (
            <NativeErrorState
              message={t('notif.error', 'Impossible de charger les notifications')}
              onRetry={() => void refetch()}
              retryLabel={t('common.retry', 'Réessayer')}
            />
          ) : (
            <FlashList
              data={items}
              keyExtractor={(n) => n.id}
              renderItem={({ item }) => <NotificationItem notification={item} />}
              onEndReached={onEndReached}
              onEndReachedThreshold={0.4}
              refreshing={isRefetching}
              onRefresh={() => void refetch()}
              ListEmptyComponent={
                <NativeEmptyState
                  icon={
                    <SymbolView
                      name={{
                        ios: 'bell',
                        android: 'notifications_none',
                        web: 'notifications_none',
                      }}
                      size={32}
                      tintColor={palette.textSecondary}
                      weight="regular"
                    />
                  }
                  message={t('notif.empty', 'Aucune notification pour le moment.')}
                />
              }
              ListFooterComponent={hasNextPage ? <NativeLoadingState inline /> : null}
              ItemSeparatorComponent={() => <NativeListSeparator />}
            />
          )}
        </View>

        <NativeDivider style={styles.sectionDivider} />

        {/* SECTION 2 (50% BAS) : MESSAGES DIRECTS (DMs) */}
        <View style={styles.halfSection}>
          <View style={styles.messagesHeader}>
            <NativeText variant="heading">{t('messages.title', 'Messages')}</NativeText>
          </View>
          <ConversationList />
        </View>
      </NativeScreen>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safe: { flex: 1, paddingTop: 105 },
  halfSection: {
    flex: 1,
  },
  sectionDivider: {
    height: 1,
    opacity: 0.6,
  },
  messagesHeader: {
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
});

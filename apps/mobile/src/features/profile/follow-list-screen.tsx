// =====================================================================
// 👥 FollowListScreen — Abonnés / Abonnements unifié (100 % Lucide)
// =====================================================================
// Branché sur GET /v1/users/{username}/followers et /following (paginés),
// optimiste + playHaptic('Medium'), NativeStickyTabs, NativeAvatar et
// NativeUserHandle (aucun double badge certifié, 100 % Lucide).
// =====================================================================

import { userKeys, type FollowActor } from '@qoe/sdk/mobile';
import { FlashList } from '@shopify/flash-list';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Users } from 'lucide-react-native';
import { useCallback, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { EdgeFadeView } from 'react-native-edge-fade';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CustomSubHeader } from '@/components/header/CustomSubHeader';
import {
  NativeAvatar,
  NativeButton,
  NativeEmptyState,
  NativeErrorState,
  NativeListRow,
  NativeListSeparator,
  NativeLoadingState,
  NativeStickyTabs,
  NativeUserHandle,
  Toast,
  useNativeTheme,
} from '@/components/ui';
import { useMe } from '@/hooks/use-me';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

export type FollowTab = 'followers' | 'following';

export function FollowListScreen({ username, tab }: { username: string; tab: FollowTab }) {
  const { palette } = useNativeTheme();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { data: me } = useMe();
  const [active, setActive] = useState<FollowTab>(tab);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [optimisticFollow, setOptimisticFollow] = useState<Record<string, boolean>>({});

  const topInset = insets.top + 56;
  const bottomInset = Math.max(insets.bottom, 16);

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
    queryKey: [...userKeys.all, 'follow', active, username],
    queryFn: async ({ pageParam }: { pageParam: number }) => {
      const params = { cursor: pageParam ?? 0, limit: 30 };
      const res =
        active === 'followers'
          ? await apiClient.getUserFollowers(username, params)
          : await apiClient.getUserFollowing(username, params);
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
    initialPageParam: 0 as number,
    getNextPageParam: (lastPage, allPages) =>
      lastPage.nextCursor ? allPages.length * 30 : undefined,
  });

  const items = useMemo(() => data?.pages.flatMap((p) => p.items) ?? [], [data]);

  const onEndReached = useCallback(() => {
    if (hasNextPage && !isFetching) void fetchNextPage();
  }, [hasNextPage, isFetching, fetchNextPage]);

  const toggleFollow = async (actor: FollowActor) => {
    if (busyId || !actor.publisherId) return;
    const current = optimisticFollow[actor.id] ?? Boolean(actor.viewerFollows);
    const next = !current;

    playHaptic('Medium');
    setOptimisticFollow((prev) => ({ ...prev, [actor.id]: next }));
    setBusyId(actor.id);

    try {
      const res = await apiClient.toggleFollowUser(actor.publisherId);
      if (res.ok) {
        setOptimisticFollow((prev) => ({ ...prev, [actor.id]: res.data.following }));
        await queryClient.invalidateQueries({ queryKey: userKeys.all });
      } else {
        setOptimisticFollow((prev) => ({ ...prev, [actor.id]: current }));
        playHaptic('Error');
        Toast.show(res.error, 'error');
      }
    } catch {
      setOptimisticFollow((prev) => ({ ...prev, [actor.id]: current }));
      playHaptic('Error');
      Toast.show(t('profile.follow_error', 'Impossible de mettre à jour l’abonnement'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: palette.background }]}>
      <CustomSubHeader title={`@${username.replace(/^@/, '')}`} />

      <View style={[styles.tabsWrap, { paddingTop: topInset }]}>
        <NativeStickyTabs
          items={[
            { key: 'followers', label: t('profile.followers', 'Abonnés') },
            { key: 'following', label: t('profile.following_tab', 'Abonnements') },
          ]}
          value={active}
          onChange={(next) => {
            if (next === active) return;
            playHaptic('Selection');
            setActive(next);
          }}
          scrollable={false}
        />
      </View>

      <EdgeFadeView mode="blur" bottom={bottomInset} blurRadius={16} style={styles.listWrap}>
        {isPending ? (
          <View style={styles.stateWrap}>
            <NativeLoadingState label={t('common.loading', 'Chargement...')} />
          </View>
        ) : isError ? (
          <View style={styles.stateWrap}>
            <NativeErrorState
              message={t('follow.error', 'Impossible de charger cette liste')}
              onRetry={() => void refetch()}
              retryLabel={t('common.retry', 'Réessayer')}
            />
          </View>
        ) : (
          <FlashList
            data={items}
            keyExtractor={(a) => a.id}
            renderItem={({ item }) => (
              <FollowRow
                actor={item}
                isOwn={me?.id === item.id}
                isFollowing={optimisticFollow[item.id] ?? Boolean(item.viewerFollows)}
                busy={busyId === item.id}
                onFollow={() => void toggleFollow(item)}
              />
            )}
            onEndReached={onEndReached}
            onEndReachedThreshold={0.4}
            refreshing={isRefetching}
            onRefresh={() => void refetch()}
            contentContainerStyle={{ paddingBottom: bottomInset + 16 }}
            ListEmptyComponent={
              <NativeEmptyState
                icon={<Users size={30} color={palette.textSecondary} strokeWidth={1.75} />}
                message={
                  active === 'followers'
                    ? t('follow.no_followers', 'Aucun abonné pour le moment.')
                    : t('follow.no_following', 'Ne suit personne pour le moment.')
                }
              />
            }
            ListFooterComponent={hasNextPage ? <NativeLoadingState inline /> : null}
            ItemSeparatorComponent={() => <NativeListSeparator inset={72} />}
          />
        )}
      </EdgeFadeView>
    </View>
  );
}

function FollowRow({
  actor,
  isOwn,
  isFollowing,
  busy,
  onFollow,
}: {
  actor: FollowActor;
  isOwn: boolean;
  isFollowing: boolean;
  busy: boolean;
  onFollow: () => void;
}) {
  const openProfile = () => {
    if (!actor.username) return;
    playHaptic('Light');
    router.push({
      pathname: '/user/[username]',
      params: { username: actor.username },
    });
  };

  return (
    <NativeListRow
      label={actor.name || actor.username || '?'}
      titleNode={
        <NativeUserHandle
          user={{
            id: actor.id,
            name: actor.name,
            username: actor.username,
            isCertified: actor.isCertified,
          }}
          size="sm"
          handle="below"
          numberOfLines={1}
        />
      }
      leading={
        <NativeAvatar
          user={{
            id: actor.id,
            name: actor.name,
            username: actor.username,
            logoUrl: actor.logoUrl,
          }}
          size="feed"
        />
      }
      onPress={openProfile}
      showChevron={false}
      right={
        !isOwn ? (
          <NativeButton
            label={isFollowing ? t('profile.following', 'Suivi') : t('profile.follow', 'Suivre')}
            onPress={onFollow}
            loading={busy}
            variant={isFollowing ? 'secondary' : 'primary'}
            size="sm"
          />
        ) : undefined
      }
    />
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  tabsWrap: {
    zIndex: 10,
  },
  listWrap: {
    flex: 1,
  },
  stateWrap: {
    flex: 1,
    justifyContent: 'center',
    padding: 24,
  },
});

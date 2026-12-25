// =====================================================================
// 👥 FollowListScreen — Abonnés / Abonnements d'un profil (mobile)
// =====================================================================
// Port des onglets Followers/Following de Bluesky réunis. Branché sur
// GET /v1/users/{username}/followers et /following (paginés), avec état
// follow du viewer (`viewerFollows`) pour le bouton Suivre.
// =====================================================================

import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { FlashList } from '@shopify/flash-list';
import { SymbolView } from 'expo-symbols';
import { useCallback, useMemo, useState } from 'react';
import { View } from 'react-native';

import { CustomSubHeader } from '@/components/header/CustomSubHeader';
import {
  NativeAvatar,
  NativeButton,
  NativeEmptyState,
  NativeErrorState,
  NativeListRow,
  NativeListSeparator,
  NativeLoadingState,
  NativeScreen,
  NativeSegmentedControl,
  NativeUserHandle,
  useNativeTheme,
} from '@/components/ui';
import { useMe } from '@/hooks/use-me';
import { apiClient } from '@/lib/api';
import { t } from '@/lib/i18n';
import { userKeys, type FollowActor } from '@qoe/sdk/mobile';

export type FollowTab = 'followers' | 'following';

export function FollowListScreen({ username, tab }: { username: string; tab: FollowTab }) {
  const { palette } = useNativeTheme();
  const queryClient = useQueryClient();
  const { data: me } = useMe();
  const [active, setActive] = useState<FollowTab>(tab);
  const [busyId, setBusyId] = useState<string | null>(null);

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
    setBusyId(actor.id);
    try {
      // Le follow cible la publication : `publisherId` est fourni par
      // l'API Go (POST /v1/users/{publisherId}/follow).
      const res = await apiClient.toggleFollowUser(actor.publisherId);
      if (res.ok) {
        await queryClient.invalidateQueries({ queryKey: userKeys.all });
      }
    } finally {
      setBusyId(null);
    }
  };

  const tabsHeader = (
    <NativeSegmentedControl
      options={[
        { key: 'followers', label: t('profile.followers', 'Abonnés') },
        { key: 'following', label: t('profile.following_tab', 'Abonnements') },
      ]}
      value={active}
      onChange={setActive}
    />
  );

  return (
    <View style={{ flex: 1, backgroundColor: palette.background }}>
      <CustomSubHeader centerComponent={tabsHeader} />

      <NativeScreen edges={['bottom']} contentContainerStyle={{ flex: 1, paddingTop: 105 }}>
        {isPending ? (
          <NativeLoadingState label={t('common.loading', 'Chargement...')} />
        ) : isError ? (
          <NativeErrorState
            message={t('follow.error', 'Impossible de charger cette liste')}
            onRetry={() => void refetch()}
            retryLabel={t('common.retry', 'Réessayer')}
          />
        ) : (
          <FlashList
            data={items}
            keyExtractor={(a) => a.id}
            renderItem={({ item }) => (
              <FollowRow
                actor={item}
                isOwn={me?.id === item.id}
                busy={busyId === item.id}
                onFollow={() => void toggleFollow(item)}
              />
            )}
            onEndReached={onEndReached}
            onEndReachedThreshold={0.4}
            refreshing={isRefetching}
            onRefresh={() => void refetch()}
            ListEmptyComponent={
              <NativeEmptyState
                icon={
                  <SymbolView
                    name={{ ios: 'person.2', android: 'people', web: 'people' }}
                    size={32}
                    tintColor={palette.textSecondary}
                    weight="regular"
                  />
                }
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
      </NativeScreen>
    </View>
  );
}

function FollowRow({
  actor,
  isOwn,
  busy,
  onFollow,
}: {
  actor: FollowActor;
  isOwn: boolean;
  busy: boolean;
  onFollow: () => void;
}) {
  const openProfile = () => {
    if (!actor.username) return;
    void import('expo-router').then(({ router }) =>
      router.push({
        pathname: '/user/[username]',
        params: { username: actor.username as string },
      })
    );
  };

  return (
    <NativeListRow
      label={actor.name || actor.username || '?'}
      titleNode={
        <NativeUserHandle
          user={{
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
          user={{ name: actor.name, username: actor.username, logoUrl: actor.logoUrl }}
          size="sm"
        />
      }
      onPress={openProfile}
      showChevron={false}
      right={
        !isOwn ? (
          <NativeButton
            label={
              actor.viewerFollows ? t('profile.following', 'Suivi') : t('profile.follow', 'Suivre')
            }
            onPress={onFollow}
            loading={busy}
            variant={actor.viewerFollows ? 'secondary' : 'primary'}
            size="sm"
          />
        ) : undefined
      }
    />
  );
}

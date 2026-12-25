// =====================================================================
// 👥 EngagementScreen — Liste des likes / reposts / citations d'un post
// =====================================================================
// Routes : /post/{id}/likes, /post/{id}/reposts, /post/{id}/quotes.
// Unifié sur NativeAvatar + NativeUserHandle (0 double badge certifié),
// useNativeTheme(), séparation hairline bord-à-bord et safe-area dynamique.
// =====================================================================

import { feedKeys, type EngagementUser, type FeedPost } from '@qoe/sdk/mobile';
import { FlashList } from '@shopify/flash-list';
import { useInfiniteQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Heart, Quote, Repeat2 } from 'lucide-react-native';
import { useCallback, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { EdgeFadeView } from 'react-native-edge-fade';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CustomSubHeader } from '@/components/header/CustomSubHeader';
import { normalizeThought } from '@/components/thought/normalize';
import { ThoughtCard } from '@/components/thought/thought-card';
import {
  NativeAvatar,
  NativeEmptyState,
  NativeErrorState,
  NativeListRow,
  NativeListSeparator,
  NativeLoadingState,
  NativeUserHandle,
  useNativeTheme,
} from '@/components/ui';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

export type EngagementKind = 'likes' | 'reposts' | 'quotes';

type EngagementRow =
  | { kind: 'user'; id: string; user: EngagementUser }
  | { kind: 'quote'; id: string; post: FeedPost };

function resolveEngagementTitle(kind: EngagementKind): string {
  switch (kind) {
    case 'likes':
      return t('engagement.title_likes', 'J’aime');
    case 'reposts':
      return t('engagement.title_reposts', 'Reposts');
    case 'quotes':
      return t('engagement.title_quotes', 'Citations');
  }
}

function resolveEngagementEmpty(kind: EngagementKind): string {
  switch (kind) {
    case 'likes':
      return t('engagement.empty_likes', 'Personne n’a aimé cette pensée pour l’instant.');
    case 'reposts':
      return t('engagement.empty_reposts', 'Personne n’a reposté cette pensée pour l’instant.');
    case 'quotes':
      return t('engagement.empty_quotes', 'Aucune citation de cette pensée pour l’instant.');
  }
}

export function EngagementScreen({ postId, kind }: { postId: string; kind: EngagementKind }) {
  const { palette } = useNativeTheme();
  const insets = useSafeAreaInsets();
  const topInset = insets.top + 56;
  const bottomInset = Math.max(insets.bottom, 16);

  const isQuotes = kind === 'quotes';

  const usersQuery = useInfiniteQuery({
    queryKey: [...feedKeys.all, 'engagement', kind, postId],
    queryFn: async ({ pageParam }: { pageParam: number }) => {
      const params = { cursor: pageParam ?? 0, limit: 30 };
      const res =
        kind === 'likes'
          ? await apiClient.getPostLikes(postId, params)
          : await apiClient.getPostReposts(postId, params);
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
    initialPageParam: 0 as number,
    getNextPageParam: (lastPage, allPages) =>
      lastPage.nextCursor ? allPages.length * 30 : undefined,
    enabled: !isQuotes,
  });

  const quotesQuery = useInfiniteQuery({
    queryKey: [...feedKeys.all, 'engagement', 'quotes', postId],
    queryFn: async ({ pageParam }: { pageParam: number }) => {
      const res = await apiClient.getPostQuotes(postId, { cursor: pageParam ?? 0, limit: 30 });
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
    initialPageParam: 0 as number,
    getNextPageParam: (lastPage, allPages) =>
      lastPage.nextCursor ? allPages.length * 30 : undefined,
    enabled: isQuotes,
  });

  const rows = useMemo<EngagementRow[]>(() => {
    if (isQuotes) {
      return (quotesQuery.data?.pages.flatMap((page) => page.items ?? []) ?? []).map((post) => ({
        kind: 'quote' as const,
        id: post.id,
        post,
      }));
    }
    return (usersQuery.data?.pages.flatMap((page) => page.items ?? []) ?? []).map((user) => ({
      kind: 'user' as const,
      id: user.id,
      user,
    }));
  }, [isQuotes, quotesQuery.data, usersQuery.data]);

  const activeQuery = isQuotes ? quotesQuery : usersQuery;

  const onEndReached = useCallback(() => {
    if (activeQuery.hasNextPage && !activeQuery.isFetching) {
      void activeQuery.fetchNextPage();
    }
  }, [activeQuery]);

  const EmptyIcon = kind === 'likes' ? Heart : kind === 'reposts' ? Repeat2 : Quote;

  return (
    <View style={[styles.container, { backgroundColor: palette.background }]}>
      <CustomSubHeader title={resolveEngagementTitle(kind)} />

      <EdgeFadeView
        mode="blur"
        top={topInset}
        bottom={bottomInset}
        blurRadius={16}
        style={styles.listWrap}
      >
        {activeQuery.isPending ? (
          <View style={[styles.stateWrap, { paddingTop: topInset }]}>
            <NativeLoadingState label={t('common.loading', 'Chargement...')} />
          </View>
        ) : activeQuery.isError ? (
          <View style={[styles.stateWrap, { paddingTop: topInset }]}>
            <NativeErrorState
              message={t('engagement.error', 'Impossible de charger cette liste')}
              onRetry={() => void activeQuery.refetch()}
              retryLabel={t('common.retry', 'Réessayer')}
            />
          </View>
        ) : (
          <FlashList<EngagementRow>
            data={rows}
            keyExtractor={(item) => `${item.kind}:${item.id}`}
            getItemType={(item) => item.kind}
            renderItem={({ item }) =>
              item.kind === 'quote' ? (
                <ThoughtCard thought={normalizeThought(item.post)} />
              ) : (
                <EngagementUserRow user={item.user} />
              )
            }
            onEndReached={onEndReached}
            onEndReachedThreshold={0.4}
            refreshing={activeQuery.isRefetching}
            onRefresh={() => void activeQuery.refetch()}
            contentContainerStyle={{ paddingTop: topInset, paddingBottom: bottomInset + 16 }}
            ListEmptyComponent={
              <NativeEmptyState
                icon={<EmptyIcon size={30} color={palette.textSecondary} strokeWidth={1.75} />}
                message={resolveEngagementEmpty(kind)}
              />
            }
            ListFooterComponent={activeQuery.hasNextPage ? <NativeLoadingState inline /> : null}
            ItemSeparatorComponent={() => (isQuotes ? null : <NativeListSeparator inset={72} />)}
          />
        )}
      </EdgeFadeView>
    </View>
  );
}

function EngagementUserRow({ user }: { user: EngagementUser }) {
  const openProfile = () => {
    const username = user.username || user.id;
    if (!username) return;
    playHaptic('Light');
    router.push({ pathname: '/user/[username]', params: { username } });
  };

  return (
    <NativeListRow
      label={user.name || user.username || '?'}
      titleNode={
        <NativeUserHandle
          user={{
            id: user.id,
            name: user.name,
            username: user.username,
            isCertified: user.isCertified,
          }}
          size="sm"
          handle="below"
          numberOfLines={1}
        />
      }
      leading={
        <NativeAvatar
          user={{ id: user.id, name: user.name, username: user.username, logoUrl: user.logoUrl }}
          size="feed"
        />
      }
      onPress={openProfile}
    />
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  listWrap: { flex: 1 },
  stateWrap: {
    flex: 1,
    justifyContent: 'center',
    padding: 24,
  },
});

// =====================================================================
// 👥 EngagementScreen — Liste des likes / reposts / citations d'un post
//    (port de .reference/bluesky/src/view/screens/PostLikedBy.tsx +
//    PostRepostedBy.tsx + PostQuotes.tsx, réunis en un écran paramétré)
// =====================================================================
// Routes : /post/{id}/likes, /post/{id}/reposts, /post/{id}/quotes.
//  - likes/reposts  : liste d'utilisateurs (avatar + nom + @handle)
//  - quotes         : liste de FeedPost complets (cartes de pensée)
// Branché sur les vrais endpoints Go (août 2026).
// =====================================================================

import { useInfiniteQuery } from '@tanstack/react-query';
import { FlashList } from '@shopify/flash-list';
import { useCallback, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { CustomSubHeader } from '@/components/header/CustomSubHeader';
import {
  Avatar,
  NativeEmptyState,
  NativeErrorState,
  NativeListRow,
  NativeListSeparator,
  NativeLoadingState,
  NativeScreen,
} from '@/components/ui';
import { normalizeThought } from '@/components/thought/normalize';
import { ThoughtCard } from '@/components/thought/thought-card';
import { apiClient } from '@/lib/api';
import { t } from '@/lib/i18n';
import { feedKeys, type EngagementUser } from '@qoe/sdk/mobile';

export type EngagementKind = 'likes' | 'reposts' | 'quotes';

const TITLES: Record<EngagementKind, { title: string; empty: string }> = {
  likes: { title: 'J’aime', empty: 'Personne n’a aimé cette pensée pour l’instant.' },
  reposts: { title: 'Reposts', empty: 'Personne n’a reposté cette pensée pour l’instant.' },
  quotes: { title: 'Citations', empty: 'Aucune citation de cette pensée pour l’instant.' },
};

export function EngagementScreen({ postId, kind }: { postId: string; kind: EngagementKind }) {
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
    queryKey: [...feedKeys.all, 'engagement', kind, postId],
    queryFn: async ({ pageParam }: { pageParam: number }) => {
      const params = { cursor: pageParam ?? 0, limit: 30 };
      if (kind === 'likes') {
        const res = await apiClient.getPostLikes(postId, params);
        if (!res.ok) throw new Error(res.error);
        return res.data;
      }
      if (kind === 'reposts') {
        const res = await apiClient.getPostReposts(postId, params);
        if (!res.ok) throw new Error(res.error);
        return res.data;
      }
      const res = await apiClient.getPostQuotes(postId, params);
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
    initialPageParam: 0 as number,
    getNextPageParam: (lastPage, allPages) =>
      lastPage.nextCursor ? allPages.length * 30 : undefined,
  });

  const isQuotes = kind === 'quotes';
  // Les pages sont soit EngagementPage soit QuotesPage selon le kind — on les
  // traite via un cast (le rendu distingue les deux formes par `isQuotes`).
  const items = useMemo(
    () => data?.pages.flatMap((p) => (p as { items: { id: string }[] }).items) ?? [],
    [data]
  );
  const listData = items as unknown as { id: string }[];

  const onEndReached = useCallback(() => {
    if (hasNextPage && !isFetching) void fetchNextPage();
  }, [hasNextPage, isFetching, fetchNextPage]);

  return (
    <View style={styles.container}>
      <CustomSubHeader title={t('engagement.title', TITLES[kind].title)} />

      <NativeScreen edges={['bottom']} contentContainerStyle={styles.safe}>
        {isPending ? (
          <NativeLoadingState label={t('common.loading', 'Chargement...')} />
        ) : isError ? (
          <NativeErrorState
            message={t('engagement.error', 'Impossible de charger cette liste')}
            onRetry={() => void refetch()}
            retryLabel={t('common.retry', 'Réessayer')}
          />
        ) : (
          <FlashList
            data={listData}
            keyExtractor={(item) => item.id}
            renderItem={({ item }) =>
              isQuotes ? (
                <ThoughtCard thought={normalizeThought(item as never)} />
              ) : (
                <EngagementUserRow user={item as unknown as EngagementUser} />
              )
            }
            onEndReached={onEndReached}
            onEndReachedThreshold={0.4}
            refreshing={isRefetching}
            onRefresh={() => void refetch()}
            ListEmptyComponent={
              <NativeEmptyState message={t('engagement.empty', TITLES[kind].empty)} />
            }
            ListFooterComponent={hasNextPage ? <NativeLoadingState inline /> : null}
            ItemSeparatorComponent={() =>
              isQuotes ? <View style={styles.quoteSep} /> : <NativeListSeparator inset={72} />
            }
            contentContainerStyle={isQuotes ? styles.quotesContent : undefined}
          />
        )}
      </NativeScreen>
    </View>
  );
}

function EngagementUserRow({ user }: { user: EngagementUser }) {
  const openProfile = () => {
    const username = user.username || user.id;
    void import('expo-router').then(({ router }) =>
      router.push({ pathname: '/user/[username]', params: { username } })
    );
  };

  return (
    <NativeListRow
      label={user.name || user.username || '?'}
      description={user.username ? `@${user.username}` : undefined}
      leading={
        <Avatar
          user={{ name: user.name, username: user.username, logoUrl: user.logoUrl }}
          size="sm"
          showCertified={user.isCertified}
        />
      }
      onPress={openProfile}
    />
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safe: { flex: 1, paddingTop: 105 },
  quotesContent: { paddingVertical: 8 },
  quoteSep: { height: 8 },
});

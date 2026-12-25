import {
  type ApiResponse,
  type FeedFetcherFn,
  type FeedArticle,
  type FeedSlice,
  feedKeys,
  useInfiniteFeed,
  userKeys,
} from '@qoe/sdk/mobile';
import { FlashList } from '@shopify/flash-list';
import { Image } from 'expo-image';
import * as WebBrowser from 'expo-web-browser';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { SafeAreaView } from 'react-native-safe-area-context';

import { router } from 'expo-router';
import { ArticleCard } from '@/components/article/article-card';
import {
  NativeAvatar,
  NativeButton,
  NativeCard,
  NativeEmptyState,
  NativeIconButton,
  NativeInlineMessage,
  NativeLoadingState,
  NativeSegmentedControl,
  NativeText,
  NativeUserHandle,
  Toast,
  useNativeTheme,
} from '@/components/ui';
import { ThemedView } from '@/components/themed-view';
import { ThoughtFeedSlice } from '@/components/thought/thought-feed-slice';
import { ProfileMenuButton } from '@/features/profile/profile-menu';
import { Spacing } from '@/constants/theme';
import { useMe } from '@/hooks/use-me';
import { useTheme } from '@/hooks/use-theme';
import { apiClient } from '@/lib/api';
import { t } from '@/lib/i18n';

// =====================================================================
// 👤 ProfileScreen — Profil public d'un utilisateur
// =====================================================================
// Charge le profil (GET /v1/users/{username}) et ses pensées publiques
// (GET /v1/users/{username}/posts). Header : image de couverture, avatar,
// nom + handle, bio (heroText), stats (followers/articles) et bouton
// « Suivre » (POST /v1/users/{publisherId}/follow). ⚠️ L'id du profil
// public est le **publisherId** — c'est lui qu'attend l'endpoint follow.
// =====================================================================

import { CustomSubHeader } from '@/components/header/CustomSubHeader';
import { LiquidElasticButton } from '@/components/liquid-tab-bar/LiquidElasticButton';
import { Ionicons } from '@expo/vector-icons';
import { useSharedValue } from 'react-native-reanimated';

// Adapte le client au contrat du hook (FeedResult → ApiResponse<FeedSlice[]>).
const makeFetcher =
  (username: string): FeedFetcherFn<FeedSlice> =>
  async ({ cursor, limit }) => {
    const res = await apiClient.getUserPosts(username, { cursor: cursor ?? undefined, limit });
    if (!res.ok) throw new Error(res.error);
    const response: ApiResponse<FeedSlice[]> = {
      data: res.data.items,
      meta: { cursor: res.data.nextCursor, hasMore: res.data.hasMore },
    };
    return response;
  };

export function ProfileScreen({
  username: initialUsername,
  onNavigateBack,
}: {
  username: string;
  onNavigateBack?: () => void;
}) {
  const theme = useTheme();
  const { palette } = useNativeTheme();
  const scheme = useColorScheme();
  const isDark = scheme === 'dark';
  const queryClient = useQueryClient();
  const { data: me } = useMe();
  const [following, setFollowing] = useState<boolean | null>(null);
  const [followRequested, setFollowRequested] = useState(false);
  const [followersCount, setFollowersCount] = useState<number | null>(null);
  const [profileTab, setProfileTab] = useState<'thoughts' | 'articles'>('thoughts');
  const [followBusy, setFollowBusy] = useState(false);
  const [msgBusy, setMsgBusy] = useState(false);
  const scrollY = useSharedValue(0);

  const onScrollHandler = (event: any) => {
    scrollY.value = event.nativeEvent.contentOffset.y;
  };

  // Si username vaut 'me', on résout avec le username/publisherId du compte connecté
  const resolvedUsername =
    initialUsername === 'me' ? me?.username || me?.publisherId || 'admin' : initialUsername;

  // Profil public (publisherId dans data.id).
  const { data: profile, isPending: profilePending } = useQuery({
    queryKey: userKeys.profile(resolvedUsername),
    queryFn: async () => {
      const res = await apiClient.getUserProfile(resolvedUsername);
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
    enabled: !!resolvedUsername,
  });

  const handle = profile ? profile.subdomain || profile.slug : '';
  const isOwn = Boolean(
    profile &&
    me &&
    ((!!me.id && (me.id === profile.id || me.id === profile.ownerUserId)) ||
      (!!me.publisherId && me.publisherId === profile.id) ||
      (!!me.username &&
        (me.username.toLowerCase() === handle.toLowerCase() ||
          me.username.toLowerCase() === (profile.slug || '').toLowerCase())))
  );

  // Formules payantes de la publication (GET /v1/billing/tiers) — affichées
  // uniquement sur le profil d'une autre publication.
  const tiersQuery = useQuery({
    queryKey: [...userKeys.all, 'tiers', profile?.id ?? ''],
    queryFn: async () => {
      if (!profile) return [];
      const res = await apiClient.getBillingTiers(profile.id);
      if (!res.ok) throw new Error(res.error);
      return res.data.tiers ?? [];
    },
    enabled: Boolean(profile?.id) && Boolean(me) && !isOwn,
    staleTime: 300_000,
  });
  const tiers = tiersQuery.data ?? [];
  const [subscribing, setSubscribing] = useState<string | null>(null);
  const [subscribeError, setSubscribeError] = useState<string | null>(null);

  const subscribe = async (tierId: string, interval: 'month' | 'year') => {
    if (!profile || subscribing) return;
    const key = `${tierId}:${interval}`;
    setSubscribing(key);
    setSubscribeError(null);
    try {
      const res = await apiClient.startCheckout({
        plan: 'publication',
        publisherId: profile.id,
        tierId,
        interval,
      });
      if (!res.ok) {
        const message =
          res.status === 503
            ? t('profile.subscription_unavailable', 'Paiement indisponible pour le moment.')
            : res.error;
        setSubscribeError(message);
        Toast.show(message, 'error');
        return;
      }
      if (res.data.url) {
        await WebBrowser.openBrowserAsync(res.data.url);
      } else {
        const message = t('profile.subscription_error', 'Impossible de démarrer l’abonnement.');
        setSubscribeError(message);
        Toast.show(message, 'error');
      }
    } catch {
      const message = t('profile.subscription_error', 'Impossible de démarrer l’abonnement.');
      setSubscribeError(message);
      Toast.show(message, 'error');
    } finally {
      setSubscribing(null);
    }
  };

  // Synchronise l'état initial depuis la réponse du profil (isFollowing).
  useEffect(() => {
    if (!profile) return;
    setFollowing(profile.isFollowing);
    setFollowRequested(Boolean(profile.followRequested));
    setFollowersCount(profile._count?.followers ?? 0);
  }, [profile]);

  // Pensées publiques du profil (infini).
  const {
    data: postsData,
    fetchNextPage,
    hasNextPage,
    isFetching,
    refetch,
    isRefetching,
    isError,
  } = useInfiniteFeed<FeedSlice>({
    username: resolvedUsername,
    limit: 20,
    minVisibleQuota: 20,
    fetcher: useMemo(() => makeFetcher(resolvedUsername), [resolvedUsername]),
    enabled: !!resolvedUsername,
  });

  const items = useMemo(
    () => postsData?.pages.flatMap((page) => page?.data ?? []) ?? [],
    [postsData]
  );

  // Articles publiés du profil (onglet « Articles », parité web).
  const articlesQuery = useInfiniteQuery({
    queryKey: [...userKeys.all, 'articles', resolvedUsername],
    queryFn: async ({ pageParam }: { pageParam: string }) => {
      const res = await apiClient.getProfileArticles(resolvedUsername, {
        cursor: pageParam || undefined,
        limit: 20,
      });
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
    initialPageParam: '',
    getNextPageParam: (lastPage) =>
      lastPage.hasMore && lastPage.nextCursor ? lastPage.nextCursor : undefined,
    enabled: !!resolvedUsername && profileTab === 'articles',
  });

  const articleItems = useMemo(
    () => articlesQuery.data?.pages.flatMap((page) => page.items ?? []) ?? [],
    [articlesQuery.data]
  );

  type ProfileRow =
    { kind: 'thought'; slice: FeedSlice } | { kind: 'article'; article: FeedArticle };

  const rows = useMemo<ProfileRow[]>(() => {
    if (profileTab === 'articles') {
      return articleItems.map((article) => ({ kind: 'article' as const, article }));
    }
    return items.map((slice) => ({ kind: 'thought' as const, slice }));
  }, [profileTab, items, articleItems]);

  const isArticles = profileTab === 'articles';
  const listError = isArticles ? articlesQuery.isError : isError;
  const listRefreshing = isArticles ? articlesQuery.isRefetching : isRefetching;
  const listHasMore = isArticles ? Boolean(articlesQuery.hasNextPage) : Boolean(hasNextPage);
  const listFetching = isArticles ? articlesQuery.isFetching : isFetching;

  const onEndReached = useCallback(() => {
    if (listHasMore && !listFetching) {
      if (isArticles) void articlesQuery.fetchNextPage();
      else void fetchNextPage();
    }
  }, [listHasMore, listFetching, isArticles, articlesQuery, fetchNextPage]);

  const onRefreshList = useCallback(() => {
    if (isArticles) void articlesQuery.refetch();
    else void refetch();
  }, [isArticles, articlesQuery, refetch]);

  const toggleFollow = async () => {
    if (!profile || followBusy) return;
    setFollowBusy(true);
    try {
      const res = await apiClient.toggleFollowUser(profile.id); // id = publisherId
      if (res.ok) {
        setFollowing(res.data.following);
        setFollowRequested(Boolean(res.data.requested));
        if (typeof res.data.followersCount === 'number') {
          setFollowersCount(res.data.followersCount);
        }
        await queryClient.invalidateQueries({ queryKey: feedKeys.all });
      }
    } finally {
      setFollowBusy(false);
    }
  };

  const startConversation = async () => {
    if (!profile?.ownerUserId || msgBusy) return;
    setMsgBusy(true);
    try {
      const res = await apiClient.createConversation(profile.ownerUserId);
      if (res.ok) {
        router.push({
          pathname: '/conversation/[id]',
          params: { id: res.data.id },
        });
      }
    } finally {
      setMsgBusy(false);
    }
  };

  const isPending = profilePending;

  if (isPending) {
    return (
      <View style={[styles.center, { backgroundColor: palette.background }]}>
        <NativeLoadingState label={t('common.loading', 'Chargement...')} />
      </View>
    );
  }

  if (!profile) {
    return (
      <View style={[styles.center, { backgroundColor: palette.background }]}>
        <NativeEmptyState
          message={t('profile.not_found', 'Profil introuvable')}
          action={
            onNavigateBack
              ? {
                  label: t('common.back', 'Retour'),
                  onPress: onNavigateBack,
                  variant: 'outline',
                }
              : undefined
          }
        />
      </View>
    );
  }

  const isFollowing = following ?? profile.isFollowing ?? false;
  const followersTotal = followersCount ?? profile._count?.followers ?? 0;

  return (
    <ThemedView style={styles.container}>
      {/* ─── Header Custom Flottant Liquid Glass & Morphing ─── */}
      <CustomSubHeader
        title={profile.name || handle}
        subtitle={`@${handle}`}
        scrollY={scrollY}
        showTitleOnScrollOnly={true}
        scrollThreshold={100}
        onBackPress={onNavigateBack}
        rightComponent={
          <ProfileMenuButton
            username={handle}
            isOwn={isOwn}
            targetUserId={profile.ownerUserId ?? null}
            customButton={({ onPress }) => (
              <LiquidElasticButton
                size={42}
                borderRadius={21}
                onPress={onPress}
                accessibilityLabel={t('profile.more', 'Plus d’options')}
                icon={<Ionicons name="ellipsis-horizontal" size={20} color={theme.text} />}
              />
            )}
          />
        }
      />

      <SafeAreaView edges={['bottom']} style={styles.safeArea}>
        <FlashList<ProfileRow>
          data={rows}
          keyExtractor={(item) => (item.kind === 'article' ? item.article.id : item.slice.id)}
          renderItem={({ item }) =>
            item.kind === 'article' ? (
              <ArticleCard article={item.article} />
            ) : (
              <ThoughtFeedSlice slice={item.slice} />
            )
          }
          getItemType={(item) => item.kind}
          onEndReached={onEndReached}
          onEndReachedThreshold={0.4}
          onScroll={onScrollHandler}
          scrollEventThrottle={16}
          refreshing={listRefreshing}
          onRefresh={onRefreshList}
          ListHeaderComponent={
            <View style={styles.headerWrapper}>
              {/* ─── Extension Artificielle Floutée vers le haut (Aura / Déduplication) ─── */}
              {profile.headerImageUrl ? (
                <View style={styles.ambientTopWrapper} pointerEvents="none">
                  <Image
                    source={{ uri: profile.headerImageUrl }}
                    style={styles.ambientTopImage}
                    contentFit="cover"
                    blurRadius={28}
                  />
                  <View
                    style={[
                      styles.ambientTopOverlay,
                      {
                        backgroundColor: isDark
                          ? 'rgba(0, 0, 0, 0.35)'
                          : 'rgba(255, 255, 255, 0.25)',
                      },
                    ]}
                  />
                </View>
              ) : null}

              {/* Bannière de couverture principale nette et dégagée */}
              <View style={styles.coverContainer}>
                {profile.headerImageUrl ? (
                  <Image
                    source={{ uri: profile.headerImageUrl }}
                    style={[styles.cover, { backgroundColor: theme.backgroundSelected }]}
                    contentFit="cover"
                    transition={200}
                  />
                ) : (
                  <View
                    style={[
                      styles.cover,
                      styles.coverFallback,
                      { backgroundColor: theme.backgroundSelected },
                    ]}
                  />
                )}
              </View>

              {/* Avatar chevauchant la bannière & Bouton d'action */}
              <View style={styles.avatarRow}>
                <View
                  style={[
                    styles.profileAvatarContainer,
                    {
                      borderColor: theme.background,
                      borderRadius: profile.type === 'MEDIA' ? 22 : 9999,
                    },
                  ]}
                >
                  <NativeAvatar
                    user={{
                      name: profile.name,
                      username: handle,
                      logoUrl: profile.logoUrl,
                      type: profile.type,
                    }}
                    sizeNumber={82}
                    shape={profile.type === 'MEDIA' ? 'squircle' : 'circle'}
                    type={profile.type}
                  />
                </View>
                <View style={styles.actionWrap}>
                  {!isOwn && profile.type === 'PERSONAL' && profile.ownerUserId ? (
                    <NativeIconButton
                      onPress={() => void startConversation()}
                      disabled={msgBusy}
                      loading={msgBusy}
                      accessibilityLabel={t('profile.message', 'Message')}
                      variant="outline"
                      size="md"
                      icon={<Ionicons name="chatbubble-outline" size={17} color={theme.primary} />}
                      style={styles.messageButton}
                    />
                  ) : null}
                  {isOwn ? (
                    <NativeButton
                      label={t('profile.edit_profile', 'Modifier le profil')}
                      onPress={() => router.push('/settings/edit-profile')}
                      variant={isDark ? 'secondary' : 'outline'}
                      size="sm"
                    />
                  ) : (
                    <NativeButton
                      label={
                        followRequested
                          ? t('profile.requested', 'Demandé')
                          : isFollowing
                            ? t('profile.following', 'Suivi')
                            : t('profile.follow', 'Suivre')
                      }
                      onPress={() => void toggleFollow()}
                      loading={followBusy}
                      variant={isFollowing || followRequested ? 'secondary' : 'primary'}
                      size="sm"
                      style={styles.followButton}
                    />
                  )}
                </View>
              </View>

              {/* Identité unifiée : nom, badge vérifié, handle gris, rôle */}
              <View style={styles.identity}>
                <NativeUserHandle
                  user={{
                    name: profile.name,
                    username: handle,
                    subdomain: profile.subdomain,
                    isCertified: profile.isCertified,
                    type: profile.type,
                  }}
                  size="xl"
                  handle="below"
                  role={profile.type === 'MEDIA' ? 'media' : null}
                  numberOfLines={2}
                  nameStyle={styles.profileName}
                />
                {profile.heroText ? (
                  <NativeText variant="footnote" tone="secondary" style={styles.bio}>
                    {profile.heroText}
                  </NativeText>
                ) : null}

                {profile.onboardingText ? (
                  <View style={styles.locationRow}>
                    <Ionicons name="location-outline" size={13} color={palette.textSecondary} />
                    <NativeText variant="footnote" tone="secondary">
                      {profile.onboardingText}
                    </NativeText>
                  </View>
                ) : null}

                {/* Stats façon X : nombre en gras au-dessus, libellé gris dessous */}
                <View style={styles.statsRow}>
                  <Pressable
                    style={styles.stat}
                    onPress={() =>
                      router.push({
                        pathname: '/user/[username]/follow',
                        params: { username: handle, tab: 'followers' },
                      })
                    }
                  >
                    <NativeText variant="bodyStrong">{followersTotal}</NativeText>
                    <NativeText variant="caption" tone="secondary">
                      {t('profile.followers', 'abonnés')}
                    </NativeText>
                  </Pressable>
                  <Pressable
                    style={styles.stat}
                    onPress={() =>
                      router.push({
                        pathname: '/user/[username]/follow',
                        params: { username: handle, tab: 'following' },
                      })
                    }
                  >
                    <NativeText variant="bodyStrong">{profile._count?.following ?? 0}</NativeText>
                    <NativeText variant="caption" tone="secondary">
                      {t('profile.following_tab', 'abonnements')}
                    </NativeText>
                  </Pressable>
                  <View style={styles.stat}>
                    <NativeText variant="bodyStrong">{profile._count?.articles ?? 0}</NativeText>
                    <NativeText variant="caption" tone="secondary">
                      {t('profile.articles', 'articles')}
                    </NativeText>
                  </View>
                </View>
              </View>

              {/* Abonnement payant aux formules de la publication */}
              {!isOwn ? (
                tiersQuery.isPending && Boolean(me) ? (
                  <View style={styles.subscribeWrap}>
                    <NativeLoadingState inline />
                  </View>
                ) : tiersQuery.isError ? (
                  <View style={styles.subscribeWrap}>
                    <NativeInlineMessage
                      message={t(
                        'profile.subscription_load_error',
                        'Impossible de charger les formules d’abonnement.'
                      )}
                      tone="danger"
                    />
                    <NativeButton
                      label={t('common.retry', 'Réessayer')}
                      onPress={() => void tiersQuery.refetch()}
                      variant="ghost"
                      size="sm"
                    />
                  </View>
                ) : tiers.length > 0 ? (
                  <View style={styles.subscribeWrap}>
                    <NativeCard variant="outlined" padding="md" style={styles.subscribeCard}>
                      <NativeText variant="heading">
                        {t('profile.subscribe_title', 'S’abonner')}
                      </NativeText>
                      {subscribeError ? (
                        <NativeInlineMessage message={subscribeError} tone="danger" />
                      ) : null}
                      {tiers.map((tier) => {
                        const monthlyPrice = (tier.monthlyPriceCents / 100).toFixed(2);
                        const yearlyPrice = tier.yearlyPriceCents
                          ? (tier.yearlyPriceCents / 100).toFixed(2)
                          : null;
                        return (
                          <View
                            key={tier.id}
                            style={[styles.tierRow, { borderColor: theme.border }]}
                          >
                            <NativeText variant="bodyStrong">{tier.name}</NativeText>
                            {tier.description ? (
                              <NativeText variant="caption" tone="secondary">
                                {tier.description}
                              </NativeText>
                            ) : null}
                            <View style={styles.tierActions}>
                              <NativeButton
                                label={t('profile.subscribe_monthly', '{price} € / mois', {
                                  price: monthlyPrice,
                                })}
                                onPress={() => void subscribe(tier.id, 'month')}
                                loading={subscribing === `${tier.id}:month`}
                                disabled={
                                  subscribing !== null && subscribing !== `${tier.id}:month`
                                }
                                variant="primary"
                                size="sm"
                              />
                              {yearlyPrice ? (
                                <NativeButton
                                  label={t('profile.subscribe_yearly', '{price} € / an', {
                                    price: yearlyPrice,
                                  })}
                                  onPress={() => void subscribe(tier.id, 'year')}
                                  loading={subscribing === `${tier.id}:year`}
                                  disabled={
                                    subscribing !== null && subscribing !== `${tier.id}:year`
                                  }
                                  variant="outline"
                                  size="sm"
                                />
                              ) : null}
                            </View>
                          </View>
                        );
                      })}
                    </NativeCard>
                  </View>
                ) : null
              ) : null}

              {/* Onglets Pensées / Articles soulignés (façon X) */}
              <View style={styles.tabsWrap}>
                <NativeSegmentedControl
                  variant="underline"
                  options={[
                    { key: 'thoughts', label: t('profile.tab_thoughts', 'Pensées') },
                    { key: 'articles', label: t('profile.tab_articles', 'Articles') },
                  ]}
                  value={profileTab}
                  onChange={(key) => setProfileTab(key as 'thoughts' | 'articles')}
                />
              </View>
            </View>
          }
          ListEmptyComponent={
            listError ? (
              <NativeEmptyState
                message={
                  isArticles
                    ? t('profile.articles_error', 'Impossible de charger les articles')
                    : t('profile.posts_error', 'Impossible de charger les pensées')
                }
                action={{
                  label: t('common.retry', 'Réessayer'),
                  onPress: onRefreshList,
                  variant: 'outline',
                }}
              />
            ) : (
              <NativeEmptyState
                message={
                  isArticles
                    ? t('profile.no_articles', 'Aucun article publié pour le moment')
                    : t('profile.no_posts', 'Aucune pensée publiée pour le moment')
                }
              />
            )
          }
          ListFooterComponent={listHasMore ? <NativeLoadingState inline /> : null}
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          contentContainerStyle={styles.content}
        />
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.three,
    padding: Spacing.four,
  },
  content: {
    paddingBottom: Spacing.four,
    gap: Spacing.two,
    flexGrow: 1,
  },
  headerWrapper: {
    position: 'relative',
    overflow: 'visible',
  },
  ambientTopWrapper: {
    position: 'absolute',
    top: -120,
    left: -20,
    right: -20,
    height: 280,
    zIndex: 0,
    overflow: 'hidden',
  },
  ambientTopImage: {
    width: '100%',
    height: '100%',
    opacity: 0.75,
    transform: [{ scale: 1.2 }],
  },
  ambientTopOverlay: {
    ...StyleSheet.absoluteFill,
  },
  coverContainer: {
    paddingTop: 104, // Dégage la bannière nette sous le bouton retour et la barre supérieure
    zIndex: 1,
  },
  cover: {
    width: '100%',
    height: 175,
    borderRadius: 0,
  },
  coverFallback: {
    height: 135,
  },
  avatarRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    paddingHorizontal: Spacing.three,
    marginTop: -42, // fait chevaucher harmonieusement l'avatar sur la bannière
    zIndex: 2,
  },
  profileAvatarContainer: {
    borderWidth: 3,
    overflow: 'hidden',
  },
  actionWrap: {
    marginBottom: Spacing.one,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  messageButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
  },
  followButton: {
    minWidth: 96,
  },
  identity: {
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
    gap: Spacing.one,
  },
  profileName: {
    fontSize: 24,
    lineHeight: 29,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  bio: {
    marginTop: Spacing.one,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 4,
  },
  statsRow: {
    flexDirection: 'row',
    gap: Spacing.four,
    marginTop: Spacing.three,
    marginBottom: Spacing.one,
  },
  stat: {
    alignItems: 'flex-start',
    gap: 1,
    minWidth: 56,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginTop: Spacing.three,
  },
  tabsWrap: {
    marginTop: Spacing.three,
  },
  subscribeWrap: {
    marginTop: Spacing.three,
    paddingHorizontal: Spacing.three,
    gap: Spacing.xs,
  },
  subscribeCard: {
    gap: Spacing.sm,
  },
  tierRow: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: Spacing.sm,
    gap: Spacing.xs,
  },
  tierActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
    marginTop: Spacing.xs,
  },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.four,
    borderRadius: Spacing.three,
    gap: Spacing.two,
  },
  footer: {
    paddingVertical: Spacing.three,
  },
  separator: {
    height: Spacing.two,
  },
});

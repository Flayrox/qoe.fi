// =====================================================================
// 👤 ProfileScreen — Profil parallaxe X × Instagram + Carte Créateur
// =====================================================================
// - Bannière plein cadre dès y = 0 (zéro paddingTop fixe, zéro aura floue)
// - Scroll 100 % UI thread (`useAnimatedScrollHandler`) :
//   * Pull-down stretch 1 → 1.65 (désactivé si `useReduceMotion()`).
//   * Scroll-up parallaxe 0.5× → verrouillage sous `NativeGlassSurface tier="chrome"`.
// - `NativeAvatar size="profile"` (80px) avec cutout opaque, rétrécit au scroll.
// - Double pilule d'actions + formules payantes en `NativeSheet`.
// - Carte Créateur inline « Espace créateur · Privé pour vous » unifiée.
// - `NativeStickyTabs` : Pensées | Réponses | Articles (+ Enregistrés 🔒 / À propos).
// - `EdgeFadeView mode="blur" bottom={96}` + `paddingBottom: 112` sur l'onglet racine.
// =====================================================================

import { getI18n } from '@qoe/i18n/core';
import {
  feedKeys,
  useInfiniteFeed,
  userKeys,
  type ApiResponse,
  type BookmarkItem,
  type FeedArticle,
  type FeedFetcherFn,
  type FeedSlice,
  type PublicProfileData,
} from '@qoe/sdk/mobile';
import { FlashList, type FlashListProps } from '@shopify/flash-list';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import {
  Bookmark,
  ChevronLeft,
  Ellipsis,
  Lock,
  MapPin,
  MessageCircle,
  Settings,
  Share2,
  Sparkles,
} from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useState, type ComponentType } from 'react';
import { Pressable, Share, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { EdgeFadeView } from 'react-native-edge-fade';
import Animated, {
  Extrapolation,
  FadeIn,
  FadeOut,
  interpolate,
  runOnJS,
  useAnimatedReaction,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ArticleCard } from '@/components/article/article-card';
import { LiquidElasticButton } from '@/components/liquid-tab-bar/LiquidElasticButton';
import {
  CHROME_METRICS,
  SCROLL_CHROME_THRESHOLDS,
} from '@/components/navigation/bottom-chrome-policy';
import { applyScrollYWorklet, useScrollCoordination } from '@/components/scroll/scroll-context';
import { ThoughtFeedSlice } from '@/components/thought/thought-feed-slice';
import {
  NATIVE_RADII,
  NativeAvatar,
  NativeButton,
  NativeEmptyState,
  NativeGlassSurface,
  NativeLoadingState,
  NativeStickyTabs,
  NativeText,
  NativeUserHandle,
  Toast,
  useNativeTheme,
  type NativeStickyTabItem,
} from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { ProfileAboutTab } from '@/features/profile/profile-about-tab';
import { ProfileCreatorCard } from '@/features/profile/profile-creator-card';
import {
  buildProfileTabs,
  formatProfileMetric,
  isOwnProfile,
  resolveHeaderSubtitleCount,
  resolveProfileHandle,
  type ProfileTabKey,
} from '@/features/profile/profile-helpers';
import { ProfileMenuButton } from '@/features/profile/profile-menu';
import { ProfileTiersSheet } from '@/features/profile/profile-tiers-sheet';
import { useMe } from '@/hooks/use-me';
import { useReduceMotion } from '@/hooks/use-user-settings';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

const HEADER_BAR_HEIGHT = 52;
const TABS_HEIGHT = 46;

type ProfileRow =
  | { kind: 'thought'; slice: FeedSlice }
  | { kind: 'reply'; slice: FeedSlice }
  | { kind: 'article'; article: FeedArticle }
  | { kind: 'saved'; bookmark: BookmarkItem }
  | { kind: 'about'; profile: PublicProfileData };

const AnimatedFlashList = Animated.createAnimatedComponent(
  FlashList as unknown as ComponentType<FlashListProps<ProfileRow>>
);

const makePostsFetcher =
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

const makeRepliesFetcher =
  (username: string): FeedFetcherFn<FeedSlice> =>
  async ({ cursor, limit }) => {
    const res = await apiClient.getUserReplies(username, { cursor: cursor ?? undefined, limit });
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
  isTabRoot = false,
}: {
  username: string;
  onNavigateBack?: () => void;
  /** Vrai lorsque l'écran est monté comme onglet racine `(tabs)/profile`. */
  isTabRoot?: boolean;
}) {
  const { palette, scheme } = useNativeTheme();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const locale = getI18n().locale || 'fr';
  const queryClient = useQueryClient();
  const { data: me } = useMe();

  const [following, setFollowing] = useState<boolean | null>(null);
  const [followRequested, setFollowRequested] = useState(false);
  const [followersCount, setFollowersCount] = useState<number | null>(null);
  const [profileTab, setProfileTab] = useState<ProfileTabKey>('thoughts');
  const [followBusy, setFollowBusy] = useState(false);
  const [msgBusy, setMsgBusy] = useState(false);
  const [tiersSheetOpen, setTiersSheetOpen] = useState(false);
  const [subscribing, setSubscribing] = useState<string | null>(null);
  const [subscribeError, setSubscribeError] = useState<string | null>(null);
  const [tabsMeasured, setTabsMeasured] = useState(false);
  const [stickyFollowInteractive, setStickyFollowInteractive] = useState(false);

  const headerHeight = insets.top + HEADER_BAR_HEIGHT;
  const scrollY = useSharedValue(0);
  const tabsOffsetY = useSharedValue(0);
  // Déstructuration stricte des SharedValues : ne jamais capturer l'objet entier
  // (il contient `onScrollHandler`, un `WorkletEventHandlerNative` non sérialisable).
  const {
    scrollY: tabScrollY,
    lastScrollY: tabLastScrollY,
    downAccum: tabDownAccum,
    upAccum: tabUpAccum,
    isScrollingDown: tabIsScrollingDown,
    isDragging: tabIsDragging,
    hasTriggeredCompact: tabHasTriggeredCompact,
  } = useScrollCoordination();

  const onScrollHandler = useAnimatedScrollHandler({
    onBeginDrag: () => {
      'worklet';
      tabIsDragging.value = true;
    },
    onScroll: (event) => {
      'worklet';
      const y = event.contentOffset.y;
      scrollY.value = y;
      applyScrollYWorklet(
        y,
        tabScrollY,
        tabLastScrollY,
        tabDownAccum,
        tabUpAccum,
        tabIsScrollingDown,
        tabHasTriggeredCompact
      );
    },
    onEndDrag: () => {
      'worklet';
      tabIsDragging.value = false;
    },
    onMomentumEnd: () => {
      'worklet';
      tabIsDragging.value = false;
      if (scrollY.value <= SCROLL_CHROME_THRESHOLDS.topRestoreY) {
        tabIsScrollingDown.value = false;
        tabHasTriggeredCompact.value = false;
        tabDownAccum.value = 0;
        tabUpAccum.value = 0;
      }
    },
  });

  // Résolution de « me » vers le username / publisherId du compte connecté.
  const resolvedUsername =
    initialUsername === 'me' ? me?.username || me?.publisherId || 'admin' : initialUsername;

  const { data: profile, isPending: profilePending } = useQuery({
    queryKey: userKeys.profile(resolvedUsername),
    queryFn: async () => {
      const res = await apiClient.getUserProfile(resolvedUsername);
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
    enabled: Boolean(resolvedUsername),
  });

  const handle = profile ? resolveProfileHandle(profile) : '';
  const isMedia = profile?.type === 'MEDIA';
  const isOwn = useMemo(() => isOwnProfile(profile, me), [profile, me]);
  const isCreator = me?.role === 'creator' || me?.role === 'superadmin' || me?.role === 'ADMIN';

  const coverHeight = profile?.headerImageUrl
    ? Math.max(176, insets.top + 120)
    : Math.max(128, insets.top + 76);
  const collapseDistance = Math.max(48, coverHeight - headerHeight);

  // Formules payantes (uniquement sur le profil d'une autre publication).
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

  // Synchronise l'état initial du follow à la réception du profil.
  useEffect(() => {
    if (!profile) return;
    setFollowing(profile.isFollowing);
    setFollowRequested(Boolean(profile.followRequested));
    setFollowersCount(profile._count?.followers ?? 0);
  }, [profile]);

  // Réinitialise l'onglet actif si un onglet privé/média disparaît.
  useEffect(() => {
    if (profileTab === 'saved' && !isOwn) setProfileTab('thoughts');
    if (profileTab === 'about' && !isMedia) setProfileTab('thoughts');
  }, [profileTab, isOwn, isMedia]);

  // ─── Flux 1 : Pensées publiques ───
  const postsQuery = useInfiniteFeed<FeedSlice>({
    username: resolvedUsername,
    limit: 20,
    minVisibleQuota: 20,
    fetcher: useMemo(() => makePostsFetcher(resolvedUsername), [resolvedUsername]),
    enabled: Boolean(resolvedUsername),
  });
  const thoughtItems = useMemo(
    () => postsQuery.data?.pages.flatMap((page) => page?.data ?? []) ?? [],
    [postsQuery.data]
  );

  // ─── Flux 2 : Réponses publiques (GET /v1/users/{username}/replies) ───
  const repliesQuery = useInfiniteFeed<FeedSlice>({
    username: `${resolvedUsername}:replies`,
    limit: 20,
    minVisibleQuota: 20,
    fetcher: useMemo(() => makeRepliesFetcher(resolvedUsername), [resolvedUsername]),
    enabled: Boolean(resolvedUsername) && profileTab === 'replies',
  });
  const replyItems = useMemo(
    () => repliesQuery.data?.pages.flatMap((page) => page?.data ?? []) ?? [],
    [repliesQuery.data]
  );

  // ─── Flux 3 : Articles publiés ───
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
    enabled: Boolean(resolvedUsername) && profileTab === 'articles',
  });
  const articleItems = useMemo(
    () => articlesQuery.data?.pages.flatMap((page) => page.items ?? []) ?? [],
    [articlesQuery.data]
  );

  // ─── Flux 4 : Enregistrés (signets privés, onglet `isOwn` uniquement) ───
  const bookmarksQuery = useInfiniteQuery({
    queryKey: ['library', 'bookmarks'],
    queryFn: async ({ pageParam }: { pageParam: number }) => {
      const res = await apiClient.getBookmarks({ offset: pageParam, limit: 20 });
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
    initialPageParam: 0 as number,
    getNextPageParam: (lastPage, allPages) =>
      lastPage.length === 20 ? allPages.length * 20 : undefined,
    enabled: isOwn && profileTab === 'saved',
  });
  const bookmarkItems = useMemo(
    () => bookmarksQuery.data?.pages.flatMap((page) => page ?? []) ?? [],
    [bookmarksQuery.data]
  );

  const rows = useMemo<ProfileRow[]>(() => {
    switch (profileTab) {
      case 'replies':
        return replyItems.map((slice) => ({ kind: 'reply', slice }));
      case 'articles':
        return articleItems.map((article) => ({ kind: 'article', article }));
      case 'saved':
        return bookmarkItems.map((bookmark) => ({ kind: 'saved', bookmark }));
      case 'about':
        return profile ? [{ kind: 'about', profile }] : [];
      case 'thoughts':
      default:
        return thoughtItems.map((slice) => ({ kind: 'thought', slice }));
    }
  }, [profileTab, thoughtItems, replyItems, articleItems, bookmarkItems, profile]);

  const listState = useMemo(() => {
    switch (profileTab) {
      case 'replies':
        return {
          isError: repliesQuery.isError,
          isPending: repliesQuery.isPending,
          isRefreshing: repliesQuery.isRefetching,
          hasMore: Boolean(repliesQuery.hasNextPage),
          isFetching: repliesQuery.isFetching,
        };
      case 'articles':
        return {
          isError: articlesQuery.isError,
          isPending: articlesQuery.isPending,
          isRefreshing: articlesQuery.isRefetching,
          hasMore: Boolean(articlesQuery.hasNextPage),
          isFetching: articlesQuery.isFetching,
        };
      case 'saved':
        return {
          isError: bookmarksQuery.isError,
          isPending: bookmarksQuery.isPending,
          isRefreshing: bookmarksQuery.isRefetching,
          hasMore: Boolean(bookmarksQuery.hasNextPage),
          isFetching: bookmarksQuery.isFetching,
        };
      case 'about':
        return {
          isError: false,
          isPending: false,
          isRefreshing: false,
          hasMore: false,
          isFetching: false,
        };
      case 'thoughts':
      default:
        return {
          isError: postsQuery.isError,
          isPending: postsQuery.isPending,
          isRefreshing: postsQuery.isRefetching,
          hasMore: Boolean(postsQuery.hasNextPage),
          isFetching: postsQuery.isFetching,
        };
    }
  }, [profileTab, postsQuery, repliesQuery, articlesQuery, bookmarksQuery]);

  const onEndReached = useCallback(() => {
    if (!listState.hasMore || listState.isFetching) return;
    if (profileTab === 'replies') void repliesQuery.fetchNextPage();
    else if (profileTab === 'articles') void articlesQuery.fetchNextPage();
    else if (profileTab === 'saved') void bookmarksQuery.fetchNextPage();
    else if (profileTab === 'thoughts') void postsQuery.fetchNextPage();
  }, [profileTab, listState, postsQuery, repliesQuery, articlesQuery, bookmarksQuery]);

  const onRefreshList = useCallback(() => {
    if (profileTab === 'replies') void repliesQuery.refetch();
    else if (profileTab === 'articles') void articlesQuery.refetch();
    else if (profileTab === 'saved') void bookmarksQuery.refetch();
    else if (profileTab === 'thoughts') void postsQuery.refetch();
  }, [profileTab, postsQuery, repliesQuery, articlesQuery, bookmarksQuery]);

  // ─── Actions profil ───
  const toggleFollow = async () => {
    if (!profile || followBusy) return;
    const prevFollowing = following ?? profile.isFollowing ?? false;
    const prevRequested = followRequested;
    const prevCount = followersCount ?? profile._count?.followers ?? 0;
    const nextFollowing = !prevFollowing;

    // Mise à jour optimiste immédiate + retour haptique Medium.
    playHaptic('Medium');
    setFollowing(nextFollowing);
    setFollowRequested(false);
    setFollowersCount(Math.max(0, prevCount + (nextFollowing ? 1 : -1)));
    setFollowBusy(true);

    try {
      const res = await apiClient.toggleFollowUser(profile.id);
      if (res.ok) {
        setFollowing(res.data.following);
        setFollowRequested(Boolean(res.data.requested));
        if (typeof res.data.followersCount === 'number') {
          setFollowersCount(res.data.followersCount);
        }
        await queryClient.invalidateQueries({ queryKey: feedKeys.all });
      } else {
        setFollowing(prevFollowing);
        setFollowRequested(prevRequested);
        setFollowersCount(prevCount);
        playHaptic('Error');
        Toast.show(res.error, 'error');
      }
    } catch {
      setFollowing(prevFollowing);
      setFollowRequested(prevRequested);
      setFollowersCount(prevCount);
      playHaptic('Error');
      Toast.show(t('profile.follow_error', 'Impossible de mettre à jour l’abonnement'), 'error');
    } finally {
      setFollowBusy(false);
    }
  };

  const shareProfile = async () => {
    if (!handle) return;
    playHaptic('Light');
    const url = `https://qoe.fi/@${handle}`;
    try {
      await Share.share({
        message: `${profile?.name || handle} — ${url}`,
        url,
      });
    } catch {
      // Partage annulé par l'utilisateur
    }
  };

  const startConversation = async () => {
    if (!profile?.ownerUserId || msgBusy) return;
    playHaptic('Light');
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

  const subscribe = async (tierId: string, interval: 'month' | 'year') => {
    if (!profile || subscribing) return;
    const key = `${tierId}:${interval}`;
    setSubscribing(key);
    setSubscribeError(null);
    playHaptic('Medium');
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
        setTiersSheetOpen(false);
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

  // ─── Animations UI Thread (Reanimated 4) ───
  const bannerAnimatedStyle = useAnimatedStyle(() => {
    const y = scrollY.value;
    if (reduceMotion) {
      return { transform: [{ translateY: 0 }, { scale: 1 }] };
    }
    if (y < 0) {
      const scale = Math.min(1.65, 1 + -y / coverHeight);
      return {
        transform: [{ translateY: y * 0.5 }, { scale }],
      };
    }
    return {
      transform: [{ translateY: y * 0.5 }, { scale: 1 }],
    };
  });

  const avatarAnimatedStyle = useAnimatedStyle(() => {
    if (reduceMotion) {
      return { transform: [{ translateY: 0 }, { scale: 1 }] };
    }
    const scale = interpolate(scrollY.value, [0, collapseDistance], [1, 0.72], Extrapolation.CLAMP);
    const translateY = interpolate(
      scrollY.value,
      [0, collapseDistance],
      [0, 10],
      Extrapolation.CLAMP
    );
    return {
      transform: [{ translateY }, { scale }],
    };
  });

  const glassHeaderBgStyle = useAnimatedStyle(() => {
    const start = Math.max(8, collapseDistance - 36);
    const opacity = interpolate(
      scrollY.value,
      [start, collapseDistance],
      [0, 1],
      Extrapolation.CLAMP
    );
    return { opacity };
  });

  const headerTitleStyle = useAnimatedStyle(() => {
    const start = collapseDistance + 16;
    const end = start + 34;
    const opacity = interpolate(scrollY.value, [start, end], [0, 1], Extrapolation.CLAMP);
    if (reduceMotion) {
      return { opacity };
    }
    const translateY = interpolate(scrollY.value, [start, end], [6, 0], Extrapolation.CLAMP);
    return { opacity, transform: [{ translateY }] };
  });

  useAnimatedReaction(
    () => scrollY.value >= collapseDistance + 24,
    (active, prev) => {
      if (active !== prev) {
        runOnJS(setStickyFollowInteractive)(active);
      }
    },
    [collapseDistance]
  );

  const stickyTabsStyle = useAnimatedStyle(() => {
    const pinned = tabsOffsetY.value > 0 && scrollY.value >= tabsOffsetY.value - headerHeight;
    return {
      opacity: pinned ? 1 : 0,
      transform: [{ translateY: headerHeight }],
    };
  });

  const onProfileBodyLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const nextY = coverHeight + Math.max(0, event.nativeEvent.layout.height - TABS_HEIGHT);
      if (nextY > coverHeight && Math.abs(tabsOffsetY.value - nextY) > 0.5) {
        tabsOffsetY.value = nextY;
        if (!tabsMeasured) setTabsMeasured(true);
      }
    },
    [coverHeight, tabsOffsetY, tabsMeasured]
  );

  const onTabsPlaceholderLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const nextY = coverHeight + event.nativeEvent.layout.y;
      if (nextY > coverHeight && Math.abs(tabsOffsetY.value - nextY) > 0.5) {
        tabsOffsetY.value = nextY;
        if (!tabsMeasured) setTabsMeasured(true);
      }
    },
    [coverHeight, tabsOffsetY, tabsMeasured]
  );

  // ─── États initiaux ───
  if (profilePending) {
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
  const followingTotal = profile._count?.following ?? 0;
  const articlesTotal = profile._count?.articles ?? 0;

  const headerSubtitle = resolveHeaderSubtitleCount({
    thoughtsCount: thoughtItems.length,
    hasMoreThoughts: Boolean(postsQuery.hasNextPage),
    articlesCount: articlesTotal,
    locale,
    singularThought: t('profile.thought_singular', 'pensée'),
    pluralThoughts: t('profile.thoughts_plural', 'pensées'),
    singularArticle: t('profile.article_singular', 'article'),
    pluralArticles: t('profile.articles', 'articles'),
  });

  const tabDefs = buildProfileTabs({ isOwn, isMedia });
  const stickyTabItems: NativeStickyTabItem<ProfileTabKey>[] = tabDefs.map((tab) => {
    switch (tab.key) {
      case 'thoughts':
        return { key: 'thoughts', label: t('profile.tab_thoughts', 'Pensées') };
      case 'replies':
        return { key: 'replies', label: t('profile.tab_replies', 'Réponses') };
      case 'articles':
        return { key: 'articles', label: t('profile.tab_articles', 'Articles') };
      case 'saved':
        return {
          key: 'saved',
          label: t('profile.tab_saved', 'Enregistrés'),
          icon: (
            <Lock
              size={13}
              color={profileTab === 'saved' ? palette.text : palette.textSecondary}
              strokeWidth={2}
            />
          ),
        };
      case 'about':
        return { key: 'about', label: t('profile.tab_about', 'À propos') };
    }
  });

  const onTabChange = (next: ProfileTabKey) => {
    if (next === profileTab) return;
    playHaptic('Selection');
    setProfileTab(next);
  };

  const renderEmpty = () => {
    if (profileTab === 'about') return null;
    if (listState.isPending && rows.length === 0) {
      return (
        <View style={styles.tabStateWrap}>
          <NativeLoadingState inline label={t('common.loading', 'Chargement...')} />
        </View>
      );
    }
    if (listState.isError) {
      return (
        <View style={styles.tabStateWrap}>
          <NativeEmptyState
            message={
              profileTab === 'articles'
                ? t('profile.articles_error', 'Impossible de charger les articles')
                : profileTab === 'replies'
                  ? t('profile.replies_error', 'Impossible de charger les réponses')
                  : profileTab === 'saved'
                    ? t('profile.saved_error', 'Impossible de charger les enregistrements')
                    : t('profile.posts_error', 'Impossible de charger les pensées')
            }
            action={{
              label: t('common.retry', 'Réessayer'),
              onPress: onRefreshList,
              variant: 'outline',
            }}
          />
        </View>
      );
    }
    return (
      <View style={styles.tabStateWrap}>
        <NativeEmptyState
          icon={
            profileTab === 'saved' ? (
              <Bookmark size={28} color={palette.textSecondary} strokeWidth={1.75} />
            ) : undefined
          }
          message={
            profileTab === 'articles'
              ? t('profile.no_articles', 'Aucun article publié pour le moment')
              : profileTab === 'replies'
                ? t('profile.no_replies', 'Aucune réponse pour le moment')
                : profileTab === 'saved'
                  ? t('profile.no_saved', 'Aucun article enregistré pour le moment')
                  : t('profile.no_posts', 'Aucune pensée publiée pour le moment')
          }
        />
      </View>
    );
  };

  const bottomFade = 0;
  const bottomPadding = 112;

  return (
    <View style={[styles.container, { backgroundColor: palette.background }]}>
      {/* ─── Liste plein écran + EdgeFadeView ─── */}
      <EdgeFadeView
        mode="blur"
        bottom={bottomFade}
        blurRadius={18}
        curve={{ type: 'stops', values: [1, 0.7, 0.38, 0.14, 0.04, 0] }}
        style={styles.container}
      >
        <AnimatedFlashList
          data={rows}
          keyExtractor={(item: ProfileRow) => {
            switch (item.kind) {
              case 'thought':
                return `t:${item.slice.id}`;
              case 'reply':
                return `r:${item.slice.id}`;
              case 'article':
                return `a:${item.article.id}`;
              case 'saved':
                return `s:${item.bookmark.bookmarkId}`;
              case 'about':
                return `about:${item.profile.id}`;
            }
          }}
          getItemType={(item: ProfileRow) => item.kind}
          renderItem={({ item }: { item: ProfileRow }) => {
            switch (item.kind) {
              case 'article':
                return <ArticleCard article={item.article} />;
              case 'saved':
                return <SavedBookmarkRow item={item.bookmark} />;
              case 'about':
                return <ProfileAboutTab profile={item.profile} />;
              case 'reply':
              case 'thought':
              default:
                return <ThoughtFeedSlice slice={item.slice} />;
            }
          }}
          onEndReached={onEndReached}
          onEndReachedThreshold={0.4}
          onScroll={onScrollHandler}
          scrollEventThrottle={16}
          refreshing={listState.isRefreshing}
          onRefresh={onRefreshList}
          ListHeaderComponent={
            <View style={styles.headerWrapper}>
              {/* ─── Bannière plein cadre dès y = 0 (parallaxe 0.5× + stretch) ─── */}
              <View style={[styles.coverSlot, { height: coverHeight }]}>
                <Animated.View
                  style={[styles.coverAnimated, { height: coverHeight }, bannerAnimatedStyle]}
                >
                  {profile.headerImageUrl ? (
                    <Image
                      source={{ uri: profile.headerImageUrl }}
                      style={[styles.coverImage, { backgroundColor: palette.surfaceElevated }]}
                      contentFit="cover"
                      transition={200}
                    />
                  ) : (
                    <View
                      style={[styles.coverImage, { backgroundColor: palette.surfaceElevated }]}
                    />
                  )}
                </Animated.View>
              </View>

              {/* ─── Corps opaque du profil (glisse proprement devant la bannière) ─── */}
              <View
                style={[styles.profileBody, { backgroundColor: palette.background }]}
                onLayout={onProfileBodyLayout}
              >
                {/* Avatar chevauchant (80px, cutout opaque) & boutons d'action */}
                <View style={styles.avatarRow}>
                  <Animated.View style={[styles.avatarAnimated, avatarAnimatedStyle]}>
                    <NativeAvatar
                      user={{
                        id: profile.id,
                        name: profile.name,
                        username: handle,
                        logoUrl: profile.logoUrl,
                        type: profile.type,
                      }}
                      size="profile"
                      ring="subtle"
                      cutoutColor={palette.background}
                      cutoutWidth={4}
                      type={profile.type}
                    />
                  </Animated.View>

                  <View style={styles.actionWrap}>
                    {isOwn ? (
                      <>
                        <NativeButton
                          label={t('profile.edit_profile', 'Modifier le profil')}
                          onPress={() => {
                            playHaptic('Light');
                            router.push('/settings/edit-profile');
                          }}
                          variant="outline"
                          size="sm"
                          style={styles.pillButton}
                        />
                        <NativeButton
                          label={t('profile.share_profile', 'Partager')}
                          icon={<Share2 size={14} color={palette.text} strokeWidth={2} />}
                          onPress={() => void shareProfile()}
                          variant="secondary"
                          size="sm"
                          style={styles.pillButton}
                        />
                      </>
                    ) : (
                      <>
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
                          style={styles.pillButton}
                        />
                        {profile.type === 'PERSONAL' && profile.ownerUserId ? (
                          <NativeButton
                            label={t('profile.message', 'Message')}
                            icon={<MessageCircle size={14} color={palette.text} strokeWidth={2} />}
                            onPress={() => void startConversation()}
                            loading={msgBusy}
                            disabled={msgBusy}
                            variant="outline"
                            size="sm"
                            style={styles.pillButton}
                          />
                        ) : null}
                      </>
                    )}
                  </View>
                </View>

                {/* Identité unifiée : nom, badge certifié unique, @handle, rôle */}
                <View style={styles.identity}>
                  <NativeUserHandle
                    user={{
                      id: profile.id,
                      name: profile.name,
                      username: handle,
                      subdomain: profile.subdomain,
                      isCertified: profile.isCertified,
                      type: profile.type,
                    }}
                    size="xl"
                    handle="below"
                    role={isMedia ? 'media' : null}
                    numberOfLines={2}
                    nameStyle={styles.profileName}
                  />

                  {profile.heroText ? (
                    <NativeText variant="body" style={styles.bio}>
                      {profile.heroText}
                    </NativeText>
                  ) : null}

                  {profile.onboardingText ? (
                    <View style={styles.locationRow}>
                      <MapPin size={13} color={palette.textSecondary} strokeWidth={1.9} />
                      <NativeText variant="footnote" tone="secondary">
                        {profile.onboardingText}
                      </NativeText>
                    </View>
                  ) : null}

                  {/* Compteurs compacts en tabular-nums */}
                  <View style={styles.statsRow}>
                    <Pressable
                      onPress={() =>
                        router.push({
                          pathname: '/user/[username]/follow',
                          params: { username: handle, tab: 'followers' },
                        })
                      }
                      hitSlop={6}
                      style={styles.stat}
                      accessibilityRole="button"
                    >
                      <NativeText variant="bodyStrong" tabularNums>
                        {formatProfileMetric(followersTotal, locale)}
                      </NativeText>
                      <NativeText variant="caption" tone="secondary">
                        {t('profile.followers', 'abonnés')}
                      </NativeText>
                    </Pressable>

                    <Pressable
                      onPress={() =>
                        router.push({
                          pathname: '/user/[username]/follow',
                          params: { username: handle, tab: 'following' },
                        })
                      }
                      hitSlop={6}
                      style={styles.stat}
                      accessibilityRole="button"
                    >
                      <NativeText variant="bodyStrong" tabularNums>
                        {formatProfileMetric(followingTotal, locale)}
                      </NativeText>
                      <NativeText variant="caption" tone="secondary">
                        {t('profile.following_tab', 'abonnements')}
                      </NativeText>
                    </Pressable>

                    <Pressable
                      onPress={() => onTabChange('articles')}
                      hitSlop={6}
                      style={styles.stat}
                      accessibilityRole="button"
                    >
                      <NativeText variant="bodyStrong" tabularNums>
                        {formatProfileMetric(articlesTotal, locale)}
                      </NativeText>
                      <NativeText variant="caption" tone="secondary">
                        {t('profile.articles', 'articles')}
                      </NativeText>
                    </Pressable>
                  </View>

                  {/* Pilule « S'abonner » vers NativeSheet quand des formules payantes existent */}
                  {!isOwn && tiers.length > 0 ? (
                    <View style={styles.subscribePillWrap}>
                      <NativeButton
                        label={t('profile.subscribe_cta', 'S’abonner aux formules')}
                        icon={<Sparkles size={15} color={palette.primary} strokeWidth={2} />}
                        onPress={() => {
                          playHaptic('Light');
                          setSubscribeError(null);
                          setTiersSheetOpen(true);
                        }}
                        variant="outline"
                        size="sm"
                        style={[styles.subscribePill, { borderColor: palette.primary }]}
                      />
                    </View>
                  ) : null}

                  {/* Carte Créateur inline « Privé pour vous » (invisible si !isCreator) */}
                  {isOwn && isCreator ? (
                    <View style={styles.creatorCardWrap}>
                      <ProfileCreatorCard />
                    </View>
                  ) : null}
                </View>

                {/* Barre d'onglets inline (jamais chevauchée par la carte créateur) */}
                <View style={styles.tabsPlaceholder} onLayout={onTabsPlaceholderLayout}>
                  <NativeStickyTabs
                    items={stickyTabItems}
                    value={profileTab}
                    onChange={onTabChange}
                    scrollable={stickyTabItems.length > 3}
                  />
                </View>
              </View>
            </View>
          }
          ListEmptyComponent={renderEmpty}
          ListFooterComponent={listState.hasMore ? <NativeLoadingState inline /> : null}
          contentContainerStyle={[styles.content, { paddingBottom: bottomPadding }]}
        />
      </EdgeFadeView>

      {/* ─── Onglets sticky synchronisés sur le thread UI ─── */}
      {tabsMeasured ? (
        <Animated.View style={[styles.stickyTabsOverlay, stickyTabsStyle]} pointerEvents="box-none">
          <NativeStickyTabs
            items={stickyTabItems}
            value={profileTab}
            onChange={onTabChange}
            scrollable={stickyTabItems.length > 3}
          />
        </Animated.View>
      ) : null}

      {/* ─── Header flottant verre liquide qui apparaît au repli de la bannière ─── */}
      <View style={[styles.glassHeaderRoot, { height: headerHeight }]} pointerEvents="box-none">
        <Animated.View style={[StyleSheet.absoluteFill, glassHeaderBgStyle]} pointerEvents="none">
          <NativeGlassSurface
            tier="chrome"
            borderRadius={0}
            colorScheme={scheme}
            style={[styles.glassHeaderSurface, { borderBottomColor: palette.border }]}
          />
        </Animated.View>

        <View style={[styles.glassHeaderRow, { paddingTop: insets.top }]} pointerEvents="box-none">
          <View style={styles.headerSideSlot} pointerEvents="box-none">
            {!isTabRoot ? (
              <LiquidElasticButton
                size={CHROME_METRICS.buttonSize}
                borderRadius={CHROME_METRICS.buttonRadius}
                onPress={() => {
                  if (onNavigateBack) onNavigateBack();
                  else router.back();
                }}
                accessibilityLabel={t('common.back', 'Retour')}
                icon={
                  <ChevronLeft
                    size={CHROME_METRICS.iconSize}
                    color={palette.text}
                    strokeWidth={2.2}
                  />
                }
              />
            ) : null}
          </View>

          <Animated.View style={[styles.headerTitleWrap, headerTitleStyle]} pointerEvents="none">
            <NativeText variant="subheading" numberOfLines={1} align="center">
              {profile.name || handle}
            </NativeText>
            <NativeText
              variant="micro"
              tone="secondary"
              tabularNums
              numberOfLines={1}
              align="center"
            >
              {headerSubtitle}
            </NativeText>
          </Animated.View>

          <View style={styles.headerRightGroup} pointerEvents="box-none">
            {isOwn ? (
              <LiquidElasticButton
                size={CHROME_METRICS.buttonSize}
                borderRadius={CHROME_METRICS.buttonRadius}
                onPress={() => router.push('/settings')}
                accessibilityLabel={t('profile.settings', 'Paramètres')}
                icon={
                  <Settings
                    size={CHROME_METRICS.iconSize - 1}
                    color={palette.text}
                    strokeWidth={2}
                  />
                }
              />
            ) : (
              <>
                <ProfileMenuButton
                  username={handle}
                  isOwn={false}
                  targetUserId={profile.ownerUserId ?? null}
                  trigger={
                    <NativeGlassSurface
                      tier="chrome"
                      interactive
                      colorScheme={scheme}
                      borderRadius={CHROME_METRICS.buttonRadius}
                      containerStyle={styles.headerGlassTrigger}
                      style={styles.headerGlassTrigger}
                    >
                      <Ellipsis
                        size={CHROME_METRICS.iconSize - 1}
                        color={palette.text}
                        strokeWidth={2}
                      />
                    </NativeGlassSurface>
                  }
                />
                {/* Pilule Suivre compacte au bord droit uniquement après le repli de la bio */}
                {stickyFollowInteractive ? (
                  <Animated.View
                    entering={reduceMotion ? undefined : FadeIn.duration(180)}
                    exiting={reduceMotion ? undefined : FadeOut.duration(140)}
                  >
                    <Pressable
                      onPress={() => void toggleFollow()}
                      disabled={followBusy}
                      accessibilityRole="button"
                      accessibilityLabel={
                        isFollowing
                          ? t('profile.following', 'Abonné')
                          : followRequested
                            ? t('profile.requested', 'Demandé')
                            : t('profile.follow', 'Suivre')
                      }
                      style={({ pressed }) => [
                        styles.stickyFollowPill,
                        {
                          backgroundColor: isFollowing ? palette.surfaceElevated : palette.text,
                          borderColor: palette.border,
                          borderWidth: isFollowing ? StyleSheet.hairlineWidth : 0,
                        },
                        pressed && styles.iconPressed,
                      ]}
                    >
                      <NativeText
                        variant="footnoteStrong"
                        color={isFollowing ? palette.text : palette.background}
                        numberOfLines={1}
                      >
                        {isFollowing
                          ? t('profile.following', 'Abonné')
                          : followRequested
                            ? t('profile.requested', 'Demandé')
                            : t('profile.follow', 'Suivre')}
                      </NativeText>
                    </Pressable>
                  </Animated.View>
                ) : null}
              </>
            )}
          </View>
        </View>
      </View>

      {/* ─── Formules payantes en NativeSheet ─── */}
      {!isOwn && tiers.length > 0 ? (
        <ProfileTiersSheet
          visible={tiersSheetOpen}
          publicationName={profile.name || handle}
          tiers={tiers}
          subscribingKey={subscribing}
          error={subscribeError}
          onSubscribe={(tierId, interval) => void subscribe(tierId, interval)}
          onClose={() => setTiersSheetOpen(false)}
        />
      ) : null}
    </View>
  );
}

function SavedBookmarkRow({ item }: { item: BookmarkItem }) {
  const { palette } = useNativeTheme();
  return (
    <Pressable
      onPress={() => {
        playHaptic('Light');
        router.push({
          pathname: '/article/[slug]',
          params: { slug: item.articleSlug, publisherId: item.publisherId },
        });
      }}
      accessibilityRole="button"
      accessibilityLabel={item.articleTitle}
      style={({ pressed }) => [
        styles.savedRow,
        {
          backgroundColor: pressed ? palette.surfaceSelected : palette.background,
          borderBottomColor: palette.border,
        },
      ]}
    >
      <View style={styles.savedBody}>
        <NativeText variant="caption" tone="secondary" numberOfLines={1}>
          {item.publisherName}
        </NativeText>
        <NativeText variant="bodyStrong" numberOfLines={2}>
          {item.articleTitle}
        </NativeText>
        <View style={styles.savedMeta}>
          <NativeText variant="micro" tone="secondary" tabularNums>
            {`${item.readingTime} ${t('article.min_read', 'min')}`}
          </NativeText>
          {item.isPremium ? <Lock size={12} color={palette.textSecondary} strokeWidth={2} /> : null}
        </View>
      </View>
      <Bookmark size={16} color={palette.primary} fill={palette.primary} strokeWidth={1.9} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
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
    flexGrow: 1,
  },
  headerWrapper: {
    position: 'relative',
  },
  coverSlot: {
    width: '100%',
    zIndex: 1,
  },
  coverAnimated: {
    width: '100%',
    overflow: 'hidden',
  },
  coverImage: {
    width: '100%',
    height: '100%',
  },
  profileBody: {
    zIndex: 2,
  },
  avatarRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    paddingHorizontal: Spacing.three,
    marginTop: -40,
    zIndex: 3,
  },
  avatarAnimated: {
    zIndex: 3,
  },
  actionWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: Spacing.two,
    flexShrink: 1,
    paddingBottom: 2,
  },
  pillButton: {
    borderRadius: NATIVE_RADII.pill,
  },
  identity: {
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
    gap: 6,
  },
  profileName: {
    fontSize: 23,
    lineHeight: 28,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  bio: {
    marginTop: 2,
    lineHeight: 21,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 2,
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.four,
    marginTop: Spacing.two,
  },
  stat: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 4,
  },
  subscribePillWrap: {
    marginTop: Spacing.two,
    alignSelf: 'flex-start',
  },
  subscribePill: {
    borderRadius: NATIVE_RADII.pill,
  },
  creatorCardWrap: {
    marginTop: Spacing.three,
  },
  tabsPlaceholder: {
    marginTop: Spacing.three,
    minHeight: TABS_HEIGHT,
  },
  stickyTabsOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 40,
  },
  glassHeaderRoot: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 60,
  },
  glassHeaderSurface: {
    flex: 1,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  glassHeaderRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
  },
  headerSideSlot: {
    width: CHROME_METRICS.buttonSize,
    height: CHROME_METRICS.buttonSize,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerGlassTrigger: {
    width: CHROME_METRICS.buttonSize,
    height: CHROME_METRICS.buttonSize,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerRightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 8,
    minWidth: CHROME_METRICS.buttonSize,
  },
  stickyFollowPill: {
    height: 32,
    paddingHorizontal: 14,
    borderRadius: NATIVE_RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitleWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
    gap: 1,
  },
  iconPressed: {
    opacity: 0.72,
  },
  tabStateWrap: {
    paddingVertical: Spacing.four,
    paddingHorizontal: Spacing.three,
  },
  savedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  savedBody: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  savedMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
});

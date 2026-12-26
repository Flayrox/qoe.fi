import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  Platform,
  Pressable,
  RefreshControl,
  Share,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';

import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import {
  BarChart3,
  Bookmark,
  Check,
  Crown,
  Ellipsis,
  Flag,
  Highlighter,
  Link2,
  MessageCircle,
  Pencil,
  Quote,
  Share as ShareIcon,
  ShieldCheck,
  Type,
  UserCheck,
  UserPlus,
} from 'lucide-react-native';
import Animated, {
  Easing,
  runOnJS,
  runOnUI,
  scrollTo,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ArticleBody } from '@/components/article/ArticleBody';
import { HighlightActionsPopover } from '@/components/article/highlight-actions-popover';
import type { HighlightLike, SelectionInfo } from '@/components/article/html-blocks-core';
import { SelectionPopover } from '@/components/article/selection-popover';
import { SimilarArticles } from '@/components/article/similar-articles';
import { CustomSubHeader } from '@/components/header/CustomSubHeader';
import { LiquidElasticButton } from '@/components/liquid-tab-bar/LiquidElasticButton';
import {
  NATIVE_RADII,
  NATIVE_SPACING,
  NativeAvatar,
  NativeBadge,
  NativeButton,
  NativeCard,
  NativeDivider,
  NativeErrorState,
  NativeFilterChip,
  NativeGlassSurface,
  NativeInlineMessage,
  NativeKeyboardStickyView,
  NativeLoadingState,
  NativeSegmentedControl,
  NativeSheet,
  NativeText,
  NativeTextField,
  NativeUserHandle,
  ReportSheet,
  Toast,
  useNativeTheme,
} from '@/components/ui';
import { ArticleAnnotations } from '@/features/article/article-annotations';
import { ArticleCommentComposer, ArticleComments } from '@/features/article/article-comments';
import { readCachedArticle, writeCachedArticle } from '@/features/article/article-offline';
import { buildArticleShareMessage, buildArticleShareUrl } from '@/features/article/article-share';
import { useArticleAnalytics } from '@/features/article/use-article-analytics';
import { useAuth } from '@/features/auth/auth-provider';
import { useMe } from '@/hooks/use-me';
import {
  USER_SETTINGS_QUERY_KEY,
  useReduceMotion,
  useUserSettings,
} from '@/hooks/use-user-settings';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { flushPendingHighlights, usePendingHighlightCreates } from '@/lib/highlight-queue';
import { toLocalHighlight } from '@/lib/highlight-queue-core';
import { t } from '@/lib/i18n';
import { normalizeFontScale } from '@/lib/typography';
import { formatCompactCount, formatDate, formatDateTime } from '@qoe/formatters';
import { getI18n } from '@qoe/i18n/core';
import { feedKeys, type ArticleData } from '@qoe/sdk/mobile';

// =====================================================================
// 📖 ArticleScreen — Lecteur d'article immersif (v2)
// =====================================================================
// - Surface de lecture 100 % opaque sans verre (noir OLED / blanc clair),
//   typographie éditoriale **Newsreader** généreuse.
// - Barre de progression 2px vermillon collée sous la status bar, pilotée
//   100 % sur le UI thread (`useAnimatedScrollHandler`).
// - Mode immersif : header + toolbar basse s'effacent doucement en
//   descente (`scrollY > 120`) et reviennent instantanément au scroll-up
//   (`deltaY < -6`) ou au tap simple sur une zone neutre.
// - Toolbar flottante Liquid Glass basse (`NativeGlassSurface tier="chrome"`)
//   à 5 actions : Annotations · Discussion · Aa · Signet · Partager.
// - Facette Créateur inline discrète (`Modifier · Modérer · Statistiques`)
//   quand l'utilisateur connecté est l'auteur (`isOwn`).
// =====================================================================

const FONT_SCALE_OPTIONS = [90, 100, 110, 125] as const;
const IMMERSIVE_THRESHOLD = 120;
const SCROLL_DELTA_TRIGGER = 6;

type ArticleWithOptionalFields = ArticleData & {
  subtitle?: string | null;
  excerpt?: string | null;
  allowPublicAnnotations?: boolean;
  author: ArticleData['author'] & { isCertified?: boolean };
  publisher:
    | (NonNullable<ArticleData['publisher']> & {
        customDomain?: string | null;
        logoUrl?: string | null;
      })
    | null;
};

export function ArticleScreen({
  slug,
  publisherId,
  spotlight = null,
}: {
  slug: string;
  publisherId: string;
  /** 🔦 Passage à mettre en avant (deep-link citation → article, 6-d). */
  spotlight?: { start: number; end: number; sha: string } | null;
}) {
  const { palette, scheme } = useNativeTheme();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const reduceMotion = useReduceMotion();
  const { session } = useAuth();
  const { data: me } = useMe();
  const { data: userSettings } = useUserSettings();
  const queryClient = useQueryClient();

  const fontScalePercent =
    typeof userSettings?.fontScale === 'number' && Number.isFinite(userSettings.fontScale)
      ? userSettings.fontScale
      : 100;
  const fontScale = normalizeFontScale(fontScalePercent);

  const locale = getI18n().locale || 'fr';
  const myId = session?.user?.id ?? me?.id ?? null;
  const cacheScope = myId ?? 'anonymous';

  const contentTopPadding = insets.top + 66;
  const contentBottomPadding = insets.bottom + 100;

  const [cachedArticle, setCachedArticle] = useState<{
    article: ArticleData;
    cachedAt: number;
  } | null>(null);

  // ── UI thread scroll state (progress + mode immersif)
  const scrollY = useSharedValue(0);
  const lastScrollY = useSharedValue(0);
  const lastReportedMetricsY = useSharedValue(-999);
  const progress = useSharedValue(0);
  const isScrollingDown = useSharedValue(false);
  const scrollRef = useAnimatedRef<Animated.ScrollView>();

  const contentNodeRef = useRef<ComponentRef<typeof View> | null>(null);
  const contentRef = useCallback((node: ComponentRef<typeof View> | null) => {
    contentNodeRef.current = node;
  }, []);

  const onScrollMetricsRef = useRef<
    (event: {
      nativeEvent: {
        contentOffset: { y: number };
        contentSize: { height: number };
        layoutMeasurement: { height: number };
      };
    }) => void
  >(() => {});

  const forwardScrollMetrics = useCallback((y: number, contentH: number, layoutH: number) => {
    onScrollMetricsRef.current({
      nativeEvent: {
        contentOffset: { y },
        contentSize: { height: contentH },
        layoutMeasurement: { height: layoutH },
      },
    });
  }, []);

  const scrollHandler = useAnimatedScrollHandler({
    onScroll: (event) => {
      const y = event.contentOffset.y;
      const contentH = event.contentSize.height;
      const layoutH = event.layoutMeasurement.height;
      const maxScroll = Math.max(1, contentH - layoutH);
      const dy = y - lastScrollY.value;

      scrollY.value = y;
      progress.value = Math.min(1, Math.max(0, y / maxScroll));

      if (y <= IMMERSIVE_THRESHOLD) {
        isScrollingDown.value = false;
      } else if (dy > SCROLL_DELTA_TRIGGER) {
        isScrollingDown.value = true;
      } else if (dy < -SCROLL_DELTA_TRIGGER) {
        isScrollingDown.value = false;
      }

      lastScrollY.value = y;

      if (Math.abs(y - lastReportedMetricsY.value) >= 24 || y <= 0 || y >= maxScroll - 8) {
        lastReportedMetricsY.value = y;
        runOnJS(forwardScrollMetrics)(y, contentH, layoutH);
      }
    },
  });

  const progressBarStyle = useAnimatedStyle(() => ({
    transform: [{ scaleX: progress.value }],
  }));

  const toolbarAnimatedStyle = useAnimatedStyle(() => {
    const visible = !isScrollingDown.value;
    const duration = reduceMotion ? 0 : 200;
    return {
      opacity: withTiming(visible ? 1 : 0, {
        duration,
        easing: Easing.bezier(0.25, 0.1, 0.25, 1),
      }),
      transform: reduceMotion
        ? []
        : [
            {
              translateY: withTiming(visible ? 0 : 88, {
                duration,
                easing: Easing.bezier(0.25, 0.1, 0.25, 1),
              }),
            },
          ],
    };
  });

  const toggleChrome = useCallback(() => {
    runOnUI(() => {
      'worklet';
      if (scrollY.value <= IMMERSIVE_THRESHOLD) {
        isScrollingDown.value = false;
        return;
      }
      isScrollingDown.value = !isScrollingDown.value;
    })();
  }, [isScrollingDown, scrollY]);

  // 🔦 Deep-link (6-d)
  const onSpotlightMeasured = useCallback(
    (tokenWindowY: number) => {
      const contentNode = contentNodeRef.current;
      if (!contentNode) return;
      contentNode.measureInWindow((_x: number, contentWindowY: number) => {
        const yInContent = contentTopPadding + (tokenWindowY - contentWindowY) + scrollY.value;
        runOnUI(() => {
          'worklet';
          scrollTo(scrollRef, 0, Math.max(0, yInContent - 150), true);
        })();
      });
    },
    [contentTopPadding, scrollY, scrollRef]
  );

  // Dernière version enregistrée localement
  useEffect(() => {
    let cancelled = false;
    setCachedArticle(null);
    void readCachedArticle(cacheScope, publisherId, slug).then((entry) => {
      if (!cancelled) setCachedArticle(entry);
    });
    return () => {
      cancelled = true;
    };
  }, [cacheScope, publisherId, slug]);

  const {
    data: networkData,
    isPending,
    isError,
    isRefetching,
    refetch,
  } = useQuery({
    queryKey: [...feedKeys.all, 'article', slug, publisherId, cacheScope],
    queryFn: async () => {
      const res = await apiClient.getArticle(slug, publisherId);
      if (!res.ok) throw new Error(res.error);
      void writeCachedArticle(cacheScope, publisherId, slug, res.data);
      return res.data;
    },
  });

  const rawData = networkData ?? cachedArticle?.article;
  const data = rawData as ArticleWithOptionalFields | undefined;
  const usingOfflineCache = Boolean(cachedArticle && !networkData && isError);
  const articleId = data?.id;
  const articleLocked = Boolean(data && (data.isTruncated || !data.accessGranted));

  // Paywall tiers
  const tiersQuery = useQuery({
    queryKey: ['billing-tiers', publisherId],
    queryFn: async () => {
      const res = await apiClient.getBillingTiers(publisherId);
      if (!res.ok) {
        throw new Error(
          res.error || t('article.subscribe_error', 'Paiement indisponible pour le moment.')
        );
      }
      return res.data.tiers ?? [];
    },
    enabled: articleLocked && Boolean(publisherId),
    staleTime: 300_000,
  });

  const [subscribeOpen, setSubscribeOpen] = useState(false);
  const [billingInterval, setBillingInterval] = useState<'month' | 'year'>('month');
  const [checkoutBusy, setCheckoutBusy] = useState<string | null>(null);
  const [subscribeError, setSubscribeError] = useState<string | null>(null);

  // Sheets & menus flottants
  const [annotationsSheetOpen, setAnnotationsSheetOpen] = useState(false);
  const [commentsSheetOpen, setCommentsSheetOpen] = useState(false);
  const [textSettingsOpen, setTextSettingsOpen] = useState(false);
  const [shareSheetOpen, setShareSheetOpen] = useState(false);
  const [quoteSheetOpen, setQuoteSheetOpen] = useState(false);
  const [quoteCommentary, setQuoteCommentary] = useState('');
  const [quoteBusy, setQuoteBusy] = useState(false);
  const [moreSheetOpen, setMoreSheetOpen] = useState(false);
  const [statsSheetOpen, setStatsSheetOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);

  // Sélection & tap sur surlignage
  const [selection, setSelection] = useState<SelectionInfo | null>(null);
  const [highlightTap, setHighlightTap] = useState<{
    highlight: HighlightLike;
    point: { x: number; y: number };
  } | null>(null);
  const [scrollLock, setScrollLock] = useState(false);

  const handleSelect = useCallback((info: SelectionInfo | null) => {
    setSelection(info);
    setHighlightTap(null);
  }, []);

  const handleHighlightPress = useCallback(
    (highlight: HighlightLike, point: { x: number; y: number }) => {
      setSelection(null);
      setHighlightTap({ highlight, point });
    },
    []
  );

  // Surlignages inline (publics + les miens) — partagé avec la toolbar & sheet
  const { data: highlights } = useQuery({
    queryKey: ['highlights', articleId ?? ''],
    queryFn: async () => {
      if (!articleId) return [];
      const res = await apiClient.getArticleHighlights(articleId);
      if (!res.ok) return [];
      return res.data;
    },
    enabled: Boolean(articleId),
  });

  // Compteur de commentaires (cache partagé avec ArticleComments)
  const commentsCountQuery = useQuery({
    queryKey: ['article-comments-count', articleId ?? ''],
    queryFn: async () => {
      if (!articleId) return 0;
      const res = await apiClient.getArticleComments(articleId, { limit: 1 });
      if (!res.ok) return 0;
      return res.data.totalCount ?? res.data.items?.length ?? 0;
    },
    enabled: Boolean(articleId) && !articleLocked,
    staleTime: 30_000,
  });

  const cachedCommentsData = queryClient.getQueryData<{
    pages?: { totalCount?: number; items?: unknown[] }[];
  }>(['article-comments', articleId ?? '']);
  const commentsCount = cachedCommentsData?.pages?.[0]?.totalCount ?? commentsCountQuery.data ?? 0;

  const pendingCreates = usePendingHighlightCreates(articleId ?? '');

  // Document canonique (jamais sur un article verrouillé)
  const { data: canonicalDocument } = useQuery({
    queryKey: ['article-document', articleId ?? ''],
    queryFn: async () => {
      if (!articleId) return null;
      const res = await apiClient.getArticleDocument(articleId);
      if (!res.ok) return null;
      return res.data;
    },
    enabled: Boolean(articleId) && !articleLocked,
  });

  const mergedHighlights = useMemo(() => {
    const locals = pendingCreates.map((p) =>
      toLocalHighlight(p, myId ?? undefined, canonicalDocument ?? null)
    );
    return [...locals, ...(highlights ?? [])];
  }, [pendingCreates, highlights, myId, canonicalDocument]);

  const annotationsCount = useMemo(
    () =>
      (highlights ?? []).filter(
        (item) => item.isPublic || (myId !== null && item.readerId === myId)
      ).length,
    [highlights, myId]
  );

  // Détermine si l'utilisateur connecté est l'auteur
  const isOwn = Boolean(
    data &&
    myId &&
    (data.author?.id === myId ||
      (me?.username && data.author?.username && me.username === data.author.username))
  );

  // Statistiques réelles de l'article (chargées à l'ouverture de la sheet créateur)
  const statsQuery = useQuery({
    queryKey: ['article-reading-stats', articleId ?? ''],
    queryFn: async () => {
      if (!articleId) return null;
      const res = await apiClient.getArticleReadingSessions(articleId, { period: '30d' });
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
    enabled: Boolean(articleId) && isOwn && statsSheetOpen,
    staleTime: 30_000,
  });

  // État Suivre sur la byline
  const authorUsername = data?.author?.username ?? null;
  const followTargetId = data?.publisher?.id || data?.author?.id || null;
  const [followingOverride, setFollowingOverride] = useState<boolean | null>(null);

  const authorProfileQuery = useQuery({
    queryKey: ['article-author-profile', authorUsername ?? ''],
    queryFn: async () => {
      if (!authorUsername) return null;
      const res = await apiClient.getUserProfile(authorUsername);
      if (!res.ok) return null;
      return res.data;
    },
    enabled: Boolean(authorUsername) && Boolean(myId) && !isOwn,
    staleTime: 60_000,
  });

  const isFollowing = followingOverride ?? Boolean(authorProfileQuery.data?.isFollowing);

  const followMutation = useMutation({
    mutationFn: async (targetId: string) => {
      const res = await apiClient.toggleFollowUser(targetId);
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
    onMutate: () => {
      playHaptic('Medium');
      setFollowingOverride((prev) => !(prev ?? Boolean(authorProfileQuery.data?.isFollowing)));
    },
    onError: () => {
      setFollowingOverride(null);
      Toast.show(t('article.follow_error', 'Action impossible pour le moment.'), 'error');
    },
    onSuccess: (res) => {
      setFollowingOverride(res.following);
      void queryClient.invalidateQueries({
        queryKey: ['article-author-profile', authorUsername ?? ''],
      });
      void queryClient.invalidateQueries({ queryKey: feedKeys.all });
    },
  });

  // Synchro des surlignages hors-ligne à l'ouverture
  useEffect(() => {
    void flushPendingHighlights();
  }, [articleId]);

  // Mesure de lecture (Umami + Go)
  const { onScrollMetrics } = useArticleAnalytics({
    articleId,
    slug,
    readingTimeMinutes: data?.readingTime ?? 5,
    enabled: Boolean(articleId),
  });
  useEffect(() => {
    onScrollMetricsRef.current = onScrollMetrics;
  }, [onScrollMetrics]);

  // État Signet
  const [bookmarked, setBookmarked] = useState(false);
  const bookmark = useMutation({
    mutationFn: async (id: string) => {
      const res = await apiClient.toggleBookmark(id, 'article');
      if (!res.ok) throw new Error(res.error);
      return res.data.bookmarked;
    },
    onMutate: () => {
      playHaptic('Medium');
      setBookmarked((v) => !v);
    },
    onError: () => {
      setBookmarked((v) => !v);
      Toast.show(t('article.bookmark_error', 'Sauvegarde impossible.'), 'error');
    },
    onSuccess: (next) => {
      setBookmarked(next);
      void queryClient.invalidateQueries({ queryKey: ['library', 'bookmarks'] });
      Toast.show(
        next
          ? t('article.bookmark_saved', 'Article sauvegardé')
          : t('article.bookmark_removed', 'Retiré des signets'),
        'success'
      );
    },
  });

  useEffect(() => {
    if (!articleId) return;
    let cancelled = false;
    void (async () => {
      try {
        const b = await apiClient.getBookmarks({ limit: 100 });
        if (!cancelled && b.ok) {
          setBookmarked(b.data.some((item) => item.articleId === articleId));
        }
      } catch {
        // réseau indisponible
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [articleId]);

  // Réglage rapide `Aa` (fontScale optimiste + persisté serveur)
  const updateFontScale = async (percent: (typeof FONT_SCALE_OPTIONS)[number]) => {
    playHaptic('Selection');
    const previous = queryClient.getQueryData(USER_SETTINGS_QUERY_KEY);
    queryClient.setQueryData(
      USER_SETTINGS_QUERY_KEY,
      (old: Record<string, unknown> | undefined) => ({
        ...(old ?? {}),
        fontScale: percent,
      })
    );
    try {
      const res = await apiClient.updateUserSettings({ fontScale: percent });
      if (!res.ok) {
        queryClient.setQueryData(USER_SETTINGS_QUERY_KEY, previous);
        Toast.show(t('article.text_scale_error', 'Impossible d’enregistrer la taille.'), 'error');
      }
    } catch {
      queryClient.setQueryData(USER_SETTINGS_QUERY_KEY, previous);
      Toast.show(t('article.text_scale_error', 'Impossible d’enregistrer la taille.'), 'error');
    }
  };

  // Stripe Checkout dans le navigateur
  const openCheckout = async (tierId?: string) => {
    if (checkoutBusy) return;
    setSubscribeError(null);
    setCheckoutBusy(tierId ?? 'plus');
    try {
      const res = tierId
        ? await apiClient.startCheckout({
            plan: 'publication',
            publisherId,
            tierId,
            interval: billingInterval,
          })
        : await apiClient.startCheckout({ plan: 'plus' });
      if (!res.ok || !res.data?.url) {
        setSubscribeError(
          (!res.ok && res.error) ||
            t('article.subscribe_error', 'Paiement indisponible pour le moment.')
        );
        return;
      }
      await WebBrowser.openBrowserAsync(res.data.url);
    } catch {
      setSubscribeError(t('article.subscribe_error', 'Paiement indisponible pour le moment.'));
    } finally {
      setCheckoutBusy(null);
    }
  };

  if (!data && isPending) {
    return (
      <View style={[styles.container, { backgroundColor: palette.background }]}>
        <CustomSubHeader title={t('article.title', 'Article')} />
        <NativeLoadingState
          label={t('article.loading', 'Chargement de l’article…')}
          style={{ paddingTop: contentTopPadding + 12 }}
        />
      </View>
    );
  }

  if (!data) {
    return (
      <View style={[styles.container, { backgroundColor: palette.background }]}>
        <CustomSubHeader title={t('article.title', 'Article')} />
        <View style={styles.center}>
          <NativeErrorState
            message={t('article.error', 'Impossible de charger l’article')}
            onRetry={() => void refetch()}
            retryLabel={t('common.retry', 'Réessayer')}
            style={styles.noHorizontalMargin}
          />
        </View>
      </View>
    );
  }

  const isLocked = data.isTruncated || !data.accessGranted;
  const articleShareUrl = buildArticleShareUrl({
    slug: data.slug || slug,
    title: data.title,
    canonicalUrl: data.canonicalUrl,
    publisher: data.publisher,
    originPublisher: data.originPublisher,
  });

  const handleSystemShare = async () => {
    setShareSheetOpen(false);
    playHaptic('Light');
    try {
      if (Platform.OS === 'web') {
        const webNavigator =
          typeof navigator !== 'undefined'
            ? (navigator as unknown as {
                share?: (payload: { title?: string; url?: string }) => Promise<void>;
              })
            : undefined;
        if (webNavigator?.share) {
          await webNavigator.share({ title: data.title, url: articleShareUrl });
          return;
        }
        await Clipboard.setStringAsync(articleShareUrl);
        Toast.show(t('article.link_copied', 'Lien copié.'), 'success');
        return;
      }
      await Share.share(
        Platform.OS === 'ios'
          ? { title: data.title, url: articleShareUrl }
          : { title: data.title, message: buildArticleShareMessage(data.title, articleShareUrl) }
      );
    } catch (err) {
      const name = (err as { name?: string } | null)?.name;
      if (name === 'AbortError' || name === 'ShareCanceledError') return;
      Toast.show(t('article.share_error', 'Partage impossible pour le moment.'), 'error');
    }
  };

  const handleCopyLink = async () => {
    setShareSheetOpen(false);
    setMoreSheetOpen(false);
    playHaptic('Light');
    try {
      await Clipboard.setStringAsync(articleShareUrl);
      Toast.show(t('article.link_copied', 'Lien copié.'), 'success');
    } catch {
      Toast.show(t('article.copy_error', 'Copie impossible pour le moment.'), 'error');
    }
  };

  const handleSubmitArticleQuote = async () => {
    if (quoteBusy) return;
    playHaptic('Medium');
    setQuoteBusy(true);
    try {
      const res = await apiClient.createThought(quoteCommentary.trim(), {
        quotedArticleId: data.id,
        quotedExcerpt: data.title,
      });
      if (!res.ok) {
        Toast.show(res.error || t('article.selection_error', "Impossible d'envoyer"), 'error');
        return;
      }
      setQuoteCommentary('');
      setQuoteSheetOpen(false);
      void queryClient.invalidateQueries({ queryKey: feedKeys.all });
      Toast.show(t('article.quote_done', 'Article cité dans une pensée.'), 'success');
    } catch {
      Toast.show(t('article.selection_error', "Impossible d'envoyer"), 'error');
    } finally {
      setQuoteBusy(false);
    }
  };

  const articleAllowsPublicAnnotations = data.allowPublicAnnotations !== false;
  const tiers = tiersQuery.data ?? [];
  const hasYearlyTier = tiers.some(
    (tier) => typeof tier.yearlyPriceCents === 'number' && tier.yearlyPriceCents > 0
  );
  const formatPrice = (cents: number) => `${(cents / 100).toFixed(2).replace('.', ',')} €`;

  const authorName =
    data.author?.name ||
    data.author?.username ||
    data.publisher?.name ||
    t('article.author_fallback', 'Auteur');
  const authorCertified = Boolean(data.author?.isCertified);
  const showPublication = Boolean(
    data.publisher?.name && data.publisher.name.toLowerCase() !== authorName.toLowerCase()
  );
  const subtitle = (data.subtitle || data.excerpt || '').trim();
  const dateLabel = formatDate(
    data.createdAt,
    { day: 'numeric', month: 'long', year: 'numeric' },
    locale
  );

  const stats = statsQuery.data;

  return (
    <View style={[styles.container, { backgroundColor: palette.background }]}>
      {/* ─── Barre de progression fine 2px (UI thread Reanimated 4) ─── */}
      <View
        pointerEvents="none"
        style={[styles.progressTrack, { top: insets.top, backgroundColor: palette.border }]}
      >
        <Animated.View
          style={[styles.progressFill, { backgroundColor: palette.primary }, progressBarStyle]}
        />
      </View>

      {/* ─── Header flottant Liquid Glass (sans doublon Signet) ─── */}
      <CustomSubHeader
        title={data.title}
        subtitle={authorName}
        scrollY={scrollY}
        isScrollingDown={isScrollingDown}
        showTitleOnScrollOnly
        scrollThreshold={80}
        rightComponent={
          <LiquidElasticButton
            size={42}
            borderRadius={21}
            onPress={() => {
              playHaptic('Light');
              setMoreSheetOpen(true);
            }}
            accessibilityLabel={t('article.more_options', 'Options de l’article')}
            icon={<Ellipsis size={20} color={palette.text} strokeWidth={2} />}
          />
        }
      />

      {/* ─── Surface de lecture 100 % opaque sans verre ─── */}
      <Animated.ScrollView
        ref={scrollRef}
        style={{ backgroundColor: palette.background }}
        contentContainerStyle={[
          styles.content,
          { paddingTop: contentTopPadding, paddingBottom: contentBottomPadding },
        ]}
        onScroll={scrollHandler}
        scrollEventThrottle={16}
        scrollEnabled={!scrollLock}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={() => {
              playHaptic('Light');
              void refetch();
            }}
            tintColor={palette.primary}
            colors={[palette.primary]}
          />
        }
      >
        <View ref={contentRef} style={styles.contentInner} collapsable={false}>
          {usingOfflineCache && cachedArticle ? (
            <NativeCard
              variant="outlined"
              padding="sm"
              style={styles.offlineBanner}
              accessibilityLabel={t('article.offline_title', 'Version hors ligne')}
            >
              <View style={styles.offlineBannerText} accessible accessibilityLiveRegion="polite">
                <NativeText variant="footnoteStrong">
                  {t('article.offline_title', 'Version hors ligne')}
                </NativeText>
                <NativeText variant="caption" tone="secondary">
                  {t('article.offline_cached_at', 'Dernière version enregistrée le {date}.', {
                    date: formatDateTime(
                      new Date(cachedArticle.cachedAt).toISOString(),
                      undefined,
                      locale
                    ),
                  })}
                </NativeText>
              </View>
              <NativeButton
                label={t('common.retry', 'Réessayer')}
                variant="secondary"
                size="sm"
                loading={isRefetching}
                disabled={isRefetching}
                onPress={() => {
                  playHaptic('Light');
                  void refetch();
                }}
              />
            </NativeCard>
          ) : null}

          {/* Zone neutre : tap simple affiche/masque le chrome immersif */}
          <Pressable
            onPress={() => {
              if (!selection && !highlightTap) toggleChrome();
            }}
            style={styles.headerBlock}
          >
            {/* Badges discrets */}
            {data.category || data.isPremium ? (
              <View style={styles.badgeRow}>
                {data.category ? (
                  <NativeBadge
                    label={data.category.name}
                    tone="neutral"
                    size="sm"
                    textStyle={{ color: palette.primary }}
                  />
                ) : null}
                {data.isPremium ? (
                  <NativeBadge
                    label={t('article.premium', 'Premium')}
                    tone="neutral"
                    size="sm"
                    icon={<Crown size={12} color={palette.textSecondary} strokeWidth={2} />}
                  />
                ) : null}
              </View>
            ) : null}

            {/* Titre éditorial Newsreader */}
            <NativeText variant="editorialHero">{data.title}</NativeText>

            {subtitle ? (
              <NativeText variant="editorialSubtitle" tone="secondary" style={styles.subtitle}>
                {subtitle}
              </NativeText>
            ) : null}

            {/* Byline unifiée : Avatar + Identité (+ publication) + Suivre */}
            <View style={styles.byline}>
              <NativeAvatar
                user={{
                  id: data.author?.id,
                  name: authorName,
                  username: data.author?.username ?? undefined,
                  logoUrl: data.author?.logoUrl,
                }}
                size="feed"
              />
              <View style={styles.bylineText}>
                <NativeUserHandle
                  user={{
                    id: data.author?.id,
                    name: authorName,
                    username: data.author?.username ?? data.publisher?.slug,
                    isCertified: authorCertified,
                  }}
                  size="sm"
                  handle="hidden"
                  publication={
                    showPublication && data.publisher
                      ? {
                          name: data.publisher.name,
                          slug: data.publisher.slug,
                          logoUrl: data.publisher.logoUrl ?? undefined,
                        }
                      : null
                  }
                  publicationPrefix={t('article.in_publication', 'dans')}
                  numberOfLines={1}
                />
                <NativeText variant="caption" tone="secondary" tabularNums numberOfLines={1}>
                  {data.readingTime} {t('article.min_read', 'min de lecture')} · {dateLabel}
                </NativeText>
              </View>

              {!isOwn && followTargetId && myId ? (
                <NativeFilterChip
                  label={
                    isFollowing ? t('article.following', 'Suivi') : t('article.follow', 'Suivre')
                  }
                  selected={isFollowing}
                  tone={isFollowing ? 'monochrome' : 'brand'}
                  variant={isFollowing ? 'subtle' : 'outline'}
                  icon={
                    isFollowing ? (
                      <UserCheck size={13} color={palette.background} strokeWidth={2} />
                    ) : (
                      <UserPlus size={13} color={palette.text} strokeWidth={2} />
                    )
                  }
                  disabled={followMutation.isPending}
                  onPress={() => followMutation.mutate(followTargetId)}
                />
              ) : null}
            </View>
          </Pressable>

          {/* Facette Créateur inline discrète (papier chaud, zéro indigo) */}
          {isOwn ? (
            <View
              style={[
                styles.creatorBar,
                {
                  backgroundColor: palette.creatorSurface,
                  borderColor: palette.creatorBorder,
                },
              ]}
            >
              <Pressable
                onPress={() => {
                  playHaptic('Light');
                  router.push({
                    pathname: '/studio/articles/[id]',
                    params: { id: data.id },
                  });
                }}
                hitSlop={6}
                accessibilityRole="button"
                style={({ pressed }) => [styles.creatorAction, pressed && styles.pressed]}
              >
                <Pencil size={14} color={palette.primary} strokeWidth={2} />
                <NativeText variant="caption" color={palette.text}>
                  {t('article.creator_edit', 'Modifier')}
                </NativeText>
              </Pressable>

              <View style={[styles.creatorDivider, { backgroundColor: palette.creatorBorder }]} />

              <Pressable
                onPress={() => {
                  playHaptic('Light');
                  router.push('/studio/comments');
                }}
                hitSlop={6}
                accessibilityRole="button"
                style={({ pressed }) => [styles.creatorAction, pressed && styles.pressed]}
              >
                <ShieldCheck size={14} color={palette.textSecondary} strokeWidth={1.9} />
                <NativeText variant="caption" tone="secondary">
                  {t('article.creator_moderate', 'Modérer')}
                </NativeText>
              </Pressable>

              <View style={[styles.creatorDivider, { backgroundColor: palette.creatorBorder }]} />

              <Pressable
                onPress={() => {
                  playHaptic('Light');
                  setStatsSheetOpen(true);
                }}
                hitSlop={6}
                accessibilityRole="button"
                style={({ pressed }) => [styles.creatorAction, pressed && styles.pressed]}
              >
                <BarChart3 size={14} color={palette.textSecondary} strokeWidth={1.9} />
                <NativeText variant="caption" tone="secondary">
                  {t('article.creator_stats', 'Statistiques')}
                </NativeText>
              </Pressable>
            </View>
          ) : null}

          <NativeDivider style={styles.headerDivider} />

          {/* Contenu éditorial 100 % opaque */}
          {data.content ? (
            <View style={styles.body}>
              <View style={styles.articleWrap}>
                <ArticleBody
                  html={data.content}
                  fontScale={fontScale}
                  highlights={mergedHighlights}
                  document={canonicalDocument ?? undefined}
                  selection={selection}
                  onSelect={handleSelect}
                  onHighlightPress={handleHighlightPress}
                  onScrollLock={setScrollLock}
                  spotlight={spotlight}
                  onSpotlightMeasured={onSpotlightMeasured}
                />
                {selection && data.id ? (
                  <SelectionPopover
                    selection={selection}
                    articleId={data.id}
                    allowPublicAnnotations={articleAllowsPublicAnnotations}
                    onClose={() => setSelection(null)}
                  />
                ) : null}
                {highlightTap && data.id ? (
                  <HighlightActionsPopover
                    highlight={highlightTap.highlight}
                    articleId={data.id}
                    point={highlightTap.point}
                    allowPublicAnnotations={articleAllowsPublicAnnotations}
                    onClose={() => setHighlightTap(null)}
                  />
                ) : null}
              </View>
            </View>
          ) : null}

          {/* Accès rapide fin d'article vers les sheets Discussion / Annotations */}
          {!isLocked && data.id ? (
            <View style={styles.sheetTriggersRow}>
              <Pressable
                onPress={() => {
                  playHaptic('Light');
                  setCommentsSheetOpen(true);
                }}
                android_ripple={{ color: palette.scrim, borderless: false }}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.sheetTriggerCard,
                  {
                    backgroundColor: pressed ? palette.surfaceSelected : palette.surfaceElevated,
                    borderColor: palette.border,
                  },
                ]}
              >
                <MessageCircle size={17} color={palette.text} strokeWidth={1.85} />
                <NativeText variant="footnoteStrong" tabularNums>
                  {t('comments.title', 'Discussion')}
                  {commentsCount > 0 ? ` · ${formatCompactCount(commentsCount, { locale })}` : ''}
                </NativeText>
              </Pressable>

              <Pressable
                onPress={() => {
                  playHaptic('Light');
                  setAnnotationsSheetOpen(true);
                }}
                android_ripple={{ color: palette.scrim, borderless: false }}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.sheetTriggerCard,
                  {
                    backgroundColor: pressed ? palette.surfaceSelected : palette.surfaceElevated,
                    borderColor: palette.border,
                  },
                ]}
              >
                <Highlighter size={17} color={palette.text} strokeWidth={1.85} />
                <NativeText variant="footnoteStrong" tabularNums>
                  {t('annotations.title', 'Annotations')}
                  {annotationsCount > 0
                    ? ` · ${formatCompactCount(annotationsCount, { locale })}`
                    : ''}
                </NativeText>
              </Pressable>
            </View>
          ) : null}

          {/* Recommandations sémantiques */}
          {data.id ? <SimilarArticles articleId={data.id} /> : null}

          {/* Paywall */}
          {isLocked ? (
            <NativeCard variant="outlined" padding="lg" style={styles.paywall}>
              <NativeText variant="editorialTitle" align="center">
                {t('article.paywall_title', 'Contenu réservé aux abonnés')}
              </NativeText>
              <NativeText variant="footnote" tone="secondary" align="center">
                {t(
                  'article.paywall_body',
                  'Abonnez-vous pour lire la suite de cet article et soutenir l’auteur.'
                )}
              </NativeText>
              <NativeButton
                label={t('article.subscribe', 'S’abonner')}
                variant="primary"
                size="md"
                style={styles.subscribeButton}
                onPress={() => {
                  setSubscribeError(null);
                  setSubscribeOpen((value) => !value);
                }}
                disabled={checkoutBusy !== null}
              />
              {subscribeOpen ? (
                <View style={styles.subscribePanel}>
                  {tiersQuery.isPending ? (
                    <NativeLoadingState
                      label={t('article.subscribe_loading', 'Chargement des formules…')}
                      inline
                      size="small"
                    />
                  ) : tiers.length > 0 ? (
                    <>
                      {hasYearlyTier ? (
                        <NativeSegmentedControl
                          options={[
                            { key: 'month', label: t('article.billing_monthly', 'Mensuel') },
                            { key: 'year', label: t('article.billing_yearly', 'Annuel') },
                          ]}
                          value={billingInterval}
                          onChange={setBillingInterval}
                        />
                      ) : null}
                      {tiers.map((tier) => {
                        const priceCents =
                          billingInterval === 'year'
                            ? tier.yearlyPriceCents
                            : tier.monthlyPriceCents;
                        const available = typeof priceCents === 'number' && priceCents > 0;
                        return (
                          <NativeCard
                            key={tier.id}
                            variant="filled"
                            padding="md"
                            style={styles.tierCard}
                          >
                            <NativeText variant="bodyStrong">{tier.name}</NativeText>
                            {tier.description ? (
                              <NativeText variant="footnote" tone="secondary">
                                {tier.description}
                              </NativeText>
                            ) : null}
                            <NativeText variant="footnoteStrong" tabularNums>
                              {available
                                ? `${formatPrice(priceCents as number)} ${
                                    billingInterval === 'year'
                                      ? t('article.per_year', '/ an')
                                      : t('article.per_month', '/ mois')
                                  }`
                                : t(
                                    'article.tier_unavailable',
                                    'Tarif indisponible pour cette cadence'
                                  )}
                            </NativeText>
                            <NativeButton
                              label={t('article.subscribe_tier', 'S’abonner')}
                              onPress={() => void openCheckout(tier.id)}
                              variant="primary"
                              size="sm"
                              loading={checkoutBusy === tier.id}
                              disabled={!available || checkoutBusy !== null}
                            />
                          </NativeCard>
                        );
                      })}
                    </>
                  ) : (
                    <>
                      <NativeText variant="footnote" tone="secondary" align="center">
                        {t(
                          'article.subscribe_plus_hint',
                          'Cette publication n’a pas de formule active. Vous pouvez soutenir Qoe avec Plus.'
                        )}
                      </NativeText>
                      <NativeButton
                        label={t('article.subscribe_plus', 'S’abonner à Qoe Plus')}
                        onPress={() => void openCheckout()}
                        variant="primary"
                        size="md"
                        loading={checkoutBusy === 'plus'}
                        disabled={checkoutBusy !== null}
                      />
                    </>
                  )}
                  {subscribeError ? (
                    <NativeInlineMessage message={subscribeError} tone="danger" />
                  ) : null}
                </View>
              ) : null}
            </NativeCard>
          ) : null}
        </View>
      </Animated.ScrollView>

      {/* ─── Toolbar flottante basse Liquid Glass (5 actions) ─── */}
      <Animated.View
        pointerEvents="box-none"
        style={[styles.toolbarOuter, { bottom: insets.bottom + 12 }, toolbarAnimatedStyle]}
      >
        <NativeGlassSurface
          tier="chrome"
          borderRadius={NATIVE_RADII.pill}
          colorScheme={scheme}
          interactive
          style={styles.toolbarPill}
        >
          {/* 1. Annotations (N) */}
          <Pressable
            onPress={() => {
              playHaptic('Light');
              setAnnotationsSheetOpen(true);
            }}
            disabled={isLocked}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={t('annotations.title', 'Annotations')}
            style={({ pressed }) => [
              styles.toolbarAction,
              pressed && styles.toolbarPressed,
              isLocked && styles.toolbarDisabled,
            ]}
          >
            <Highlighter
              size={19}
              color={annotationsCount > 0 ? palette.primary : palette.text}
              strokeWidth={1.9}
            />
            {annotationsCount > 0 ? (
              <NativeText variant="counter" tone="secondary" tabularNums>
                {formatCompactCount(annotationsCount, { locale })}
              </NativeText>
            ) : null}
          </Pressable>

          {/* 2. Discussion (N) */}
          <Pressable
            onPress={() => {
              playHaptic('Light');
              setCommentsSheetOpen(true);
            }}
            disabled={isLocked}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={t('comments.title', 'Discussion')}
            style={({ pressed }) => [
              styles.toolbarAction,
              pressed && styles.toolbarPressed,
              isLocked && styles.toolbarDisabled,
            ]}
          >
            <MessageCircle size={19} color={palette.text} strokeWidth={1.9} />
            {commentsCount > 0 ? (
              <NativeText variant="counter" tone="secondary" tabularNums>
                {formatCompactCount(commentsCount, { locale })}
              </NativeText>
            ) : null}
          </Pressable>

          {/* 3. Aa (échelle de lecture) */}
          <Pressable
            onPress={() => {
              playHaptic('Light');
              setTextSettingsOpen(true);
            }}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={t('article.text_size', 'Taille du texte')}
            style={({ pressed }) => [styles.toolbarAction, pressed && styles.toolbarPressed]}
          >
            <Type size={19} color={palette.text} strokeWidth={1.9} />
          </Pressable>

          {/* 4. Signet (unique source de vérité — doublon retiré du header) */}
          <Pressable
            onPress={() => bookmark.mutate(data.id)}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={
              bookmarked
                ? t('article.bookmark_remove', 'Retirer des signets')
                : t('article.bookmark', 'Sauvegarder')
            }
            style={({ pressed }) => [styles.toolbarAction, pressed && styles.toolbarPressed]}
          >
            <Bookmark
              size={19}
              color={bookmarked ? palette.engagementBookmark : palette.text}
              fill={bookmarked ? palette.engagementBookmark : 'transparent'}
              strokeWidth={bookmarked ? 2.2 : 1.9}
            />
          </Pressable>

          {/* 5. Partager (sheet : Partager / Copier / Citer en pensée) */}
          <Pressable
            onPress={() => {
              playHaptic('Light');
              setShareSheetOpen(true);
            }}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={t('article.share', 'Partager l’article')}
            style={({ pressed }) => [styles.toolbarAction, pressed && styles.toolbarPressed]}
          >
            <ShareIcon size={19} color={palette.text} strokeWidth={1.9} />
          </Pressable>
        </NativeGlassSurface>
      </Animated.View>

      {/* ─── Sheet Annotations ─── */}
      <NativeSheet
        visible={annotationsSheetOpen}
        onClose={() => setAnnotationsSheetOpen(false)}
        title={t('annotations.title', 'Annotations')}
        subtitle={
          annotationsCount > 0
            ? `${annotationsCount} ${t('annotations.count_suffix', 'passage(s)')}`
            : undefined
        }
        bottomInset={insets.bottom}
        style={{ maxHeight: Math.round(windowHeight * 0.84) }}
      >
        {data.id ? (
          <ArticleAnnotations
            articleId={data.id}
            currentUserId={myId}
            allowPublicAnnotations={articleAllowsPublicAnnotations}
            embeddedInSheet
          />
        ) : null}
      </NativeSheet>

      {/* ─── Sheet Discussion (champ réponse dans NativeKeyboardStickyView) ─── */}
      <NativeSheet
        visible={commentsSheetOpen}
        onClose={() => setCommentsSheetOpen(false)}
        title={t('comments.title', 'Discussion')}
        subtitle={
          commentsCount > 0
            ? `${commentsCount} ${t('comments.count_suffix', 'commentaire(s)')}`
            : undefined
        }
        bottomInset={insets.bottom}
        style={{ maxHeight: Math.round(windowHeight * 0.85) }}
      >
        {data.id ? (
          <View style={styles.commentsSheetBody}>
            <ArticleComments
              articleId={data.id}
              currentUserId={myId}
              embeddedInSheet
              showComposer={false}
            />
            <NativeKeyboardStickyView offset={{ closed: 0, opened: insets.bottom }}>
              <ArticleCommentComposer articleId={data.id} currentUserId={myId} />
            </NativeKeyboardStickyView>
          </View>
        ) : null}
      </NativeSheet>

      {/* ─── Sheet Réglage Aa (fontScale 90/100/110/125 %) ─── */}
      <NativeSheet
        visible={textSettingsOpen}
        onClose={() => setTextSettingsOpen(false)}
        title={t('article.text_size', 'Taille du texte')}
        subtitle={t('article.text_size_hint', 'Appliquée immédiatement à votre lecture')}
        bottomInset={insets.bottom}
      >
        <View style={styles.scaleOptionsRow}>
          {FONT_SCALE_OPTIONS.map((percent) => {
            const active = Math.round(fontScalePercent) === percent;
            return (
              <Pressable
                key={percent}
                onPress={() => void updateFontScale(percent)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={({ pressed }) => [
                  styles.scaleOption,
                  {
                    backgroundColor: active
                      ? palette.primarySoft
                      : pressed
                        ? palette.surfaceSelected
                        : palette.card,
                    borderColor: active ? palette.primary : palette.border,
                  },
                ]}
              >
                <NativeText
                  variant="editorialTitle"
                  color={active ? palette.primary : palette.text}
                  style={{ fontSize: Math.round(18 * (percent / 100)) }}
                >
                  Aa
                </NativeText>
                <NativeText
                  variant="caption"
                  color={active ? palette.primary : palette.textSecondary}
                  tabularNums
                >
                  {percent} %
                </NativeText>
                {active ? <Check size={13} color={palette.primary} strokeWidth={2.5} /> : null}
              </Pressable>
            );
          })}
        </View>
      </NativeSheet>

      {/* ─── Sheet Partage ─── */}
      <NativeSheet
        visible={shareSheetOpen}
        onClose={() => setShareSheetOpen(false)}
        title={t('article.share', 'Partager l’article')}
        bottomInset={insets.bottom}
        groups={[
          {
            items: [
              {
                key: 'system-share',
                label: t('article.share_system', 'Partager…'),
                icon: ShareIcon,
                onPress: () => void handleSystemShare(),
              },
              {
                key: 'copy-link',
                label: t('article.copy_link', 'Copier le lien'),
                icon: Link2,
                onPress: () => void handleCopyLink(),
              },
              {
                key: 'quote-thought',
                label: t('article.quote_in_thought', 'Citer en pensée'),
                icon: Quote,
                onPress: () => {
                  setShareSheetOpen(false);
                  setQuoteSheetOpen(true);
                },
              },
            ],
          },
        ]}
        showCancel
        cancelLabel={t('common.cancel', 'Annuler')}
      />

      {/* ─── Sheet Citer l'article en pensée ─── */}
      <NativeSheet
        visible={quoteSheetOpen}
        onClose={() => setQuoteSheetOpen(false)}
        title={t('article.quote_in_thought', 'Citer en pensée')}
        subtitle={data.title}
        bottomInset={insets.bottom}
      >
        <View style={styles.quoteSheetBody}>
          <NativeTextField
            value={quoteCommentary}
            onChangeText={setQuoteCommentary}
            placeholder={t('article.quote_placeholder', 'Ajoutez votre point de vue…')}
            multiline
            maxLength={500}
            editable={!quoteBusy}
          />
          <NativeButton
            label={t('article.publish_quote', 'Publier la pensée')}
            variant="primary"
            size="md"
            loading={quoteBusy}
            disabled={quoteBusy}
            onPress={() => void handleSubmitArticleQuote()}
          />
        </View>
      </NativeSheet>

      {/* ─── Sheet Options header (⋯) ─── */}
      <NativeSheet
        visible={moreSheetOpen}
        onClose={() => setMoreSheetOpen(false)}
        title={data.title}
        bottomInset={insets.bottom}
        groups={[
          ...(isOwn
            ? [
                {
                  title: t('article.creator_section', 'Créateur'),
                  items: [
                    {
                      key: 'edit',
                      label: t('article.creator_edit', 'Modifier'),
                      icon: Pencil,
                      onPress: () => {
                        setMoreSheetOpen(false);
                        router.push({
                          pathname: '/studio/articles/[id]',
                          params: { id: data.id },
                        });
                      },
                    },
                    {
                      key: 'moderate',
                      label: t('article.creator_moderate', 'Modérer'),
                      icon: ShieldCheck,
                      onPress: () => {
                        setMoreSheetOpen(false);
                        router.push('/studio/comments');
                      },
                    },
                    {
                      key: 'stats',
                      label: t('article.creator_stats', 'Statistiques'),
                      icon: BarChart3,
                      onPress: () => {
                        setMoreSheetOpen(false);
                        setStatsSheetOpen(true);
                      },
                    },
                  ],
                },
              ]
            : []),
          {
            items: [
              {
                key: 'copy-link',
                label: t('article.copy_link', 'Copier le lien'),
                icon: Link2,
                onPress: () => void handleCopyLink(),
              },
              {
                key: 'report',
                label: t('article.report', 'Signaler l’article'),
                icon: Flag,
                destructive: true,
                onPress: () => {
                  setMoreSheetOpen(false);
                  setReportOpen(true);
                },
              },
            ],
          },
        ]}
        showCancel
        cancelLabel={t('common.cancel', 'Annuler')}
      />

      {/* ─── Sheet Statistiques créateur (données SDK réelles) ─── */}
      <NativeSheet
        visible={statsSheetOpen}
        onClose={() => setStatsSheetOpen(false)}
        title={t('article.creator_stats', 'Statistiques')}
        subtitle={t('article.stats_period', '30 derniers jours')}
        bottomInset={insets.bottom}
      >
        {statsQuery.isPending ? (
          <NativeLoadingState
            label={t('article.stats_loading', 'Chargement des statistiques…')}
            inline
            size="small"
          />
        ) : statsQuery.isError || !stats ? (
          <NativeInlineMessage
            message={t('article.stats_error', 'Statistiques indisponibles pour le moment.')}
            tone="danger"
          />
        ) : (
          <View style={styles.statsGrid}>
            <StatTile
              label={t('article.stat_views', 'Vues')}
              value={formatCompactCount(stats.totalViews, { locale })}
            />
            <StatTile
              label={t('article.stat_completion', 'Complétion')}
              value={`${Math.round(stats.completionRate)}%`}
            />
            <StatTile
              label={t('article.stat_likes', 'J’aime')}
              value={formatCompactCount(stats.likes, { locale })}
            />
            <StatTile
              label={t('article.stat_bookmarks', 'Signets')}
              value={formatCompactCount(stats.bookmarks, { locale })}
            />
            <StatTile
              label={t('article.stat_comments', 'Commentaires')}
              value={formatCompactCount(stats.comments, { locale })}
            />
            <StatTile
              label={t('article.stat_annotations', 'Annotations')}
              value={formatCompactCount(stats.annotations, { locale })}
            />
          </View>
        )}
      </NativeSheet>

      <ReportSheet
        visible={reportOpen}
        targetId={data.id}
        targetType="article"
        onClose={() => setReportOpen(false)}
      />
    </View>
  );
}

function StatTile({ label, value }: { label: string; value: string }) {
  const { palette } = useNativeTheme();
  return (
    <View
      style={[
        styles.statTile,
        { backgroundColor: palette.creatorSurface, borderColor: palette.creatorBorder },
      ]}
    >
      <NativeText variant="title" tabularNums>
        {value}
      </NativeText>
      <NativeText variant="caption" tone="secondary" numberOfLines={1}>
        {label}
      </NativeText>
    </View>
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
    gap: NATIVE_SPACING.gutter,
    padding: NATIVE_SPACING.md,
  },
  noHorizontalMargin: {
    marginHorizontal: 0,
  },
  progressTrack: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 2,
    zIndex: 120,
    overflow: 'hidden',
  },
  progressFill: {
    height: 2,
    width: '100%',
    transformOrigin: 'left',
  },
  content: {
    paddingHorizontal: NATIVE_SPACING.md,
  },
  contentInner: {
    gap: NATIVE_SPACING.sm,
  },
  headerBlock: {
    gap: NATIVE_SPACING.gutter,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: NATIVE_SPACING.sm,
    flexWrap: 'wrap',
  },
  subtitle: {
    marginTop: -4,
  },
  byline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: NATIVE_SPACING.gutter,
    marginTop: NATIVE_SPACING.xs,
  },
  bylineText: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  creatorBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    borderRadius: NATIVE_RADII.md,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 10,
    paddingHorizontal: NATIVE_SPACING.sm,
    marginTop: NATIVE_SPACING.xs,
  },
  creatorAction: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 28,
  },
  creatorDivider: {
    width: StyleSheet.hairlineWidth,
    height: 18,
  },
  headerDivider: {
    marginTop: NATIVE_SPACING.sm,
  },
  offlineBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: NATIVE_SPACING.sm,
  },
  offlineBannerText: {
    flex: 1,
    gap: 2,
  },
  body: {
    marginTop: NATIVE_SPACING.sm,
  },
  articleWrap: {
    position: 'relative',
  },
  sheetTriggersRow: {
    flexDirection: 'row',
    gap: NATIVE_SPACING.sm,
    marginTop: NATIVE_SPACING.lg,
  },
  sheetTriggerCard: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: NATIVE_SPACING.sm,
    minHeight: 46,
    borderRadius: NATIVE_RADII.md,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: NATIVE_SPACING.gutter,
  },
  toolbarOuter: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 110,
  },
  toolbarPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: NATIVE_SPACING.sm,
    height: 50,
    gap: 2,
  },
  toolbarAction: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 48,
    minHeight: 44,
    paddingHorizontal: 10,
    gap: 5,
    borderRadius: NATIVE_RADII.pill,
  },
  toolbarPressed: {
    opacity: 0.6,
  },
  toolbarDisabled: {
    opacity: 0.35,
  },
  commentsSheetBody: {
    gap: NATIVE_SPACING.md,
  },
  scaleOptionsRow: {
    flexDirection: 'row',
    gap: NATIVE_SPACING.sm,
    paddingVertical: NATIVE_SPACING.xs,
  },
  scaleOption: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: NATIVE_SPACING.gutter,
    borderRadius: NATIVE_RADII.md,
    borderCurve: 'continuous',
    borderWidth: 1,
    minHeight: 76,
  },
  quoteSheetBody: {
    gap: NATIVE_SPACING.gutter,
    paddingVertical: NATIVE_SPACING.xs,
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: NATIVE_SPACING.sm,
    paddingVertical: NATIVE_SPACING.xs,
  },
  statTile: {
    width: '48%',
    borderRadius: NATIVE_RADII.md,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    padding: NATIVE_SPACING.gutter,
    gap: 2,
  },
  paywall: {
    marginTop: NATIVE_SPACING.lg,
    alignItems: 'center',
    gap: NATIVE_SPACING.sm,
  },
  subscribeButton: {
    marginTop: NATIVE_SPACING.sm,
    minWidth: 200,
  },
  subscribePanel: {
    alignSelf: 'stretch',
    gap: NATIVE_SPACING.sm,
    marginTop: NATIVE_SPACING.sm,
  },
  tierCard: {
    gap: 4,
  },
  pressed: {
    opacity: 0.65,
  },
});

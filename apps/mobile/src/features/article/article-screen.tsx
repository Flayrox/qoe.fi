import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState,
  Platform,
  Pressable,
  RefreshControl,
  Share,
  StyleSheet,
  View,
  useWindowDimensions,
  type ViewInstance,
} from 'react-native';

import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { EdgeFadeView } from 'react-native-edge-fade';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import {
  BarChart3,
  BookmarkCheck,
  Crown,
  Ellipsis,
  List,
  Pencil,
  ShieldCheck,
  Type,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react-native';
import Animated, {
  Easing,
  Extrapolation,
  FadeIn,
  FadeOut,
  interpolate,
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
import { applyScrollYWorklet } from '@/components/scroll/scroll-context';
import {
  NATIVE_RADII,
  NativeAvatar,
  NativeBadge,
  NativeButton,
  NativeCard,
  NativeDivider,
  NativeErrorState,
  NativeFilterChip,
  NativeGlassSurface,
  NativeInlineMessage,
  NativeLoadingState,
  NativeSegmentedControl,
  NativeSheet,
  NativeText,
  NativeUserHandle,
  ReportSheet,
  Toast,
  useNativeTheme,
} from '@/components/ui';
import {
  ANNOTATION_LAYER_ORDER,
  countHighlightsByLayer,
  filterHighlightsByLayer,
  isAuthorExplanation,
  loadAnnotationLayer,
  saveAnnotationLayer,
  type AnnotationLayer,
} from '@/features/article/annotation-layers';
import {
  extractReadingExcerpt,
  resolveSourceCoverRect,
  type MorphRect,
} from '@/features/article/article-morph';
import { ArticleAnnotations } from '@/features/article/article-annotations';
import {
  ArticleComments,
  ArticleCommentsPreview,
  ArticleDiscussionComposer,
  ArticleRetractedPostCard,
  ReadingProgressRing,
  type CommentReplyTarget,
} from '@/features/article/article-comments';
import { readCachedArticle, writeCachedArticle } from '@/features/article/article-offline';
import { buildArticleShareMessage, buildArticleShareUrl } from '@/features/article/article-share';
import {
  ArticleMoreSheet,
  ArticleShareSheet,
  ArticleStatsSheet,
  ArticleTextSettingsSheet,
  AuthorNoteSheet,
  FONT_SCALE_OPTIONS,
} from '@/features/article/article-sheets';
import { articleStyles as styles } from '@/features/article/article-styles';
import { ArticleToolbar } from '@/features/article/article-toolbar';
import {
  loadHighlightInks,
  setHighlightInk,
  type HighlightInk,
} from '@/features/article/highlight-colors';
import {
  DEFAULT_READER_PREFS,
  READER_LINE_HEIGHT_MULTIPLIER,
  estimateRemainingMinutes,
  loadReaderPrefs,
  resolvePaperColors,
  saveReaderPrefs,
  type ReaderPreferences,
} from '@/features/article/reader-prefs';
import {
  clearReadingProgress,
  loadReadingProgress,
  resolveResumeScrollY,
  saveReadingProgress,
  shouldOfferResume,
  type SavedReadingProgress,
} from '@/features/article/reading-progress';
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
import { formatDate, formatDateTime } from '@qoe/formatters';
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

const IMMERSIVE_THRESHOLD = 120;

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
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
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
  const [replyTarget, setReplyTarget] = useState<CommentReplyTarget | null>(null);
  const [activeSpotlight, setActiveSpotlight] = useState(spotlight);
  const [readerPrefs, setReaderPrefs] = useState<ReaderPreferences>(DEFAULT_READER_PREFS);
  const [annotationLayer, setAnnotationLayer] = useState<AnnotationLayer>('all');
  const [layerPickerOpen, setLayerPickerOpen] = useState(false);
  const [authorNoteHighlight, setAuthorNoteHighlight] = useState<HighlightLike | null>(null);
  const [highlightInks, setHighlightInks] = useState<Record<string, HighlightInk>>({});
  const [remainingMin, setRemainingMin] = useState<number | null>(null);
  const [resumeCandidate, setResumeCandidate] = useState<SavedReadingProgress | null>(null);
  const readingTimeRef = useRef(0);
  const latestScrollRef = useRef({ y: 0, contentH: 0, layoutH: 0 });
  const lastSavedAtRef = useRef(0);
  const resumeDismissedRef = useRef(false);
  const spotlightClearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setActiveSpotlight(spotlight);
  }, [spotlight]);

  useEffect(() => {
    let cancelled = false;
    void loadReaderPrefs().then((loaded) => {
      if (!cancelled) setReaderPrefs(loaded);
    });
    void loadAnnotationLayer().then((layer) => {
      if (!cancelled) setAnnotationLayer(layer);
    });
    void loadHighlightInks().then((inks) => {
      if (!cancelled) setHighlightInks(inks);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const selectAnnotationLayer = (next: AnnotationLayer) => {
    playHaptic('Selection');
    setAnnotationLayer(next);
    setLayerPickerOpen(false);
    setSelection(null);
    setHighlightTap(null);
    void saveAnnotationLayer(next);
    const labels: Record<AnnotationLayer, string> = {
      all: t('annotations.layer_all', 'Toutes les notes'),
      author: t('annotations.layer_author', 'Notes de l’auteur'),
      mine: t('annotations.layer_mine', 'Mes notes'),
      public: t('annotations.layer_public', 'Communauté'),
      off: t('annotations.layer_off', 'Notes masquées'),
    };
    Toast.show(labels[next], 'info');
  };

  const paperColors = resolvePaperColors(readerPrefs.paperTheme);
  const updateReaderPrefs = (next: ReaderPreferences) => {
    setReaderPrefs(next);
    void saveReaderPrefs(next);
  };

  // ── UI thread scroll state (progress + mode immersif avec hystérésis calme)
  const scrollY = useSharedValue(0);
  const lastScrollY = useSharedValue(0);
  const downAccum = useSharedValue(0);
  const upAccum = useSharedValue(0);
  const hasTriggeredCompact = useSharedValue(false);
  const lastReportedMetricsY = useSharedValue(-999);
  const progress = useSharedValue(0);
  const isScrollingDown = useSharedValue(false);
  const scrollRef = useAnimatedRef<Animated.ScrollView>();

  const contentNodeRef = useRef<ViewInstance | null>(null);
  const contentRef = useCallback((node: ViewInstance | null) => {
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
    const maxScroll = Math.max(1, contentH - layoutH);
    const ratio = Math.min(1, Math.max(0, y / maxScroll));
    latestScrollRef.current = { y, contentH, layoutH };
    const rem = estimateRemainingMinutes(readingTimeRef.current, ratio);
    setRemainingMin((prev) => (prev === rem ? prev : rem));

    if (y > 220 && !resumeDismissedRef.current) {
      resumeDismissedRef.current = true;
      setResumeCandidate(null);
    }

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

      progress.value = Math.min(1, Math.max(0, y / maxScroll));
      applyScrollYWorklet(
        y,
        scrollY,
        lastScrollY,
        downAccum,
        upAccum,
        isScrollingDown,
        hasTriggeredCompact
      );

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

  // 🔦 Deep-link (6-d) + effacement doux du pulse après 3,5 s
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
      if (spotlightClearTimerRef.current) {
        clearTimeout(spotlightClearTimerRef.current);
      }
      spotlightClearTimerRef.current = setTimeout(() => {
        setActiveSpotlight(null);
      }, 3500);
    },
    [contentTopPadding, scrollY, scrollRef, setActiveSpotlight]
  );

  useEffect(() => {
    return () => {
      if (spotlightClearTimerRef.current) {
        clearTimeout(spotlightClearTimerRef.current);
      }
    };
  }, []);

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
  const loadedReadingTime = data?.readingTime ?? 0;
  useEffect(() => {
    readingTimeRef.current = loadedReadingTime;
  }, [loadedReadingTime]);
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
  const [discussionMode, setDiscussionMode] = useState(false);
  const discussionProgress = useSharedValue(0);
  const discussionScrollY = useSharedValue(0);
  const [liveReadingRatio, setLiveReadingRatio] = useState(0);
  const flightActive = useSharedValue(0);
  const cachedSrcRectRef = useRef<MorphRect | null>(null);
  const cachedSrcWasVisibleRef = useRef(true);
  const coverSourceRef = useRef<ViewInstance | null>(null);
  const coverTargetNodeRef = useRef<ViewInstance | null>(null);
  const srcX = useSharedValue(20);
  const srcY = useSharedValue(220);
  const srcW = useSharedValue(Math.max(120, windowWidth - 40));
  const srcH = useSharedValue(Math.round((Math.max(120, windowWidth - 40) * 9) / 16));
  const dstX = useSharedValue(0);
  const dstY = useSharedValue(0);
  const dstW = useSharedValue(windowWidth);
  const dstH = useSharedValue(insets.top + 236);
  const srcWasVisible = useSharedValue(1);
  const [textSettingsOpen, setTextSettingsOpen] = useState(false);
  const [shareSheetOpen, setShareSheetOpen] = useState(false);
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

  const measureCoverRect = (node: ViewInstance | null): Promise<MorphRect | null> =>
    new Promise((resolve) => {
      if (!node || typeof node.measureInWindow !== 'function') {
        resolve(null);
        return;
      }
      node.measureInWindow((x: number, y: number, width: number, height: number) => {
        resolve(width > 0 && height > 0 ? { x, y, width, height, borderRadius: 12 } : null);
      });
    });

  const startMorphRects = async (mode: 'enter' | 'exit') => {
    const fallbackDst: MorphRect = {
      x: 0,
      y: 0,
      width: windowWidth,
      height: insets.top + 236,
      borderRadius: 0,
    };

    if (mode === 'enter') {
      const [rawSrc, rawDst] = await Promise.all([
        measureCoverRect(coverSourceRef.current),
        measureCoverRect(coverTargetNodeRef.current),
      ]);
      const resolvedSrc = resolveSourceCoverRect(rawSrc, {
        width: windowWidth,
        height: windowHeight,
        topInset: insets.top,
      });
      cachedSrcRectRef.current = resolvedSrc.rect;
      cachedSrcWasVisibleRef.current = resolvedSrc.wasVisible;
      const finalDst = rawDst && rawDst.width > 12 && rawDst.height > 12 ? rawDst : fallbackDst;

      srcX.value = resolvedSrc.rect.x;
      srcY.value = resolvedSrc.rect.y;
      srcW.value = resolvedSrc.rect.width;
      srcH.value = resolvedSrc.rect.height;
      srcWasVisible.value = resolvedSrc.wasVisible ? 1 : 0;

      dstX.value = finalDst.x;
      dstY.value = finalDst.y;
      dstW.value = finalDst.width;
      dstH.value = finalDst.height;
    } else {
      const rawDst = await measureCoverRect(coverTargetNodeRef.current);
      const finalDst = rawDst && rawDst.width > 12 && rawDst.height > 12 ? rawDst : fallbackDst;
      const savedSrc = cachedSrcRectRef.current;
      if (savedSrc) {
        srcX.value = savedSrc.x;
        srcY.value = savedSrc.y;
        srcW.value = savedSrc.width;
        srcH.value = savedSrc.height;
        srcWasVisible.value = cachedSrcWasVisibleRef.current ? 1 : 0;
      }
      dstX.value = finalDst.x;
      dstY.value = finalDst.y;
      dstW.value = finalDst.width;
      dstH.value = finalDst.height;
    }
  };

  const enterDiscussionMode = (target?: CommentReplyTarget | null) => {
    const { y, contentH, layoutH } = latestScrollRef.current;
    const maxScroll = Math.max(1, contentH - layoutH);
    const ratio = contentH > layoutH ? Math.min(1, Math.max(0, y / maxScroll)) : 0;
    setLiveReadingRatio(ratio);

    setLayerPickerOpen(false);
    setSelection(null);
    setHighlightTap(null);
    setAuthorNoteHighlight(null);
    setResumeCandidate(null);
    if (target) setReplyTarget(target);
    isScrollingDown.value = false;

    const hasCover = Boolean(data?.imageUrl);
    if (reduceMotion || !hasCover) {
      setDiscussionMode(true);
      discussionProgress.value = withTiming(1, {
        duration: reduceMotion ? 0 : 340,
        easing: Easing.bezier(0.22, 1, 0.36, 1),
      });
      return;
    }

    void startMorphRects('enter').then(() => {
      setDiscussionMode(true);
      flightActive.value = 1;
      discussionProgress.value = withTiming(
        1,
        {
          duration: 380,
          easing: Easing.bezier(0.22, 1, 0.36, 1),
        },
        (finished) => {
          'worklet';
          if (finished) {
            flightActive.value = 0;
          }
        }
      );
    });
  };

  const exitDiscussionMode = () => {
    setReplyTarget(null);
    const hasCover = Boolean(data?.imageUrl);
    if (reduceMotion || !hasCover) {
      setDiscussionMode(false);
      discussionProgress.value = withTiming(0, {
        duration: reduceMotion ? 0 : 280,
        easing: Easing.bezier(0.22, 1, 0.36, 1),
      });
      return;
    }

    void startMorphRects('exit').then(() => {
      setDiscussionMode(false);
      flightActive.value = 1;
      discussionProgress.value = withTiming(
        0,
        {
          duration: 320,
          easing: Easing.bezier(0.22, 1, 0.36, 1),
        },
        (finished) => {
          'worklet';
          if (finished) {
            flightActive.value = 0;
          }
        }
      );
    });
  };

  const retractPullGesture = Gesture.Pan()
    .enabled(discussionMode && !reduceMotion)
    .activeOffsetY(14)
    .failOffsetX([-12, 12])
    .failOffsetY(-10)
    .onStart(() => {
      'worklet';
      flightActive.value = 1;
    })
    .onUpdate((e) => {
      const drag = Math.max(0, e.translationY);
      discussionProgress.value = Math.max(0.35, 1 - drag / 260);
    })
    .onEnd((e) => {
      if (e.translationY > 56 || e.velocityY > 450) {
        runOnJS(exitDiscussionMode)();
      } else {
        discussionProgress.value = withTiming(
          1,
          {
            duration: 180,
            easing: Easing.bezier(0.22, 1, 0.36, 1),
          },
          (finished) => {
            'worklet';
            if (finished) {
              flightActive.value = 0;
            }
          }
        );
      }
    });

  const sourceCoverAnimatedStyle = useAnimatedStyle(() => ({
    opacity: flightActive.value >= 0.5 ? 0 : 1,
  }));

  const flyingCoverStyle = useAnimatedStyle(() => {
    const p = discussionProgress.value;
    const active = flightActive.value >= 0.5;
    const travel = interpolate(p, [0, 1], [0, 1], Extrapolation.CLAMP);
    const visOpacity =
      srcWasVisible.value === 1 ? 1 : interpolate(p, [0, 0.22, 1], [0, 1, 1], Extrapolation.CLAMP);
    return {
      position: 'absolute' as const,
      left: interpolate(travel, [0, 1], [srcX.value, dstX.value], Extrapolation.CLAMP),
      top: interpolate(travel, [0, 1], [srcY.value, dstY.value], Extrapolation.CLAMP),
      width: interpolate(travel, [0, 1], [srcW.value, dstW.value], Extrapolation.CLAMP),
      height: interpolate(travel, [0, 1], [srcH.value, dstH.value], Extrapolation.CLAMP),
      borderRadius: interpolate(travel, [0, 1], [12, 0], Extrapolation.CLAMP),
      overflow: 'hidden' as const,
      opacity: active ? visOpacity : 0,
      zIndex: 140,
    };
  });

  const articleLayerStyle = useAnimatedStyle(() => {
    const p = discussionProgress.value;
    return {
      opacity: interpolate(p, [0, 0.36, 1], [1, 0, 0], Extrapolation.CLAMP),
      borderRadius: interpolate(p, [0, 1], [0, 22], Extrapolation.CLAMP),
      overflow: 'hidden' as const,
      transform: reduceMotion
        ? []
        : [
            { translateY: interpolate(p, [0, 1], [0, -36], Extrapolation.CLAMP) },
            { scale: interpolate(p, [0, 1], [1, 0.94], Extrapolation.CLAMP) },
          ],
    };
  });

  const discussionBackdropStyle = useAnimatedStyle(() => ({
    opacity: interpolate(discussionProgress.value, [0, 0.08, 1], [0, 1, 1], Extrapolation.CLAMP),
  }));

  const discussionHeaderAnimatedStyle = useAnimatedStyle(() => ({
    opacity: interpolate(discussionProgress.value, [0.38, 0.85, 1], [0, 1, 1], Extrapolation.CLAMP),
  }));

  const retractedCardAnimatedStyle = useAnimatedStyle(() => ({
    // Coordonnées layout fixes (scale: 1, translateY: 0) afin que `measureInWindow`
    // sur la miniature 88×88 soit exact au pixel près. Le texte et la bordure
    // apparaissent sur [0.58, 0.95], APRÈS que la photo volante a quitté le titre.
    opacity: interpolate(discussionProgress.value, [0.58, 0.95, 1], [0, 1, 1], Extrapolation.CLAMP),
  }));

  const discussionThreadAnimatedStyle = useAnimatedStyle(() => {
    const p = discussionProgress.value;
    return {
      opacity: interpolate(p, [0.22, 0.82, 1], [0, 1, 1], Extrapolation.CLAMP),
      transform: reduceMotion
        ? []
        : [{ translateY: interpolate(p, [0, 1], [96, 0], Extrapolation.CLAMP) }],
    };
  });

  const discussionComposerAnimatedStyle = useAnimatedStyle(() => {
    const p = discussionProgress.value;
    return {
      opacity: interpolate(p, [0.45, 0.95, 1], [0, 1, 1], Extrapolation.CLAMP),
      transform: reduceMotion
        ? []
        : [{ translateY: interpolate(p, [0, 1], [36, 0], Extrapolation.CLAMP) }],
    };
  });

  const discussionScrollHandler = useAnimatedScrollHandler({
    onScroll: (event) => {
      discussionScrollY.value = event.contentOffset.y;
    },
  });

  const discussionTitleFadeStyle = useAnimatedStyle(() => ({
    opacity: interpolate(discussionScrollY.value, [160, 215], [1, 0], Extrapolation.CLAMP),
  }));

  const discussionMiniPillStyle = useAnimatedStyle(() => {
    const progressRatio = interpolate(
      discussionScrollY.value,
      [180, 235],
      [0, 1],
      Extrapolation.CLAMP
    );
    return {
      opacity: progressRatio,
      transform: reduceMotion
        ? []
        : [{ translateY: interpolate(progressRatio, [0, 1], [6, 0], Extrapolation.CLAMP) }],
    };
  });

  const discussionStatusBarMaskStyle = useAnimatedStyle(() => ({
    opacity: interpolate(
      discussionScrollY.value,
      [insets.top + 115, insets.top + 170],
      [0, 1],
      Extrapolation.CLAMP
    ),
  }));

  const handleSelect = (info: SelectionInfo | null) => {
    setSelection(info);
    setHighlightTap(null);
    if (info) setLayerPickerOpen(false);
  };

  const handleHighlightPress = (highlight: HighlightLike, point: { x: number; y: number }) => {
    setSelection(null);
    setLayerPickerOpen(false);
    if (isAuthorExplanation(highlight, data?.author?.id ?? null) && highlight.note?.trim()) {
      playHaptic('Light');
      setHighlightTap(null);
      setAuthorNoteHighlight(highlight);
      return;
    }
    setHighlightTap({ highlight, point });
  };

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

  const articleAuthorId = data?.author?.id ?? null;
  const layerCounts = useMemo(
    () => countHighlightsByLayer(mergedHighlights, myId, articleAuthorId),
    [mergedHighlights, myId, articleAuthorId]
  );

  const visibleHighlights = useMemo(
    () => filterHighlightsByLayer(mergedHighlights, annotationLayer, myId, articleAuthorId),
    [mergedHighlights, annotationLayer, myId, articleAuthorId]
  );

  const highlightedPassages = useMemo(() => {
    const items = (highlights ?? []).filter((h) => h.isOfficial || h.isPublic);
    return [...items]
      .sort((a, b) => {
        if (Boolean(a.isOfficial) !== Boolean(b.isOfficial)) {
          return a.isOfficial ? -1 : 1;
        }
        return (b.upvotesCount ?? 0) - (a.upvotesCount ?? 0);
      })
      .slice(0, 4);
  }, [highlights]);

  const rawArticleContent = data?.content ?? null;
  const readingExcerpt = useMemo(
    () => extractReadingExcerpt(rawArticleContent, liveReadingRatio),
    [rawArticleContent, liveReadingRatio]
  );

  const annotationsCount = annotationLayer === 'off' ? layerCounts.all : visibleHighlights.length;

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

  // 🔖 Reprise de lecture précise (chargement + persistance throttlée)
  const dataIsTruncated = Boolean(data?.isTruncated);
  const dataAccessGranted = Boolean(data?.accessGranted);
  const hasSpotlightProp = Boolean(spotlight);

  useEffect(() => {
    resumeDismissedRef.current = false;
    setResumeCandidate(null);
    if (!articleId || hasSpotlightProp || dataIsTruncated || !dataAccessGranted) return;
    let cancelled = false;
    void loadReadingProgress(articleId).then((saved) => {
      if (cancelled || resumeDismissedRef.current) return;
      if (shouldOfferResume(saved)) {
        setResumeCandidate(saved);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [articleId, hasSpotlightProp, dataIsTruncated, dataAccessGranted]);

  useEffect(() => {
    if (!articleId || dataIsTruncated || !dataAccessGranted) return;

    const persistCurrent = (force = false) => {
      const now = Date.now();
      if (!force && now - lastSavedAtRef.current < 1500) return;
      const { y, contentH, layoutH } = latestScrollRef.current;
      if (contentH <= layoutH + 100) return;
      const maxScroll = Math.max(1, contentH - layoutH);
      const ratio = Math.min(1, Math.max(0, y / maxScroll));
      lastSavedAtRef.current = now;
      if (ratio >= 0.94) {
        void clearReadingProgress(articleId);
      } else if (ratio >= 0.06 && y >= 180) {
        void saveReadingProgress(articleId, {
          scrollY: Math.round(y),
          ratio,
          contentHeight: Math.round(contentH),
          updatedAt: now,
        });
      }
    };

    const interval = setInterval(() => persistCurrent(false), 1500);
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') persistCurrent(true);
    });
    return () => {
      clearInterval(interval);
      sub.remove();
      persistCurrent(true);
    };
  }, [articleId, dataIsTruncated, dataAccessGranted]);

  const handleResumeReading = () => {
    if (!resumeCandidate) return;
    const { contentH, layoutH } = latestScrollRef.current;
    const fallbackLayoutH = layoutH > 0 ? layoutH : windowHeight;
    const fallbackContentH = contentH > 0 ? contentH : resumeCandidate.contentHeight;
    const targetY = resolveResumeScrollY(resumeCandidate, fallbackContentH, fallbackLayoutH);
    const pct = Math.round(resumeCandidate.ratio * 100);
    playHaptic('Medium');
    resumeDismissedRef.current = true;
    setResumeCandidate(null);
    runOnUI(() => {
      'worklet';
      scrollTo(scrollRef, 0, targetY, true);
    })();
    Toast.show(t('article.resumed_at', 'Reprise à {percent} %', { percent: pct }), 'info');
  };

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
  // État Repost & J'aime article (optimistes)
  const [reposted, setReposted] = useState(false);
  const [liked, setLiked] = useState(false);

  const likeMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await apiClient.toggleLike(id);
      if (!res.ok) throw new Error(res.error);
      return res.data.liked;
    },
    onMutate: () => {
      playHaptic('Light');
      setLiked((v) => !v);
    },
    onError: () => {
      setLiked((v) => !v);
      Toast.show(t('article.like_error', 'Action impossible.'), 'error');
    },
    onSuccess: (next) => {
      setLiked(next);
      void queryClient.invalidateQueries({ queryKey: feedKeys.all });
    },
  });

  const repostMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await apiClient.toggleRepost(id);
      if (!res.ok) throw new Error(res.error);
      return res.data.reposted;
    },
    onMutate: () => {
      playHaptic('Light');
      setReposted((v) => !v);
    },
    onError: () => {
      setReposted((v) => !v);
      Toast.show(t('article.repost_error', 'Repartage impossible.'), 'error');
    },
    onSuccess: (next) => {
      setReposted(next);
      void queryClient.invalidateQueries({ queryKey: feedKeys.all });
      Toast.show(
        next
          ? t('article.repost_done', 'Article repartagé')
          : t('article.repost_removed', 'Repartage retiré'),
        'success'
      );
    },
  });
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
      <View
        style={[
          styles.container,
          { backgroundColor: paperColors?.background ?? palette.background },
        ]}
      >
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
      <View
        style={[
          styles.container,
          { backgroundColor: paperColors?.background ?? palette.background },
        ]}
      >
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

  const openArticleQuoteComposer = (excerpt?: string) => {
    const cleanDomain = (
      data.publisher?.customDomain ||
      data.publisher?.subdomain ||
      'qoe.fi'
    ).replace(/^https?:\/\//, '');
    playHaptic('Light');
    router.push({
      pathname: '/compose',
      params: {
        quotedArticleId: data.id,
        quotedArticleTitle: data.title,
        quotedArticleAuthor: authorName,
        quotedArticleDomain: cleanDomain,
        quotedArticleImage: data.imageUrl ?? '',
        ...(excerpt ? { initialText: `« ${excerpt} »\n\n` } : {}),
      },
    });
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
    <View
      style={[styles.container, { backgroundColor: paperColors?.background ?? palette.background }]}
    >
      {/* ─── Couche Lecture (reste montée : retour au pixel exact sans saut) ─── */}
      <Animated.View
        pointerEvents={discussionMode ? 'none' : 'auto'}
        style={[styles.container, articleLayerStyle]}
      >
        {/* ─── Bandeau opaque status bar (zéro texte sous l'heure / Dynamic Island) ─── */}
        <View
          pointerEvents="none"
          style={[
            styles.statusBarMask,
            {
              height: insets.top,
              backgroundColor: paperColors?.background ?? palette.background,
            },
          ]}
        />

        {/* ─── Barre de progression fine 2px (UI thread Reanimated 4) ─── */}
        <View
          pointerEvents="none"
          style={[styles.progressTrack, { top: insets.top, backgroundColor: palette.border }]}
        >
          <Animated.View
            style={[styles.progressFill, { backgroundColor: palette.primary }, progressBarStyle]}
          />
        </View>

        {/* ─── Header flottant Liquid Glass (Aa + ⋯) ─── */}
        <CustomSubHeader
          title={data.title}
          subtitle={authorName}
          scrollY={scrollY}
          isScrollingDown={isScrollingDown}
          showTitleOnScrollOnly
          scrollThreshold={80}
          rightComponent={
            <View style={styles.headerRightRow}>
              <LiquidElasticButton
                size={40}
                borderRadius={20}
                onPress={() => {
                  playHaptic('Light');
                  setTextSettingsOpen(true);
                }}
                accessibilityLabel={t('article.text_settings_title', 'Confort de lecture')}
                icon={<Type size={18} color={palette.text} strokeWidth={2} />}
              />
              <LiquidElasticButton
                size={40}
                borderRadius={20}
                onPress={() => {
                  playHaptic('Light');
                  setMoreSheetOpen(true);
                }}
                accessibilityLabel={t('article.more_options', 'Options de l’article')}
                icon={<Ellipsis size={20} color={palette.text} strokeWidth={2} />}
              />
            </View>
          }
        />

        {/* ─── Surface de lecture 100 % opaque sans verre ─── */}
        <EdgeFadeView
          mode="blur"
          top={insets.top + 18}
          bottom={0}
          blurRadius={14}
          curve={{ type: 'stops', values: [1, 0.72, 0.36, 0.12, 0] }}
          style={styles.container}
        >
          <Animated.ScrollView
            ref={scrollRef}
            style={{ backgroundColor: paperColors?.background ?? palette.background }}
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
                  <View
                    style={styles.offlineBannerText}
                    accessible
                    accessibilityLiveRegion="polite"
                  >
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
                <NativeText variant="editorialHero" color={paperColors?.text}>
                  {data.title}
                </NativeText>

                {subtitle ? (
                  <NativeText
                    variant="editorialSubtitle"
                    color={paperColors?.textSecondary ?? palette.textSecondary}
                    style={styles.subtitle}
                  >
                    {subtitle}
                  </NativeText>
                ) : null}

                {/* Byline unifiée cliquable : Avatar + Identité (+ publication) + Suivre */}
                <View style={styles.byline}>
                  <Pressable
                    disabled={!data.author?.username && !data.publisher?.slug}
                    onPress={() => {
                      const target = data.author?.username || data.publisher?.slug;
                      if (!target) return;
                      playHaptic('Light');
                      router.push(`/user/${encodeURIComponent(target)}`);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={authorName}
                    style={({ pressed }) => [
                      {
                        flex: 1,
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 12,
                        minWidth: 0,
                      },
                      pressed && styles.pressed,
                    ]}
                  >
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
                        {data.readingTime} {t('article.min_read', 'min de lecture')}
                        {remainingMin !== null &&
                        remainingMin > 0 &&
                        remainingMin < data.readingTime
                          ? ` · ${remainingMin} ${t('article.min_left', 'min rest.')}`
                          : ''}
                        {' · '}
                        {dateLabel}
                      </NativeText>
                    </View>
                  </Pressable>

                  {!isOwn && followTargetId && myId ? (
                    <NativeFilterChip
                      label={
                        isFollowing
                          ? t('article.following', 'Suivi')
                          : t('article.follow', 'Suivre')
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

                  <View
                    style={[styles.creatorDivider, { backgroundColor: palette.creatorBorder }]}
                  />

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

                  <View
                    style={[styles.creatorDivider, { backgroundColor: palette.creatorBorder }]}
                  />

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

              {/* Image de couverture 16:9 éditoriale (source du vol shared-element) */}
              {data.imageUrl ? (
                <View ref={coverSourceRef} collapsable={false} style={styles.coverImageWrap}>
                  <Animated.View style={[StyleSheet.absoluteFill, sourceCoverAnimatedStyle]}>
                    <Image
                      source={{ uri: data.imageUrl }}
                      style={[styles.coverImageNoMargin, { borderColor: palette.border }]}
                      contentFit="cover"
                      accessibilityLabel={data.coverAlt || data.title}
                    />
                  </Animated.View>
                </View>
              ) : null}

              {/* Contenu éditorial 100 % opaque */}
              {data.content ? (
                <View style={styles.body}>
                  <View style={styles.articleWrap}>
                    <ArticleBody
                      html={data.content}
                      fontScale={fontScale}
                      fontFamily={readerPrefs.fontFamily}
                      lineHeightMultiplier={READER_LINE_HEIGHT_MULTIPLIER[readerPrefs.lineHeight]}
                      textColorOverride={paperColors?.text}
                      onBlockAnnotationsPress={() => setAnnotationsSheetOpen(true)}
                      highlightInks={highlightInks}
                      includeDocumentOfficialMarks={
                        annotationLayer === 'all' || annotationLayer === 'author'
                      }
                      highlights={visibleHighlights}
                      document={canonicalDocument ?? undefined}
                      selection={selection}
                      onSelect={handleSelect}
                      onHighlightPress={handleHighlightPress}
                      onScrollLock={setScrollLock}
                      spotlight={activeSpotlight}
                      onSpotlightMeasured={onSpotlightMeasured}
                    />
                    {selection && data.id ? (
                      <SelectionPopover
                        selection={selection}
                        articleId={data.id}
                        fontScale={fontScale}
                        allowPublicAnnotations={articleAllowsPublicAnnotations}
                        onClose={() => setSelection(null)}
                      />
                    ) : null}
                    {highlightTap && data.id ? (
                      <HighlightActionsPopover
                        highlight={highlightTap.highlight}
                        articleId={data.id}
                        fontScale={fontScale}
                        point={highlightTap.point}
                        allowPublicAnnotations={articleAllowsPublicAnnotations}
                        currentInk={
                          highlightInks[
                            highlightTap.highlight.id || highlightTap.highlight.localId || ''
                          ]
                        }
                        onSelectInk={(ink) => {
                          const key = highlightTap.highlight.id || highlightTap.highlight.localId;
                          if (!key) return;
                          setHighlightInks((prev) => ({ ...prev, [key]: ink }));
                          void setHighlightInk(key, ink);
                        }}
                        onClose={() => setHighlightTap(null)}
                      />
                    ) : null}
                  </View>
                </View>
              ) : null}

              {/* Discussion façon Post / Thought en fin d'article */}
              {!isLocked && data.id ? (
                <ArticleCommentsPreview
                  articleId={data.id}
                  articleAuthorId={data.author?.id ?? null}
                  commentsCount={commentsCount}
                  liked={liked}
                  reposted={reposted}
                  bookmarked={bookmarked}
                  currentUser={
                    me
                      ? {
                          id: me.id,
                          name: me.name,
                          username: me.username,
                          logoUrl: me.logoUrl,
                        }
                      : null
                  }
                  onToggleLike={() => likeMutation.mutate(data.id)}
                  onToggleRepost={() => repostMutation.mutate(data.id)}
                  onToggleBookmark={() => bookmark.mutate(data.id)}
                  onOpenQuote={() => openArticleQuoteComposer()}
                  onOpenShare={() => setShareSheetOpen(true)}
                  onOpenDiscussion={() => {
                    playHaptic('Light');
                    enterDiscussionMode();
                  }}
                />
              ) : null}

              {/* Paywall — juste après l'extrait, avant les recommandations */}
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

              {/* Recommandations sémantiques */}
              {data.id ? <SimilarArticles articleId={data.id} /> : null}
            </View>
          </Animated.ScrollView>
        </EdgeFadeView>

        {/* ─── Pilule discrète « Reprendre la lecture » ─── */}
        {resumeCandidate && !layerPickerOpen && !isLocked ? (
          <Animated.View
            entering={reduceMotion ? undefined : FadeIn.duration(150)}
            exiting={reduceMotion ? undefined : FadeOut.duration(110)}
            style={[styles.resumeOuter, { bottom: insets.bottom + 72 }]}
          >
            <NativeGlassSurface
              tier="chrome"
              borderRadius={NATIVE_RADII.pill}
              colorScheme={scheme}
              interactive
              style={styles.resumePill}
            >
              <Pressable
                onPress={handleResumeReading}
                accessibilityRole="button"
                accessibilityLabel={t(
                  'article.resume_reading_aria',
                  'Reprendre la lecture à {percent} %',
                  {
                    percent: Math.round(resumeCandidate.ratio * 100),
                  }
                )}
                style={({ pressed }) => [styles.resumeMain, pressed && styles.pressed]}
              >
                <BookmarkCheck size={15} color={palette.primary} strokeWidth={2.1} />
                <NativeText variant="caption" color={palette.text} tabularNums>
                  {t('article.resume_reading', 'Reprendre · {percent} %', {
                    percent: Math.round(resumeCandidate.ratio * 100),
                  })}
                </NativeText>
              </Pressable>
              <Pressable
                onPress={() => {
                  playHaptic('Light');
                  resumeDismissedRef.current = true;
                  setResumeCandidate(null);
                }}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={t('common.close', 'Fermer')}
                style={({ pressed }) => [styles.resumeClose, pressed && styles.pressed]}
              >
                <X size={13} color={palette.textSecondary} strokeWidth={2.2} />
              </Pressable>
            </NativeGlassSurface>
          </Animated.View>
        ) : null}

        {/* ─── Pilule flottante de sélection de calque (1 tap) ─── */}
        {layerPickerOpen && !isLocked ? (
          <Animated.View
            entering={reduceMotion ? undefined : FadeIn.duration(150)}
            exiting={reduceMotion ? undefined : FadeOut.duration(110)}
            style={[styles.layerPickerOuter, { bottom: insets.bottom + 72 }]}
          >
            <NativeGlassSurface
              tier="chrome"
              borderRadius={NATIVE_RADII.pill}
              colorScheme={scheme}
              interactive
              style={styles.layerPickerPill}
            >
              <Animated.ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.layerPickerScroll}
              >
                {ANNOTATION_LAYER_ORDER.map((layerKey) => {
                  const selected = annotationLayer === layerKey;
                  const label =
                    layerKey === 'all'
                      ? t('annotations.filter_all', 'Toutes')
                      : layerKey === 'author'
                        ? t('annotations.filter_author', 'Auteur')
                        : layerKey === 'mine'
                          ? t('annotations.filter_mine_short', 'Moi')
                          : layerKey === 'public'
                            ? t('annotations.filter_public_short', 'Public')
                            : t('annotations.filter_off', 'Masqué');
                  const count =
                    layerKey === 'all'
                      ? layerCounts.all
                      : layerKey === 'author'
                        ? layerCounts.author
                        : layerKey === 'mine'
                          ? layerCounts.mine
                          : layerKey === 'public'
                            ? layerCounts.public
                            : 0;
                  return (
                    <Pressable
                      key={layerKey}
                      onPress={() => selectAnnotationLayer(layerKey)}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      style={({ pressed }) => [
                        styles.layerChip,
                        selected && { backgroundColor: palette.primarySoft },
                        pressed && styles.pressed,
                      ]}
                    >
                      <NativeText
                        variant="caption"
                        color={selected ? palette.primary : palette.text}
                        numberOfLines={1}
                      >
                        {label}
                      </NativeText>
                      {layerKey !== 'off' && count > 0 ? (
                        <NativeText
                          variant="counter"
                          color={selected ? palette.primary : palette.textTertiary}
                          tabularNums
                        >
                          {count}
                        </NativeText>
                      ) : null}
                    </Pressable>
                  );
                })}
              </Animated.ScrollView>
              <View style={[styles.layerDivider, { backgroundColor: palette.border }]} />
              <Pressable
                onPress={() => {
                  playHaptic('Light');
                  setLayerPickerOpen(false);
                  setAnnotationsSheetOpen(true);
                }}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel={t('annotations.open_list', 'Ouvrir la liste des notes')}
                style={({ pressed }) => [styles.layerChip, pressed && styles.pressed]}
              >
                <List size={15} color={palette.text} strokeWidth={2} />
              </Pressable>
            </NativeGlassSurface>
          </Animated.View>
        ) : null}

        {/* ─── Toolbar flottante basse Liquid Glass (4 actions nettes) ─── */}
        <ArticleToolbar
          bottomInset={insets.bottom}
          animatedStyle={toolbarAnimatedStyle}
          hidden={isScrollingDown}
          isLocked={isLocked}
          annotationsCount={annotationsCount}
          activeLayer={annotationLayer}
          layerPickerOpen={layerPickerOpen}
          commentsCount={commentsCount}
          bookmarked={bookmarked}
          locale={locale}
          onPressLayers={() => setLayerPickerOpen((open) => !open)}
          onLongPressLayers={() => {
            setLayerPickerOpen(false);
            setAnnotationsSheetOpen(true);
          }}
          onOpenComments={() => {
            enterDiscussionMode();
          }}
          onToggleBookmark={() => bookmark.mutate(data.id)}
          onOpenShare={() => {
            setLayerPickerOpen(false);
            setShareSheetOpen(true);
          }}
        />
      </Animated.View>

      {/* ─── Couche Discussion morphée (rétraction continue Article → Post) ─── */}
      {!isLocked ? (
        <Animated.View
          pointerEvents={discussionMode ? 'auto' : 'none'}
          style={[StyleSheet.absoluteFill, discussionBackdropStyle]}
        >
          <Animated.View
            pointerEvents="none"
            style={[
              styles.statusBarMask,
              { height: insets.top, backgroundColor: palette.background },
              data.imageUrl ? discussionStatusBarMaskStyle : undefined,
            ]}
          />
          <Animated.View
            style={[StyleSheet.absoluteFill, { zIndex: 120 }, discussionHeaderAnimatedStyle]}
            pointerEvents="box-none"
          >
            <CustomSubHeader
              onBackPress={exitDiscussionMode}
              centerComponent={
                <View
                  style={{
                    flex: 1,
                    alignItems: 'center',
                    justifyContent: 'center',
                    maxWidth: Math.max(120, windowWidth - 136),
                  }}
                >
                  <Animated.View
                    pointerEvents="none"
                    style={[{ alignItems: 'center' }, discussionTitleFadeStyle]}
                  >
                    <NativeText
                      variant="subheading"
                      color={
                        data.imageUrl && scheme === 'dark' ? 'rgba(255,255,255,0.95)' : palette.text
                      }
                      numberOfLines={1}
                      align="center"
                    >
                      {t('comments.title', 'Discussion')}
                    </NativeText>
                    {commentsCount > 0 ? (
                      <NativeText
                        variant="micro"
                        color={
                          data.imageUrl && scheme === 'dark'
                            ? 'rgba(255,255,255,0.72)'
                            : palette.textSecondary
                        }
                        numberOfLines={1}
                      >
                        {`${commentsCount} ${t('comments.count_suffix', 'commentaire(s)')}`}
                      </NativeText>
                    ) : null}
                  </Animated.View>
                  <Animated.View
                    style={[
                      StyleSheet.absoluteFill,
                      { alignItems: 'center', justifyContent: 'center' },
                      discussionMiniPillStyle,
                    ]}
                  >
                    <Pressable
                      onPress={() => {
                        playHaptic('Light');
                        exitDiscussionMode();
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={t('article.read_full', 'Lire l’article')}
                    >
                      <NativeGlassSurface
                        tier="chrome"
                        borderRadius={NATIVE_RADII.pill}
                        colorScheme={scheme}
                        interactive
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 8,
                          paddingHorizontal: 10,
                          paddingVertical: 6,
                          maxWidth: Math.max(120, windowWidth - 144),
                        }}
                      >
                        {data.imageUrl ? (
                          <Image
                            source={{ uri: data.imageUrl }}
                            style={{ width: 22, height: 22, borderRadius: 6 }}
                            contentFit="cover"
                          />
                        ) : null}
                        <NativeText variant="caption" numberOfLines={1} style={{ flexShrink: 1 }}>
                          {data.title}
                        </NativeText>
                        {liveReadingRatio >= 0.04 && liveReadingRatio <= 0.96 ? (
                          <ReadingProgressRing
                            progress={liveReadingRatio}
                            size={15}
                            strokeWidth={2}
                            trackColor={palette.border}
                            fillColor={palette.primary}
                          />
                        ) : null}
                      </NativeGlassSurface>
                    </Pressable>
                  </Animated.View>
                </View>
              }
              rightComponent={
                <LiquidElasticButton
                  size={40}
                  borderRadius={20}
                  onPress={() => setMoreSheetOpen(true)}
                  accessibilityLabel={t('article.more_options', 'Options de l’article')}
                  icon={<Ellipsis size={20} color={palette.text} strokeWidth={2} />}
                />
              }
            />
          </Animated.View>

          <Animated.ScrollView
            style={[styles.container, { backgroundColor: palette.background }]}
            contentInsetAdjustmentBehavior="never"
            contentContainerStyle={{
              paddingTop: 0,
              paddingBottom: Math.max(insets.bottom, 16) + 128,
            }}
            onScroll={discussionScrollHandler}
            scrollEventThrottle={16}
            keyboardDismissMode="interactive"
            showsVerticalScrollIndicator={false}
          >
            <GestureDetector gesture={retractPullGesture}>
              <Animated.View style={retractedCardAnimatedStyle}>
                <ArticleRetractedPostCard
                  title={data.title}
                  subtitle={subtitle}
                  imageUrl={data.imageUrl}
                  categoryName={data.category?.name ?? null}
                  author={{
                    id: data.author?.id,
                    name: authorName,
                    username: data.author?.username ?? null,
                    logoUrl: data.author?.logoUrl ?? null,
                    isCertified: authorCertified,
                  }}
                  dateLabel={dateLabel}
                  readingTime={data.readingTime}
                  readingProgress={liveReadingRatio}
                  remainingMinutes={
                    data.readingTime
                      ? estimateRemainingMinutes(data.readingTime, liveReadingRatio)
                      : null
                  }
                  topInset={insets.top}
                  scrollY={discussionScrollY}
                  highlightedPassages={highlightedPassages}
                  onPressPassage={(hl) => {
                    exitDiscussionMode();
                    if (
                      typeof hl.canonicalStart === 'number' &&
                      typeof hl.canonicalEnd === 'number' &&
                      hl.contentSha
                    ) {
                      setActiveSpotlight({
                        start: hl.canonicalStart,
                        end: hl.canonicalEnd,
                        sha: hl.contentSha,
                      });
                    }
                  }}
                  targetCoverRef={(node) => {
                    coverTargetNodeRef.current = node;
                  }}
                  coverFlightActive={flightActive}
                  commentsCount={commentsCount}
                  liked={liked}
                  reposted={reposted}
                  bookmarked={bookmarked}
                  onExpandArticle={exitDiscussionMode}
                  onToggleLike={() => likeMutation.mutate(data.id)}
                  onToggleRepost={() => repostMutation.mutate(data.id)}
                  onToggleBookmark={() => bookmark.mutate(data.id)}
                  onOpenQuote={() => openArticleQuoteComposer()}
                  onOpenShare={() => setShareSheetOpen(true)}
                />
              </Animated.View>
            </GestureDetector>
            {data.id ? (
              <Animated.View
                style={[
                  styles.discussionThreadWrap,
                  { backgroundColor: palette.background, minHeight: windowHeight },
                  discussionThreadAnimatedStyle,
                ]}
              >
                <ArticleComments
                  articleId={data.id}
                  currentUserId={myId}
                  articleAuthorId={data.author?.id ?? null}
                  embeddedInSheet
                  showComposer={false}
                  readingExcerpt={readingExcerpt}
                  readingProgress={liveReadingRatio}
                  onQuoteExcerpt={(excerpt) => openArticleQuoteComposer(excerpt)}
                  onReplyRequest={(target) => setReplyTarget(target)}
                />
              </Animated.View>
            ) : null}
          </Animated.ScrollView>

          {data.id && discussionMode ? (
            <Animated.View
              style={[StyleSheet.absoluteFill, discussionComposerAnimatedStyle]}
              pointerEvents="box-none"
            >
              <ArticleDiscussionComposer
                articleId={data.id}
                currentUserId={myId}
                articleTitle={data.title}
                authorHandle={data.author?.username ?? null}
                replyTarget={replyTarget}
                onClearReply={() => setReplyTarget(null)}
                bottomInset={insets.bottom}
              />
            </Animated.View>
          ) : null}
        </Animated.View>
      ) : null}

      {/* ─── Couverture volante shared-element (toujours montée, 0 latence) ─── */}
      {data.imageUrl ? (
        <Animated.View pointerEvents="none" style={flyingCoverStyle}>
          <Image
            source={{ uri: data.imageUrl }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
          />
        </Animated.View>
      ) : null}

      {/* ─── Carte d'explication dédiée à l'auteur ─── */}
      <AuthorNoteSheet
        visible={Boolean(authorNoteHighlight)}
        highlight={authorNoteHighlight}
        author={{
          id: data.author?.id,
          name: authorName,
          username: data.author?.username ?? null,
          logoUrl: data.author?.logoUrl ?? null,
        }}
        isOwn={isOwn}
        bottomInset={insets.bottom}
        onCopyExcerpt={(text) => {
          void Clipboard.setStringAsync(text);
          playHaptic('Light');
          Toast.show(
            t('article.selection_copied', 'Extrait copié dans le presse-papiers'),
            'success'
          );
          setAuthorNoteHighlight(null);
        }}
        onQuoteExcerpt={(text) => {
          setAuthorNoteHighlight(null);
          openArticleQuoteComposer(text);
        }}
        onOpenAllNotes={() => {
          setAuthorNoteHighlight(null);
          setAnnotationsSheetOpen(true);
        }}
        onEdit={(hl) => {
          setAuthorNoteHighlight(null);
          setHighlightTap({ highlight: hl, point: { x: 160, y: 180 } });
        }}
        onClose={() => setAuthorNoteHighlight(null)}
      />

      {/* ─── Sheet Annotations ─── */}
      <NativeSheet
        visible={annotationsSheetOpen}
        onClose={() => setAnnotationsSheetOpen(false)}
        title={t('annotations.title', 'Annotations')}
        subtitle={
          layerCounts.all > 0
            ? `${layerCounts.all} ${t('annotations.count_suffix', 'passage(s)')}`
            : undefined
        }
        bottomInset={insets.bottom}
        style={{ maxHeight: Math.round(windowHeight * 0.84) }}
      >
        {data.id ? (
          <ArticleAnnotations
            articleId={data.id}
            currentUserId={myId}
            articleAuthorId={articleAuthorId}
            allowPublicAnnotations={articleAllowsPublicAnnotations}
            initialFilter={
              annotationLayer === 'author' ||
              annotationLayer === 'public' ||
              annotationLayer === 'mine'
                ? annotationLayer
                : 'all'
            }
            embeddedInSheet
            onJumpToHighlight={(hl) => {
              setAnnotationsSheetOpen(false);
              if (
                typeof hl.canonicalStart === 'number' &&
                typeof hl.canonicalEnd === 'number' &&
                hl.contentSha
              ) {
                setActiveSpotlight({
                  start: hl.canonicalStart,
                  end: hl.canonicalEnd,
                  sha: hl.contentSha,
                });
              } else {
                Toast.show(
                  t('annotations.jump_unavailable', 'Position du passage indisponible.'),
                  'info'
                );
              }
            }}
          />
        ) : null}
      </NativeSheet>

      <ArticleTextSettingsSheet
        visible={textSettingsOpen}
        fontScalePercent={fontScalePercent}
        readerPrefs={readerPrefs}
        bottomInset={insets.bottom}
        onSelectScale={(percent) => void updateFontScale(percent)}
        onChangePrefs={updateReaderPrefs}
        onClose={() => setTextSettingsOpen(false)}
      />

      <ArticleShareSheet
        visible={shareSheetOpen}
        bottomInset={insets.bottom}
        reposted={reposted}
        onClose={() => setShareSheetOpen(false)}
        onSystemShare={() => void handleSystemShare()}
        onCopyLink={() => void handleCopyLink()}
        onToggleRepost={() => repostMutation.mutate(data.id)}
        onOpenQuote={() => openArticleQuoteComposer()}
      />

      <ArticleMoreSheet
        visible={moreSheetOpen}
        articleId={data.id}
        articleTitle={data.title}
        isOwn={isOwn}
        bottomInset={insets.bottom}
        onClose={() => setMoreSheetOpen(false)}
        onOpenStats={() => setStatsSheetOpen(true)}
        onCopyLink={() => void handleCopyLink()}
        onOpenReport={() => setReportOpen(true)}
      />

      <ArticleStatsSheet
        visible={statsSheetOpen}
        isPending={statsQuery.isPending}
        isError={statsQuery.isError}
        stats={stats}
        locale={locale}
        bottomInset={insets.bottom}
        onClose={() => setStatsSheetOpen(false)}
      />

      <ReportSheet
        visible={reportOpen}
        targetId={data.id}
        targetType="article"
        onClose={() => setReportOpen(false)}
      />
    </View>
  );
}

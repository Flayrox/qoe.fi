import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, RefreshControl, Share, StyleSheet, View } from 'react-native';

import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as WebBrowser from 'expo-web-browser';
import { Bookmark, Crown } from 'lucide-react-native';
import Animated, {
  runOnUI,
  scrollTo,
  useAnimatedRef,
  useSharedValue,
} from 'react-native-reanimated';

import { ArticleBody } from '@/components/article/ArticleBody';
import { ArticleAnnotations } from '@/features/article/article-annotations';
import { ArticleComments } from '@/features/article/article-comments';
import { readCachedArticle, writeCachedArticle } from '@/features/article/article-offline';
import { buildArticleShareMessage, buildArticleShareUrl } from '@/features/article/article-share';
import { useArticleAnalytics } from '@/features/article/use-article-analytics';
import { HighlightActionsPopover } from '@/components/article/highlight-actions-popover';
import type { HighlightLike, SelectionInfo } from '@/components/article/html-blocks-core';
import { SelectionPopover } from '@/components/article/selection-popover';
import { SimilarArticles } from '@/components/article/similar-articles';
import { CustomSubHeader } from '@/components/header/CustomSubHeader';
import { LiquidElasticButton } from '@/components/liquid-tab-bar/LiquidElasticButton';
import {
  NativeAvatar,
  NativeBadge,
  NativeButton,
  NativeCard,
  NativeDivider,
  NativeErrorState,
  NativeIconButton,
  NativeInlineMessage,
  NativeLoadingState,
  NativeSegmentedControl,
  NativeText,
  NativeUserHandle,
  ReportSheet,
  Toast,
  useNativeTheme,
} from '@/components/ui';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/features/auth/auth-provider';
import { useUserSettings } from '@/hooks/use-user-settings';
import { useTheme } from '@/hooks/use-theme';
import { normalizeFontScale } from '@/lib/typography';
import { apiClient } from '@/lib/api';
import { formatDate, formatDateTime } from '@qoe/formatters';
import { playHaptic } from '@/lib/haptics';
import { flushPendingHighlights, usePendingHighlightCreates } from '@/lib/highlight-queue';
import { toLocalHighlight } from '@/lib/highlight-queue-core';
import { t } from '@/lib/i18n';
import { feedKeys, type ArticleData } from '@qoe/sdk/mobile';

// =====================================================================
// 📖 ArticleScreen — Lecteur d'article mobile (GET /v1/articles/{slug})
// =====================================================================
// Nécessite `slug` + `publisherId` (le Go renvoie 400 sinon). Le contenu
// est rendu via le mini-renderer HTML maison. Paywall : si le serveur a
// tronqué le contenu (`isTruncated`) ou que l'accès est refusé, on affiche
// un panneau d'abonnement (CTA) — le contenu payant n'est JAMAIS servi
// côté client (zéro-fuite, troncature serveur).
// =====================================================================

// Header flottant (padding haut du contenu) — sert aussi au calcul du
// scroll deep-link (6-d) : le passage doit apparaître SOUS le header.
const CONTENT_TOP_PADDING = 105;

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
  const theme = useTheme();
  const { palette } = useNativeTheme();
  const { session } = useAuth();
  const { data: userSettings } = useUserSettings();
  const fontScale = normalizeFontScale(userSettings?.fontScale);
  const myId = session?.user?.id;
  // Cache hors ligne isolé par compte : les articles mis en cache par un
  // abonné ne sont jamais relus par un autre compte sur le même appareil.
  const cacheScope = myId ?? 'anonymous';
  const [cachedArticle, setCachedArticle] = useState<{
    article: ArticleData;
    cachedAt: number;
  } | null>(null);
  const scrollY = useSharedValue(0);
  const scrollRef = useAnimatedRef<Animated.ScrollView>();
  // Ref sur le wrapper du contenu (mesure WINDOW pour le scroll deep-link).
  const contentNodeRef = useRef<View | null>(null);
  const contentRef = useCallback((node: View | null) => {
    contentNodeRef.current = node;
  }, []);

  // 🔦 Deep-link (6-d) : ArticleHtml signale la position window du passage
  // peint → on la convertit en position dans le contenu scrollable et on
  // scrolle dessus (sous le header flottant).
  const onSpotlightMeasured = useCallback(
    (tokenWindowY: number) => {
      const contentNode = contentNodeRef.current;
      if (!contentNode) return;
      contentNode.measureInWindow((_x, contentWindowY) => {
        const yInContent = CONTENT_TOP_PADDING + (tokenWindowY - contentWindowY) + scrollY.value;
        // scrollTo est un worklet (reanimated) — appel via runOnUI, jamais
        // de synchronisation UI↔JS (piège « Remote Function » déjà croisé).
        runOnUI(() => {
          'worklet';
          scrollTo(scrollRef, 0, Math.max(0, yInContent - 150), true);
        })();
      });
    },
    [scrollY, scrollRef]
  );

  const onScrollMetricsRef = useRef<
    (event: {
      nativeEvent: {
        contentOffset: { y: number };
        contentSize: { height: number };
        layoutMeasurement: { height: number };
      };
    }) => void
  >(() => {});

  const onScrollHandler = (event: any) => {
    scrollY.value = event.nativeEvent.contentOffset.y;
    onScrollMetricsRef.current(event);
  };

  // Dernière version enregistrée localement : affichée immédiatement (ou en
  // repli si le réseau échoue) sans jamais dépasser ce que le serveur a servi.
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
  const data = networkData ?? cachedArticle?.article;
  const usingOfflineCache = Boolean(cachedArticle && !networkData && isError);

  // Paywall : formules publiques de la publication, chargées uniquement si
  // l'article est verrouillé (aucune requête inutile sur un article libre).
  const articleLocked = Boolean(data && (data.isTruncated || !data.accessGranted));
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

  // Stripe Checkout dans le navigateur (jamais d'achat in-app) : même
  // contrat que le web — formule de la publication, sinon repli Qoe Plus.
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
      if (!res.ok) {
        setSubscribeError(
          res.error || t('article.subscribe_error', 'Paiement indisponible pour le moment.')
        );
        return;
      }
      if (!res.data?.url) {
        setSubscribeError(t('article.subscribe_error', 'Paiement indisponible pour le moment.'));
        return;
      }
      await WebBrowser.openBrowserAsync(res.data.url);
    } catch {
      setSubscribeError(t('article.subscribe_error', 'Paiement indisponible pour le moment.'));
    } finally {
      setCheckoutBusy(null);
    }
  };

  // Passage sélectionné par appui long (popover Surligner/Citer/Annoter/Copier).
  const [selection, setSelection] = useState<SelectionInfo | null>(null);

  // 🖍️ Surlignage touché (tap sur un <mark>) → menu d'actions (sans carnet).
  const [highlightTap, setHighlightTap] = useState<{
    highlight: HighlightLike;
    point: { x: number; y: number };
  } | null>(null);

  // La sélection et le tap sur surlignage s'excluent mutuellement : ouvrir
  // l'un ferme l'autre (un tap hors sélection → onSelect(null) ferme les deux).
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

  // Pendant le geste de sélection, on verrouille le scroll de la ScrollView
  // (sinon elle vole le drag après l'appui long).
  const [scrollLock, setScrollLock] = useState(false);

  // Surlignages inline (publics + les miens) — même cache que le menu
  // d'actions d'un surlignage : un seul fetch, plusieurs consommateurs.
  const { data: highlights } = useQuery({
    queryKey: ['highlights', data?.id ?? ''],
    queryFn: async () => {
      if (!data?.id) return [];
      const res = await apiClient.getArticleHighlights(data.id);
      if (!res.ok) return [];
      return res.data;
    },
    enabled: Boolean(data?.id),
  });

  // 🖍️ Surlignages en attente de synchro (enregistrés EN LOCAL à la volée,
  // sans attendre le réseau — voir lib/highlight-queue).
  const pendingCreates = usePendingHighlightCreates(data?.id ?? '');

  // Tranche 1-d — document canonique (blocs serveur + marques par offsets).
  // Jamais pour un article verrouillé : le document complet n'est pas
  // téléchargé si le contenu a été tronqué (zéro-fuite du paywall).
  const { data: canonicalDocument } = useQuery({
    queryKey: ['article-document', data?.id ?? ''],
    queryFn: async () => {
      if (!data?.id) return null;
      const res = await apiClient.getArticleDocument(data.id);
      if (!res.ok) return null;
      return res.data;
    },
    enabled: Boolean(data?.id) && !data?.isTruncated && data?.accessGranted !== false,
  });

  // Fusion optimiste : surlignages serveur + créations locales en attente.
  // Le <mark> apparaît INSTANTANÉMENT à l'écran (ancres canoniques calculées
  // localement pour le rendu natif, repli text+quoteOrdinal sinon), puis la
  // file les synchronise en arrière-plan (l'optimiste est remplacé par la
  // version serveur dans le cache sans flicker).
  const mergedHighlights = useMemo(() => {
    const locals = pendingCreates.map((p) => toLocalHighlight(p, myId, canonicalDocument ?? null));
    return [...locals, ...(highlights ?? [])];
  }, [pendingCreates, highlights, myId, canonicalDocument]);

  // À l'ouverture d'un article, on tente une synchro de la file (rattrapage
  // après une session hors-ligne). Non bloquant.
  useEffect(() => {
    void flushPendingHighlights();
  }, [data?.id]);

  // 📊 Mesure de lecture : vue + session (Umami + Go), sans donnée personnelle.
  const { onScrollMetrics } = useArticleAnalytics({
    articleId: data?.id,
    slug,
    readingTimeMinutes: data?.readingTime ?? 5,
    enabled: Boolean(data?.id),
  });
  useEffect(() => {
    onScrollMetricsRef.current = onScrollMetrics;
  }, [onScrollMetrics]);

  // État bookmark (optimiste local). Le Go ne renvoie pas l'état initial —
  // on le déduit de la bibliothèque au chargement.
  const [bookmarked, setBookmarked] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const queryClient = useQueryClient();
  const bookmark = useMutation({
    mutationFn: async (articleId: string) => {
      const res = await apiClient.toggleBookmark(articleId, 'article');
      if (!res.ok) throw new Error(res.error);
      return res.data.bookmarked;
    },
    onMutate: () => setBookmarked((v) => !v),
    onError: () => setBookmarked((v) => !v),
    onSuccess: (next) => {
      setBookmarked(next);
      void queryClient.invalidateQueries({ queryKey: ['library', 'bookmarks'] });
    },
  });

  // Au chargement de l'article, on vérifie s'il est déjà sauvegardé.
  // ⚠️ Dans un effet (jamais dans le corps du rendu) : un rendu rejoué
  // relançait sinon la requête à chaque passe et pouvait résoudre après
  // démontage.
  const articleId = data?.id;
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
        // réseau indisponible : on garde l'état par défaut (non sauvegardé)
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [articleId]);

  if (!data && isPending) {
    return (
      <ThemedView style={styles.container}>
        <CustomSubHeader title={t('article.title', 'Article')} />
        <NativeLoadingState
          label={t('article.loading', 'Chargement de l’article…')}
          style={{ paddingTop: 115 }}
        />
      </ThemedView>
    );
  }

  if (!data) {
    return (
      <ThemedView style={styles.container}>
        <CustomSubHeader title={t('article.title', 'Article')} />
        <View style={styles.center}>
          <NativeErrorState
            message={t('article.error', 'Impossible de charger l’article')}
            onRetry={() => void refetch()}
            retryLabel={t('common.retry', 'Réessayer')}
            style={{ marginHorizontal: 0 }}
          />
        </View>
      </ThemedView>
    );
  }

  const isLocked = data.isTruncated || !data.accessGranted;
  // Le SDK public ne déclare pas encore customDomain sur publisher alors que
  // le Go le renvoie : on l'accepte sans réécrire le contrat.
  const publisherForShare = data.publisher as
    (NonNullable<ArticleData['publisher']> & { customDomain?: string | null }) | null;
  const articleShareUrl = buildArticleShareUrl({
    slug: data.slug || slug,
    title: data.title,
    canonicalUrl: data.canonicalUrl,
    publisher: publisherForShare,
    originPublisher: data.originPublisher,
  });

  const toggleBookmark = (withHaptic = true) => {
    if (withHaptic) playHaptic('Light');
    bookmark.mutate(data.id);
  };

  const handleShare = async () => {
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
    playHaptic('Light');
    try {
      await Clipboard.setStringAsync(articleShareUrl);
      Toast.show(t('article.link_copied', 'Lien copié.'), 'success');
    } catch {
      Toast.show(t('article.copy_error', 'Copie impossible pour le moment.'), 'error');
    }
  };
  // Le Go expose `allowPublicAnnotations` sur la réponse article ; le type
  // SDK public ne le déclare pas encore (champ additif lu sans le réécrire).
  const articleAllowsPublicAnnotations =
    (data as typeof data & { allowPublicAnnotations?: boolean }).allowPublicAnnotations !== false;
  const tiers = tiersQuery.data ?? [];
  const hasYearlyTier = tiers.some(
    (tier) => typeof tier.yearlyPriceCents === 'number' && tier.yearlyPriceCents > 0
  );
  const formatPrice = (cents: number) => `${(cents / 100).toFixed(2).replace('.', ',')} €`;
  const authorName = data.author?.name || data.author?.username || data.publisher?.name || 'Auteur';
  // Champ additif du serveur (même source de vérité que UserIdentity web).
  const authorCertified = Boolean(
    (data.author as (NonNullable<typeof data.author> & { isCertified?: boolean }) | null)
      ?.isCertified
  );
  const dateLabel = formatDate(
    data.createdAt,
    { day: 'numeric', month: 'long', year: 'numeric' },
    'fr-FR'
  );

  return (
    <ThemedView style={styles.container}>
      {/* ─── Header Custom Flottant Liquid Glass ─── */}
      <CustomSubHeader
        title={data.title}
        subtitle={authorName}
        scrollY={scrollY}
        showTitleOnScrollOnly={true}
        scrollThreshold={80}
        rightComponent={
          <LiquidElasticButton
            size={42}
            borderRadius={21}
            onPress={() => toggleBookmark(false)}
            accessibilityLabel={
              bookmarked
                ? t('article.bookmark_remove', 'Retirer des signets')
                : t('article.bookmark', 'Sauvegarder')
            }
            icon={
              <Bookmark
                size={20}
                color={bookmarked ? palette.primary : palette.text}
                fill={bookmarked ? palette.primary : 'transparent'}
                strokeWidth={2}
              />
            }
          />
        }
      />

      <Animated.ScrollView
        ref={scrollRef}
        contentContainerStyle={[styles.content, { paddingTop: CONTENT_TOP_PADDING }]}
        onScroll={onScrollHandler}
        scrollEventThrottle={16}
        scrollEnabled={!scrollLock}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={() => {
              playHaptic('Light');
              void refetch();
            }}
            tintColor={theme.primary}
            colors={[theme.primary]}
          />
        }
      >
        {/* Wrapper de contenu (ref pour la mesure window du deep-link 6-d) :
            le gap inter-enfants vit ici (un seul enfant dans la ScrollView). */}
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
                    date: formatDateTime(new Date(cachedArticle.cachedAt).toISOString()),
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
                accessibilityLabel={t(
                  'article.offline_retry',
                  'Réessayer de charger l’article en ligne'
                )}
              />
            </NativeCard>
          ) : null}

          {/* Byline unifiée : avatar + nom + badge vérifié + handle + méta */}
          <View style={styles.byline}>
            <NativeAvatar
              user={{
                id: data.author?.id,
                name: authorName,
                username: data.author?.username ?? undefined,
                logoUrl: data.author?.logoUrl,
              }}
              size="sm"
              sizeNumber={38}
            />
            <View style={styles.bylineText}>
              <NativeUserHandle
                user={{
                  name: authorName,
                  username: data.author?.username ?? data.publisher?.slug,
                  isCertified: authorCertified,
                }}
                size="sm"
                handle="inline"
                numberOfLines={1}
              />
              <NativeText variant="caption" tone="secondary">
                {data.readingTime} {t('article.min_read', 'min de lecture')} · {dateLabel}
              </NativeText>
            </View>
          </View>

          <NativeText variant="title">{data.title}</NativeText>

          <View style={styles.metaRow}>
            {data.category ? (
              <NativeBadge
                label={data.category.name}
                tone="neutral"
                size="md"
                textStyle={{ color: palette.primary }}
              />
            ) : null}
            {data.isPremium ? (
              <NativeBadge
                label={t('article.premium', 'Premium')}
                tone="neutral"
                size="md"
                icon={<Crown size={13} color={palette.textSecondary} />}
              />
            ) : null}

            <View style={styles.metaActions}>
              {/* Partager l'article (feuille système) */}
              <NativeIconButton
                onPress={() => void handleShare()}
                accessibilityLabel={t('article.share', 'Partager l’article')}
                variant="plain"
                size="sm"
                icon={<Ionicons name="share-outline" size={18} color={palette.textSecondary} />}
              />

              {/* Copier le lien public */}
              <NativeIconButton
                onPress={() => void handleCopyLink()}
                accessibilityLabel={t('article.copy_link', 'Copier le lien de l’article')}
                variant="plain"
                size="sm"
                icon={<Ionicons name="link-outline" size={18} color={palette.textSecondary} />}
              />

              {/* Signaler l'article */}
              <NativeIconButton
                onPress={() => setReportOpen(true)}
                accessibilityLabel={t('article.report', 'Signaler l’article')}
                variant="plain"
                size="sm"
                icon={<Ionicons name="flag-outline" size={18} color={palette.textSecondary} />}
              />

              {/* Bookmark (sauvegarder l'article) */}
              <NativeIconButton
                onPress={() => toggleBookmark()}
                accessibilityLabel={
                  bookmarked
                    ? t('article.bookmark_remove', 'Retirer des signets')
                    : t('article.bookmark', 'Sauvegarder')
                }
                variant="plain"
                size="sm"
                icon={
                  <Bookmark
                    size={18}
                    color={bookmarked ? palette.primary : palette.textSecondary}
                    fill={bookmarked ? palette.primary : 'transparent'}
                  />
                }
              />
            </View>
          </View>

          {/* Séparateur sous l'en-tête (comme le web) */}
          <NativeDivider style={styles.headerDivider} />

          {/* Contenu (tronqué côté serveur si paywall). */}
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

          {/* 💬 Discussion de l'article (commentaires + réponses) */}
          {!isLocked && data.id ? (
            <ArticleComments articleId={data.id} currentUserId={myId ?? null} />
          ) : null}

          {/* ✍️ Annotations publiques (surlignages + notes + réponses) */}
          {!isLocked && data.id ? (
            <ArticleAnnotations
              articleId={data.id}
              currentUserId={myId ?? null}
              allowPublicAnnotations={articleAllowsPublicAnnotations}
            />
          ) : null}

          {/* 🧠 À lire aussi — recommandations sémantiques (pgvector) */}
          {data.id ? <SimilarArticles articleId={data.id} /> : null}

          {/* Panneau paywall */}
          {isLocked ? (
            <NativeCard variant="outlined" padding="lg" style={styles.paywall}>
              <NativeText variant="subheading" align="center">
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
                            <NativeText variant="footnoteStrong">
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
                              accessibilityLabel={t(
                                'article.subscribe_tier_aria',
                                'S’abonner à la formule {name}',
                                { name: tier.name }
                              )}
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
      <ReportSheet
        visible={reportOpen}
        targetId={data.id}
        targetType="article"
        onClose={() => setReportOpen(false)}
      />
    </ThemedView>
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
    padding: Spacing.three,
    paddingBottom: Spacing.six,
  },
  /** Wrapper du contenu : le gap inter-éléments (ex-contentContainer). */
  contentInner: {
    gap: Spacing.two,
  },
  byline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: Spacing.two,
  },
  bylineText: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    marginTop: Spacing.two,
    flexWrap: 'wrap',
  },
  headerDivider: {
    marginTop: Spacing.three,
  },
  metaActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    marginLeft: 'auto',
  },
  offlineBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  offlineBannerText: {
    flex: 1,
    gap: 2,
  },
  body: {
    marginTop: Spacing.two,
  },
  articleWrap: {
    position: 'relative',
  },
  paywall: {
    marginTop: Spacing.four,
    alignItems: 'center',
    gap: Spacing.two,
  },
  subscribeButton: {
    marginTop: Spacing.two,
    minWidth: 200,
  },
  subscribePanel: {
    alignSelf: 'stretch',
    gap: Spacing.two,
    marginTop: Spacing.two,
  },
  tierCard: {
    gap: 4,
  },
});

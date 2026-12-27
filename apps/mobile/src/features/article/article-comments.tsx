// =====================================================================
// 💬 ArticleComments — discussion d'un article (sheet ou inline)
// =====================================================================
// - Zéro double badge certifié (`showCertified` retiré de `NativeAvatar`
//   car `NativeUserHandle` affiche déjà le badge inline).
// - Actions fines 100 % Lucide (`Heart`, `MessageCircle`, `Trash2`,
//   `Flag`, `ChevronDown`/`ChevronUp`), compteurs `tabular-nums`,
//   `NativeTimestamp` (locale active i18n), `playHaptic()`, `useNativeTheme()`.
// - Supporte `embeddedInSheet` + `showComposer` pour intégrer le champ
//   de réponse dans `NativeKeyboardStickyView` depuis `ArticleScreen`.
// =====================================================================

import { formatCompactCount } from '@qoe/formatters';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bookmark,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Flag,
  Heart,
  MessageCircle,
  Quote,
  Repeat2,
  Send,
  Share as ShareIcon,
  Trash2,
  X,
} from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View, type ViewInstance } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';

import {
  NATIVE_RADII,
  NATIVE_SPACING,
  NativeAvatar,
  NativeBadge,
  NativeButton,
  NativeDivider,
  NativeDropdownMenu,
  NativeFilterChip,
  NativeInlineMessage,
  NativeLoadingState,
  NativeSpinner,
  NativeText,
  NativeTextField,
  NativeTimestamp,
  NativeUserHandle,
  ReportSheet,
  Toast,
  type NativeMenuAction,
  useNativeTheme,
} from '@/components/ui';
import { GlassComposer } from '@/components/composer/glass-composer';
import { useReduceMotion } from '@/hooks/use-user-settings';
import { apiClient } from '@/lib/api';
import { copyText } from '@/lib/clipboard';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';
import { formatResumePercent } from './article-morph';
import { SPRING_SNAPPY } from '@/lib/motion';
import { getI18n } from '@qoe/i18n/core';
import type { ArticleCommentItem, Highlight } from '@qoe/sdk/mobile';

export interface CommentReplyTarget {
  id: string;
  authorLabel: string;
}

type CommentSortKey = 'recent' | 'popular';

export function ArticleComments({
  articleId,
  currentUserId,
  articleAuthorId,
  embeddedInSheet = false,
  showComposer = true,
  onReplyRequest,
  readingExcerpt = null,
  onQuoteExcerpt,
}: {
  articleId: string;
  currentUserId: string | null;
  articleAuthorId?: string | null;
  embeddedInSheet?: boolean;
  showComposer?: boolean;
  onReplyRequest?: (target: CommentReplyTarget) => void;
  readingExcerpt?: string | null;
  onQuoteExcerpt?: (excerpt: string) => void;
}) {
  const queryClient = useQueryClient();
  const { palette } = useNativeTheme();
  const [content, setContent] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sort, setSort] = useState<CommentSortKey>('recent');

  const query = useInfiniteQuery({
    queryKey: ['article-comments', articleId],
    queryFn: async ({ pageParam }: { pageParam: string }) => {
      const res = await apiClient.getArticleComments(articleId, {
        cursor: pageParam || undefined,
        limit: 20,
      });
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
    initialPageParam: '',
    getNextPageParam: (lastPage) =>
      lastPage.hasMore && lastPage.nextCursor ? lastPage.nextCursor : undefined,
  });

  const rawItems = useMemo(
    () => query.data?.pages.flatMap((page) => page.items ?? []) ?? [],
    [query.data]
  );
  const items = useMemo(() => {
    if (sort === 'recent') return rawItems;
    return [...rawItems].sort(
      (a, b) => (b.likeCount ?? 0) - (a.likeCount ?? 0) || (b.replyCount ?? 0) - (a.replyCount ?? 0)
    );
  }, [rawItems, sort]);
  const total = query.data?.pages[0]?.totalCount ?? rawItems.length;

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['article-comments', articleId] });
  };

  const submitRoot = async () => {
    const text = content.trim();
    if (!text || sending) return;
    playHaptic('Medium');
    setSending(true);
    setError(null);
    try {
      const res = await apiClient.postArticleComment(articleId, text, null);
      if (!res.ok) {
        setError(res.error);
        playHaptic('Error');
        return;
      }
      setContent('');
      playHaptic('Success');
      refresh();
    } catch {
      setError(t('comments.post_error', 'Publication impossible.'));
      playHaptic('Error');
    } finally {
      setSending(false);
    }
  };

  return (
    <View style={[styles.root, !embeddedInSheet && styles.rootStandalone]}>
      {!embeddedInSheet ? (
        <>
          <NativeDivider />
          <View style={styles.headingRow}>
            <NativeText variant="subheading">{t('comments.title', 'Discussion')}</NativeText>
            {total > 0 ? (
              <NativeText variant="counter" tone="secondary" tabularNums>
                {total}
              </NativeText>
            ) : null}
          </View>
        </>
      ) : null}

      {rawItems.length > 1 ? (
        <View style={styles.sortRow}>
          <NativeFilterChip
            label={t('comments.sort_recent', 'Récents')}
            selected={sort === 'recent'}
            tone="monochrome"
            onPress={() => {
              playHaptic('Selection');
              setSort('recent');
            }}
          />
          <NativeFilterChip
            label={t('comments.sort_popular', 'Populaires')}
            selected={sort === 'popular'}
            tone="monochrome"
            onPress={() => {
              playHaptic('Selection');
              setSort('popular');
            }}
          />
        </View>
      ) : null}

      {query.isPending ? (
        <NativeLoadingState label={t('comments.loading', 'Chargement des commentaires…')} />
      ) : query.isError ? (
        <NativeInlineMessage
          message={t('comments.load_error', 'Impossible de charger les commentaires.')}
          tone="danger"
        />
      ) : items.length === 0 ? (
        readingExcerpt ? (
          <View style={styles.emptyExcerptWrap}>
            <View
              style={[
                styles.emptyExcerptBar,
                {
                  borderLeftColor: palette.primary,
                },
              ]}
            >
              <NativeText variant="micro" tone="brand">
                {t('comments.excerpt_eyebrow', 'À cet endroit de votre lecture')}
              </NativeText>
              <NativeText variant="body" color={palette.text} style={styles.emptyExcerptText}>
                {readingExcerpt}
              </NativeText>
            </View>
            <NativeText variant="footnote" tone="secondary">
              {t('comments.excerpt_prompt', 'Qu’est-ce que ce passage vous inspire ?')}
            </NativeText>
            {onQuoteExcerpt ? (
              <Pressable
                onPress={() => {
                  playHaptic('Light');
                  onQuoteExcerpt(readingExcerpt);
                }}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel={t('comments.quote_excerpt', 'Citer cet extrait')}
                style={({ pressed }) => [
                  styles.emptyExcerptButton,
                  {
                    backgroundColor: palette.surfaceElevated,
                    borderColor: palette.border,
                  },
                  pressed && styles.pressed,
                ]}
              >
                <Quote size={14} color={palette.text} strokeWidth={2} />
                <NativeText variant="caption" color={palette.text}>
                  {t('comments.quote_excerpt', 'Citer cet extrait')}
                </NativeText>
              </Pressable>
            ) : null}
          </View>
        ) : (
          <View style={styles.emptyStateCentered}>
            <View style={[styles.emptyIconCircle, { backgroundColor: palette.surfaceElevated }]}>
              <MessageCircle size={20} color={palette.textSecondary} strokeWidth={1.8} />
            </View>
            <NativeText variant="bodyStrong" align="center">
              {t('comments.empty_title', 'Lancez la conversation')}
            </NativeText>
            <NativeText variant="footnote" tone="secondary" align="center">
              {t('comments.empty_subtitle', 'Partagez votre point de vue sur cet article.')}
            </NativeText>
          </View>
        )
      ) : (
        <View style={styles.list}>
          {items.map((comment, index) => (
            <View key={comment.id}>
              {index > 0 ? <NativeDivider style={styles.rowDivider} /> : null}
              <CommentNode
                comment={comment}
                articleId={articleId}
                currentUserId={currentUserId}
                articleAuthorId={articleAuthorId}
                depth={0}
                onChanged={refresh}
                onReplyRequest={onReplyRequest}
              />
            </View>
          ))}
          {query.hasNextPage ? (
            <Pressable
              onPress={() => {
                playHaptic('Light');
                void query.fetchNextPage();
              }}
              hitSlop={8}
              disabled={query.isFetchingNextPage}
              style={({ pressed }) => [styles.loadMoreRow, pressed && styles.pressed]}
            >
              {query.isFetchingNextPage ? (
                <NativeSpinner size="small" color={palette.textSecondary} />
              ) : (
                <NativeText variant="footnoteStrong" tone="brand">
                  {t('comments.load_more', 'Afficher plus de commentaires')}
                </NativeText>
              )}
            </Pressable>
          ) : null}
        </View>
      )}

      {error ? <NativeInlineMessage message={error} tone="danger" /> : null}

      {showComposer ? (
        currentUserId ? (
          <View
            style={[
              styles.composerCard,
              {
                backgroundColor: palette.surfaceElevated,
                borderColor: palette.border,
              },
            ]}
          >
            <View style={styles.composerField}>
              <NativeTextField
                value={content}
                onChangeText={setContent}
                placeholder={t('comments.placeholder', 'Ajouter un commentaire…')}
                accessibilityLabel={t('comments.placeholder', 'Ajouter un commentaire…')}
                multiline
                maxLength={2000}
                editable={!sending}
              />
            </View>
            <Pressable
              onPress={() => void submitRoot()}
              disabled={!content.trim() || sending}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={t('comments.send', 'Envoyer')}
              style={({ pressed }) => [
                styles.sendButton,
                {
                  backgroundColor: content.trim() ? palette.primary : palette.border,
                },
                pressed && content.trim() ? styles.pressed : null,
              ]}
            >
              {sending ? (
                <NativeSpinner size="small" color={palette.onPrimary} />
              ) : (
                <Send size={16} color={palette.onPrimary} strokeWidth={2} />
              )}
            </Pressable>
          </View>
        ) : (
          <NativeText variant="footnote" tone="secondary">
            {t('comments.login_required', 'Connectez-vous pour participer à la discussion.')}
          </NativeText>
        )
      ) : null}
    </View>
  );
}

/** Barre d'engagement unifiée façon `ThoughtActions` (Répondre · Repartager/Citer · J'aime · Signet · Partager). */
function ArticleEngagementBar({
  commentsCount,
  liked,
  reposted,
  bookmarked,
  onPressReply,
  onToggleLike,
  onToggleRepost,
  onOpenQuote,
  onToggleBookmark,
  onOpenShare,
}: {
  commentsCount: number;
  liked?: boolean;
  reposted?: boolean;
  bookmarked?: boolean;
  onPressReply?: () => void;
  onToggleLike?: () => void;
  onToggleRepost?: () => void;
  onOpenQuote?: () => void;
  onToggleBookmark?: () => void;
  onOpenShare?: () => void;
}) {
  const { palette } = useNativeTheme();
  const reduceMotion = useReduceMotion();
  const locale = getI18n().locale || 'fr';

  const likeScale = useSharedValue(1);
  const repostScale = useSharedValue(1);
  const bookmarkScale = useSharedValue(1);
  const prevLiked = useRef(Boolean(liked));
  const prevReposted = useRef(Boolean(reposted));
  const prevBookmarked = useRef(Boolean(bookmarked));

  useEffect(() => {
    const was = prevLiked.current;
    prevLiked.current = Boolean(liked);
    if (liked && !was && !reduceMotion) {
      likeScale.value = withSequence(withSpring(1.14, SPRING_SNAPPY), withSpring(1, SPRING_SNAPPY));
    }
  }, [liked, reduceMotion, likeScale]);

  useEffect(() => {
    const was = prevReposted.current;
    prevReposted.current = Boolean(reposted);
    if (reposted && !was && !reduceMotion) {
      repostScale.value = withSequence(
        withSpring(1.14, SPRING_SNAPPY),
        withSpring(1, SPRING_SNAPPY)
      );
    }
  }, [reposted, reduceMotion, repostScale]);

  useEffect(() => {
    const was = prevBookmarked.current;
    prevBookmarked.current = Boolean(bookmarked);
    if (bookmarked && !was && !reduceMotion) {
      bookmarkScale.value = withSequence(
        withSpring(1.14, SPRING_SNAPPY),
        withSpring(1, SPRING_SNAPPY)
      );
    }
  }, [bookmarked, reduceMotion, bookmarkScale]);

  const likeStyle = useAnimatedStyle(() => ({ transform: [{ scale: likeScale.value }] }));
  const repostStyle = useAnimatedStyle(() => ({ transform: [{ scale: repostScale.value }] }));
  const bookmarkStyle = useAnimatedStyle(() => ({ transform: [{ scale: bookmarkScale.value }] }));

  const repostActions: NativeMenuAction[] = [
    ...(onToggleRepost
      ? [
          {
            id: 'repost',
            title: reposted
              ? t('feed.remove_repost', 'Retirer le repartage')
              : t('feed.repost', 'Repartager'),
            icon: Repeat2,
            sfSymbol: 'arrow.2.squarepath',
            selected: Boolean(reposted),
          },
        ]
      : []),
    ...(onOpenQuote
      ? [
          {
            id: 'quote',
            title: t('article.quote_in_thought', 'Citer en pensée'),
            icon: Quote,
            sfSymbol: 'text.quote',
          },
        ]
      : []),
  ];

  return (
    <View style={styles.engagementBarInner}>
      <Pressable
        disabled={!onPressReply}
        onPress={() => {
          playHaptic('Light');
          onPressReply?.();
        }}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={t('comments.title', 'Discussion')}
        style={({ pressed }) => [styles.engagementItem, pressed && onPressReply && styles.pressed]}
      >
        <MessageCircle size={18} color={palette.textSecondary} strokeWidth={1.8} />
        {commentsCount > 0 ? (
          <NativeText variant="counter" tone="secondary" tabularNums>
            {formatCompactCount(commentsCount, { locale })}
          </NativeText>
        ) : null}
      </Pressable>

      {repostActions.length > 0 ? (
        <NativeDropdownMenu
          actions={repostActions}
          onSelect={(actionId) => {
            if (actionId === 'repost') onToggleRepost?.();
            else if (actionId === 'quote') onOpenQuote?.();
          }}
        >
          <View
            style={styles.engagementItem}
            accessibilityRole="button"
            accessibilityLabel={t('feed.repost', 'Repartager')}
            accessibilityState={{ selected: Boolean(reposted) }}
          >
            <Animated.View style={repostStyle}>
              <Repeat2
                size={18}
                color={reposted ? palette.engagementRepost : palette.textSecondary}
                strokeWidth={reposted ? 2.2 : 1.8}
              />
            </Animated.View>
          </View>
        </NativeDropdownMenu>
      ) : null}

      {onToggleLike ? (
        <Pressable
          onPress={onToggleLike}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={t('feed.like', 'J’aime')}
          accessibilityState={{ selected: Boolean(liked) }}
          style={({ pressed }) => [styles.engagementItem, pressed && styles.pressed]}
        >
          <Animated.View style={likeStyle}>
            <Heart
              size={18}
              color={liked ? palette.engagementLike : palette.textSecondary}
              fill={liked ? palette.engagementLike : 'transparent'}
              strokeWidth={liked ? 2.2 : 1.8}
            />
          </Animated.View>
        </Pressable>
      ) : null}

      {onToggleBookmark ? (
        <Pressable
          onPress={onToggleBookmark}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={
            bookmarked
              ? t('article.bookmark_remove', 'Retirer des signets')
              : t('article.bookmark', 'Sauvegarder')
          }
          style={({ pressed }) => [styles.engagementItem, pressed && styles.pressed]}
        >
          <Animated.View style={bookmarkStyle}>
            <Bookmark
              size={18}
              color={bookmarked ? palette.engagementBookmark : palette.textSecondary}
              fill={bookmarked ? palette.engagementBookmark : 'transparent'}
              strokeWidth={bookmarked ? 2.2 : 1.8}
            />
          </Animated.View>
        </Pressable>
      ) : null}

      {onOpenShare ? (
        <Pressable
          onPress={() => {
            playHaptic('Light');
            onOpenShare();
          }}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={t('article.share', 'Partager l’article')}
          style={({ pressed }) => [styles.engagementItem, pressed && styles.pressed]}
        >
          <ShareIcon size={18} color={palette.textSecondary} strokeWidth={1.8} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** Anneau SVG circulaire de progression de lecture (départ 12h). */
export function ReadingProgressRing({
  progress,
  size = 18,
  strokeWidth = 2.2,
  trackColor,
  fillColor,
}: {
  progress: number;
  size?: number;
  strokeWidth?: number;
  trackColor: string;
  fillColor: string;
}) {
  const clamped = Math.min(1, Math.max(0, Number.isFinite(progress) ? progress : 0));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - clamped);
  const center = size / 2;

  return (
    <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <Circle
        cx={center}
        cy={center}
        r={radius}
        stroke={trackColor}
        strokeWidth={strokeWidth}
        fill="none"
      />
      <Circle
        cx={center}
        cy={center}
        r={radius}
        stroke={fillColor}
        strokeWidth={strokeWidth}
        strokeDasharray={`${circumference} ${circumference}`}
        strokeDashoffset={dashOffset}
        strokeLinecap="round"
        fill="none"
        rotation={-90}
        origin={`${center}, ${center}`}
      />
    </Svg>
  );
}

/**
 * En-tête « article rétracté en Post » plein écran (full-bleed hero) :
 * couverture montant jusqu'au bord supérieur derrière la barre d'état et
 * les boutons en verre, parallax au tirage vers le bas, Signet vivant avec
 * anneau circulaire, typographie sans-serif nette (zéro cliché serif/italique),
 * colonne auteur reliée au fil et ruban des passages qui font réagir.
 */
export function ArticleRetractedPostCard({
  title,
  subtitle,
  imageUrl,
  categoryName,
  author,
  dateLabel,
  readingTime,
  readingProgress = 0,
  remainingMinutes = null,
  topInset = 0,
  scrollY,
  highlightedPassages = [],
  onPressPassage,
  targetCoverRef,
  hideInlineCover = false,
  coverFlightActive,
  commentsCount,
  liked = false,
  reposted = false,
  bookmarked,
  onExpandArticle,
  onToggleLike,
  onToggleRepost,
  onToggleBookmark,
  onOpenQuote,
  onOpenShare,
}: {
  title: string;
  subtitle?: string | null;
  imageUrl?: string | null;
  categoryName?: string | null;
  author: {
    id?: string;
    name: string;
    username?: string | null;
    logoUrl?: string | null;
    isCertified?: boolean;
  };
  dateLabel?: string | null;
  readingTime?: number | null;
  readingProgress?: number;
  remainingMinutes?: number | null;
  topInset?: number;
  scrollY?: SharedValue<number>;
  highlightedPassages?: readonly Highlight[];
  onPressPassage?: (highlight: Highlight) => void;
  targetCoverRef?: (node: ViewInstance | null) => void;
  hideInlineCover?: boolean;
  coverFlightActive?: SharedValue<number>;
  commentsCount: number;
  liked?: boolean;
  reposted?: boolean;
  bookmarked: boolean;
  onExpandArticle: () => void;
  onToggleLike?: () => void;
  onToggleRepost?: () => void;
  onToggleBookmark: () => void;
  onOpenQuote: () => void;
  onOpenShare: () => void;
}) {
  const { palette, scheme } = useNativeTheme();
  const isDark = scheme === 'dark';
  const resumePct = formatResumePercent(readingProgress);
  const heroHeight = topInset + 244;
  const metaParts: string[] = [];
  if (dateLabel) metaParts.push(dateLabel);
  if (readingTime) metaParts.push(`${readingTime} ${t('article.min_read_short', 'min')}`);

  const hasRemainingLabel = resumePct !== null && remainingMinutes !== null && remainingMinutes > 0;
  const bookmarkLabel = hasRemainingLabel
    ? t('article.remaining_pill', '{minutes} min rest.', { minutes: remainingMinutes })
    : resumePct !== null
      ? t('article.resume_pill_short', 'Reprendre · {percent} %', { percent: resumePct })
      : t('article.read_short', 'Lire');

  const targetCoverAnimatedStyle = useAnimatedStyle(() => ({
    opacity: coverFlightActive ? (coverFlightActive.value >= 0.5 ? 0 : 1) : 1,
  }));

  const heroParallaxStyle = useAnimatedStyle(() => {
    const y = scrollY ? scrollY.value : 0;
    if (y >= 0) {
      return { transform: [{ translateY: 0 }, { scale: 1 }] };
    }
    const pull = Math.abs(y);
    return {
      transform: [{ translateY: y / 2 }, { scale: 1 + pull / 260 }],
    };
  });

  const bookmarkPillAnimatedStyle = useAnimatedStyle(() => {
    const y = scrollY ? scrollY.value : 0;
    if (y >= 0) return { transform: [{ scale: 1 }] };
    return {
      transform: [{ scale: 1 + Math.min(0.08, Math.abs(y) / 800) }],
    };
  });

  const topScrimColors: [string, string, string] = isDark
    ? ['rgba(0,0,0,0.60)', 'rgba(0,0,0,0.28)', 'rgba(0,0,0,0)']
    : ['rgba(255,255,255,0.84)', 'rgba(255,255,255,0.56)', 'rgba(255,255,255,0)'];
  const bottomScrimColors: [string, string, string] = isDark
    ? ['rgba(0,0,0,0)', 'rgba(0,0,0,0.62)', palette.background]
    : ['rgba(255,255,255,0)', 'rgba(255,255,255,0.82)', palette.background];
  const heroTitleColor = imageUrl && isDark ? 'rgba(255,255,255,0.97)' : palette.text;
  const heroSubtitleColor = imageUrl && isDark ? 'rgba(255,255,255,0.74)' : palette.textSecondary;

  return (
    <View style={[styles.retractedRoot, { borderBottomColor: palette.border }]}>
      {/* Hero plein écran (cible exacte du vol shared-element) */}
      <Pressable
        onPress={() => {
          playHaptic('Light');
          onExpandArticle();
        }}
        accessibilityRole="button"
        accessibilityLabel={
          resumePct !== null
            ? t('article.resume_reading_aria', 'Reprendre la lecture à {percent} %', {
                percent: resumePct,
              })
            : t('article.read_full', 'Lire l’article')
        }
        style={({ pressed }) => [
          imageUrl
            ? [styles.heroContainer, { height: heroHeight, paddingTop: topInset + 68 }]
            : [styles.heroFallback, { paddingTop: topInset + 68 }],
          pressed && styles.pressed,
        ]}
      >
        {imageUrl ? (
          <View
            ref={targetCoverRef}
            collapsable={false}
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          >
            <Animated.View
              style={[StyleSheet.absoluteFill, targetCoverAnimatedStyle, heroParallaxStyle]}
            >
              <Image
                source={{ uri: imageUrl }}
                style={[StyleSheet.absoluteFill, hideInlineCover && styles.hiddenCover]}
                contentFit="cover"
              />
            </Animated.View>
            <LinearGradient
              colors={topScrimColors}
              locations={[0, 0.55, 1]}
              style={[styles.heroTopScrim, { height: topInset + 88 }]}
            />
            <LinearGradient
              colors={bottomScrimColors}
              locations={isDark ? [0.25, 0.72, 1] : [0.38, 0.78, 1]}
              style={StyleSheet.absoluteFill}
            />
          </View>
        ) : null}

        <View style={styles.heroTopRow}>
          {categoryName ? (
            <View
              style={[
                styles.heroCategoryPill,
                imageUrl
                  ? styles.heroGlassPill
                  : { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
              ]}
            >
              <NativeText
                variant="micro"
                color={imageUrl ? 'rgba(255,255,255,0.92)' : palette.primary}
                numberOfLines={1}
              >
                {categoryName}
              </NativeText>
            </View>
          ) : (
            <View />
          )}

          <Animated.View style={bookmarkPillAnimatedStyle}>
            <View
              style={[
                styles.heroResumePill,
                imageUrl
                  ? styles.heroResumeGlass
                  : { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
              ]}
            >
              {resumePct !== null ? (
                <ReadingProgressRing
                  progress={resumePct / 100}
                  size={15}
                  strokeWidth={2.1}
                  trackColor={imageUrl ? 'rgba(255,255,255,0.24)' : palette.border}
                  fillColor={palette.primary}
                />
              ) : (
                <BookOpen
                  size={12}
                  color={imageUrl ? 'rgba(255,255,255,0.95)' : palette.text}
                  strokeWidth={2.1}
                />
              )}
              <NativeText
                variant="micro"
                color={imageUrl ? 'rgba(255,255,255,0.95)' : palette.text}
                tabularNums
              >
                {bookmarkLabel}
              </NativeText>
            </View>
          </Animated.View>
        </View>

        <View style={styles.heroBottomBlock}>
          <NativeText
            variant="title"
            color={heroTitleColor}
            numberOfLines={2}
            style={styles.heroTitle}
          >
            {title}
          </NativeText>
          {subtitle ? (
            <NativeText variant="footnote" color={heroSubtitleColor} numberOfLines={1}>
              {subtitle}
            </NativeText>
          ) : null}
        </View>
      </Pressable>

      {/* Auteur relié aux commentaires par un fil vertical (façon Thread) */}
      <View style={styles.retractedThreadWrap}>
        <View style={styles.retractedThreadRow}>
          <View style={styles.retractedAvatarCol}>
            <NativeAvatar
              user={{
                id: author.id,
                name: author.name,
                username: author.username ?? undefined,
                logoUrl: author.logoUrl ?? undefined,
              }}
              size="feed"
            />
            <View style={[styles.retractedThreadLine, { backgroundColor: palette.borderStrong }]} />
          </View>
          <View style={styles.retractedMetaCol}>
            <NativeUserHandle
              user={{
                id: author.id,
                name: author.name,
                username: author.username,
                isCertified: author.isCertified,
              }}
              size="sm"
              handle="inline"
              fallbackName={author.name}
              numberOfLines={1}
            />
            {metaParts.length > 0 ? (
              <NativeText variant="caption" tone="tertiary">
                {metaParts.join(' · ')}
              </NativeText>
            ) : null}
            <View style={styles.retractedActions}>
              <ArticleEngagementBar
                commentsCount={commentsCount}
                liked={liked}
                reposted={reposted}
                bookmarked={bookmarked}
                onToggleLike={onToggleLike}
                onToggleRepost={onToggleRepost}
                onOpenQuote={onOpenQuote}
                onToggleBookmark={onToggleBookmark}
                onOpenShare={onOpenShare}
              />
            </View>
          </View>
        </View>
      </View>

      {/* Ruban horizontal « Passages qui font réagir » */}
      {highlightedPassages.length > 0 ? (
        <View style={styles.passagesSection}>
          <NativeText variant="micro" tone="secondary" style={styles.passagesLabel}>
            {t('comments.reacting_passages', 'Passages qui font réagir')}
          </NativeText>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.passagesScroll}
          >
            {highlightedPassages.map((hl) => {
              const isOfficial = hl.isOfficial === true;
              const authorLabel = isOfficial
                ? t('annotations.author_note_badge', 'Note de l’auteur')
                : hl.reader?.name || hl.reader?.username || t('comments.reader', 'Lecteur');
              return (
                <Pressable
                  key={hl.id}
                  onPress={() => {
                    playHaptic('Light');
                    onPressPassage?.(hl);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={hl.text}
                  style={({ pressed }) => [
                    styles.passageCard,
                    {
                      backgroundColor: palette.surfaceElevated,
                      borderColor: palette.border,
                    },
                    pressed && styles.pressed,
                  ]}
                >
                  <View
                    style={[
                      styles.passageAccentBar,
                      { backgroundColor: isOfficial ? palette.primary : palette.borderStrong },
                    ]}
                  />
                  <View style={styles.passageCardBody}>
                    <NativeText
                      variant="footnote"
                      color={palette.text}
                      numberOfLines={3}
                      style={styles.passageText}
                    >
                      {hl.text}
                    </NativeText>
                    <View style={styles.passageFooter}>
                      <NativeText
                        variant="micro"
                        color={isOfficial ? palette.primary : palette.textTertiary}
                        numberOfLines={1}
                        style={styles.passageAuthor}
                      >
                        {authorLabel}
                      </NativeText>
                      {(hl.upvotesCount ?? 0) > 0 ? (
                        <NativeText variant="micro" tone="tertiary" tabularNums>
                          {`· ${hl.upvotesCount}`}
                        </NativeText>
                      ) : null}
                    </View>
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      ) : null}
    </View>
  );
}

/**
 * Capsule de réponse en bas de la vue Discussion in-place, calquée sur
 * `ThreadReplyComposer` (`GlassComposer` flottant qui s'élève avec le clavier).
 */
export function ArticleDiscussionComposer({
  articleId,
  currentUserId,
  articleTitle,
  authorHandle,
  replyTarget,
  onClearReply,
  bottomInset,
}: {
  articleId: string;
  currentUserId: string | null;
  articleTitle: string;
  authorHandle?: string | null;
  replyTarget?: CommentReplyTarget | null;
  onClearReply?: () => void;
  bottomInset: number;
}) {
  void articleTitle;
  const queryClient = useQueryClient();
  const { palette } = useNativeTheme();

  if (!currentUserId) {
    return (
      <View
        style={[
          styles.discussionLoginBar,
          {
            backgroundColor: palette.background,
            borderTopColor: palette.border,
            paddingBottom: Math.max(bottomInset, 12),
          },
        ]}
      >
        <NativeText variant="footnote" tone="secondary" align="center">
          {t('comments.login_to_post', 'Connectez-vous pour participer à la discussion.')}
        </NativeText>
      </View>
    );
  }

  const cleanAuthor = authorHandle ? authorHandle.replace(/^@/, '').trim() : '';
  const placeholder = replyTarget
    ? t('comments.reply_to_user', 'Répondre à {user}…', { user: replyTarget.authorLabel })
    : cleanAuthor
      ? t('thread.reply_to_user', 'Répondre à @{user}…', { user: cleanAuthor })
      : t('comments.placeholder', 'Ajouter un commentaire…');

  const quotedChip = replyTarget ? (
    <View style={styles.discussionChipRow}>
      <NativeText
        variant="caption"
        tone="secondary"
        numberOfLines={1}
        style={styles.discussionChipText}
      >
        {t('comments.replying_to', 'En réponse à {user}', { user: replyTarget.authorLabel })}
      </NativeText>
      {onClearReply ? (
        <Pressable
          onPress={() => {
            playHaptic('Light');
            onClearReply();
          }}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={t('common.cancel', 'Annuler')}
        >
          <X size={14} color={palette.textSecondary} strokeWidth={2} />
        </Pressable>
      ) : null}
    </View>
  ) : cleanAuthor ? (
    <NativeText variant="micro" tone="tertiary" numberOfLines={1}>
      {t('thread.replying_to_label', 'En réponse à')} @{cleanAuthor}
    </NativeText>
  ) : undefined;

  const handleSubmit = async (rawText: string) => {
    const text = rawText.trim();
    if (!text) return;
    const res = await apiClient.postArticleComment(articleId, text, replyTarget?.id ?? null);
    if (!res.ok) {
      throw new Error(res.error || t('comments.post_error', 'Publication impossible.'));
    }
    playHaptic('Success');
    if (replyTarget?.id) {
      void queryClient.invalidateQueries({ queryKey: ['comment-replies', replyTarget.id] });
    }
    onClearReply?.();
    void queryClient.invalidateQueries({ queryKey: ['article-comments', articleId] });
    void queryClient.invalidateQueries({ queryKey: ['article-comments-count', articleId] });
  };

  return (
    <GlassComposer
      position="bottom"
      placeholder={placeholder}
      quotedChip={quotedChip}
      onSubmit={handleSubmit}
      closedBottomOffset={Math.max(bottomInset, 12) + 8}
      expandedHeight={140}
      slotExpandable={false}
    />
  );
}

/** Aperçu façon Post / Thought affiché en fin d'article (barre d'engagement + top 3). */
export function ArticleCommentsPreview({
  articleId,
  articleAuthorId,
  commentsCount,
  liked = false,
  reposted = false,
  bookmarked = false,
  currentUser,
  onToggleLike,
  onToggleRepost,
  onToggleBookmark,
  onOpenQuote,
  onOpenShare,
  onOpenDiscussion,
}: {
  articleId: string;
  articleAuthorId?: string | null;
  commentsCount: number;
  liked?: boolean;
  reposted?: boolean;
  bookmarked?: boolean;
  currentUser?: {
    id?: string;
    name?: string | null;
    username?: string | null;
    logoUrl?: string | null;
  } | null;
  onToggleLike?: () => void;
  onToggleRepost?: () => void;
  onToggleBookmark?: () => void;
  onOpenQuote?: () => void;
  onOpenShare?: () => void;
  onOpenDiscussion: () => void;
}) {
  const { palette } = useNativeTheme();
  const locale = getI18n().locale || 'fr';

  const query = useInfiniteQuery({
    queryKey: ['article-comments', articleId],
    queryFn: async ({ pageParam }: { pageParam: string }) => {
      const res = await apiClient.getArticleComments(articleId, {
        cursor: pageParam || undefined,
        limit: 20,
      });
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
    initialPageParam: '',
    getNextPageParam: (lastPage) =>
      lastPage.hasMore && lastPage.nextCursor ? lastPage.nextCursor : undefined,
  });

  const topItems = (query.data?.pages[0]?.items ?? []).filter((c) => !c.tombstone).slice(0, 3);

  return (
    <View style={[styles.previewRoot, { borderTopColor: palette.border }]}>
      <View style={[styles.engagementBar, { borderBottomColor: palette.border }]}>
        <ArticleEngagementBar
          commentsCount={commentsCount}
          liked={liked}
          reposted={reposted}
          bookmarked={bookmarked}
          onPressReply={onOpenDiscussion}
          onToggleLike={onToggleLike}
          onToggleRepost={onToggleRepost}
          onOpenQuote={onOpenQuote}
          onToggleBookmark={onToggleBookmark}
          onOpenShare={onOpenShare}
        />
      </View>

      {/* En-tête Discussion + déclencheur rapide */}
      <View style={styles.previewHead}>
        <NativeText variant="subheading">
          {t('comments.title', 'Discussion')}
          {commentsCount > 0 ? ` · ${commentsCount}` : ''}
        </NativeText>
        <Pressable onPress={onOpenDiscussion} hitSlop={8} accessibilityRole="button">
          <NativeText variant="caption" tone="brand">
            {commentsCount > 0
              ? t('comments.see_all', 'Tout voir')
              : t('comments.start_thread', 'Participer')}
          </NativeText>
        </Pressable>
      </View>

      <Pressable
        onPress={() => {
          playHaptic('Light');
          onOpenDiscussion();
        }}
        accessibilityRole="button"
        accessibilityLabel={t('comments.placeholder', 'Ajouter un commentaire…')}
        style={({ pressed }) => [
          styles.quickReplyPill,
          {
            backgroundColor: palette.surfaceElevated,
            borderColor: palette.border,
          },
          pressed && styles.pressed,
        ]}
      >
        <NativeAvatar
          user={{
            id: currentUser?.id,
            name: currentUser?.name ?? null,
            username: currentUser?.username ?? null,
            logoUrl: currentUser?.logoUrl ?? null,
          }}
          size="xs"
        />
        <NativeText variant="footnote" tone="tertiary" style={styles.quickReplyPlaceholder}>
          {t('comments.placeholder', 'Ajouter un commentaire…')}
        </NativeText>
      </Pressable>

      {topItems.length > 0 ? (
        <View style={styles.previewList}>
          {topItems.map((comment, idx) => {
            const authorName =
              comment.author?.name || comment.author?.username || t('comments.reader', 'Lecteur');
            const isArticleAuthor = Boolean(
              articleAuthorId && comment.author?.id === articleAuthorId
            );
            return (
              <Pressable
                key={comment.id}
                onPress={onOpenDiscussion}
                style={({ pressed }) => [
                  styles.previewItem,
                  idx < topItems.length - 1 && {
                    borderBottomWidth: StyleSheet.hairlineWidth,
                    borderBottomColor: palette.border,
                    paddingBottom: NATIVE_SPACING.sm,
                  },
                  pressed && styles.pressed,
                ]}
              >
                <NativeAvatar
                  user={{
                    id: comment.author?.id,
                    name: comment.author?.name ?? null,
                    username: comment.author?.username ?? null,
                    logoUrl: comment.author?.logoUrl ?? null,
                  }}
                  size="sm"
                />
                <View style={styles.previewBody}>
                  <View style={styles.commentHeader}>
                    <NativeUserHandle
                      user={{
                        id: comment.author?.id,
                        name: comment.author?.name,
                        username: comment.author?.username,
                        isCertified: comment.author?.isCertified,
                      }}
                      size="xs"
                      handle="inline"
                      timestamp={
                        <NativeTimestamp timestamp={comment.createdAt} dot locale={locale} />
                      }
                      fallbackName={authorName}
                      numberOfLines={1}
                      style={styles.commentHandle}
                    />
                    {isArticleAuthor ? (
                      <NativeBadge
                        label={t('comments.author_badge', 'Auteur')}
                        tone="brand"
                        size="sm"
                      />
                    ) : null}
                  </View>
                  <NativeText variant="body" numberOfLines={3}>
                    {comment.content}
                  </NativeText>
                  <View style={styles.previewActionsRow}>
                    <View style={styles.previewActionMetric}>
                      <Heart size={13} color={palette.textTertiary} strokeWidth={1.8} />
                      {(comment.likeCount ?? 0) > 0 ? (
                        <NativeText variant="counter" tone="tertiary" tabularNums>
                          {comment.likeCount}
                        </NativeText>
                      ) : null}
                    </View>
                    <View style={styles.previewActionMetric}>
                      <MessageCircle size={13} color={palette.textTertiary} strokeWidth={1.8} />
                      {(comment.replyCount ?? 0) > 0 ? (
                        <NativeText variant="counter" tone="tertiary" tabularNums>
                          {comment.replyCount}
                        </NativeText>
                      ) : null}
                    </View>
                  </View>
                </View>
              </Pressable>
            );
          })}
          {commentsCount > topItems.length ? (
            <Pressable
              onPress={onOpenDiscussion}
              hitSlop={6}
              accessibilityRole="button"
              style={({ pressed }) => [styles.seeAllFooter, pressed && styles.pressed]}
            >
              <NativeText variant="footnoteStrong" tone="brand">
                {t('comments.see_all_count', 'Voir toute la discussion ({count})', {
                  count: commentsCount,
                })}
              </NativeText>
            </Pressable>
          ) : null}
        </View>
      ) : (
        <Pressable
          onPress={onOpenDiscussion}
          style={({ pressed }) => [styles.previewEmpty, pressed && styles.pressed]}
        >
          <NativeText variant="footnote" tone="secondary">
            {t('comments.empty', 'Aucun commentaire pour l’instant. Ouvrez la discussion.')}
          </NativeText>
        </Pressable>
      )}
    </View>
  );
}

/** Barre de saisie collante dédiée au `NativeKeyboardStickyView` dans la sheet. */
export function ArticleCommentComposer({
  articleId,
  currentUserId,
  replyTarget,
  onClearReply,
  onSubmitted,
}: {
  articleId: string;
  currentUserId: string | null;
  replyTarget?: CommentReplyTarget | null;
  onClearReply?: () => void;
  onSubmitted?: () => void;
}) {
  const queryClient = useQueryClient();
  const { palette } = useNativeTheme();
  const [content, setContent] = useState('');
  const [sending, setSending] = useState(false);

  if (!currentUserId) {
    return (
      <View
        style={[
          styles.stickyLoginHint,
          { backgroundColor: palette.card, borderTopColor: palette.border },
        ]}
      >
        <NativeText variant="footnote" tone="secondary" align="center">
          {t('comments.login_required', 'Connectez-vous pour participer à la discussion.')}
        </NativeText>
      </View>
    );
  }

  const submit = async () => {
    const text = content.trim();
    if (!text || sending) return;
    playHaptic('Medium');
    setSending(true);
    try {
      const parentId = replyTarget?.id ?? null;
      const res = await apiClient.postArticleComment(articleId, text, parentId);
      if (!res.ok) {
        Toast.show(res.error || t('comments.post_error', 'Publication impossible.'), 'error');
        playHaptic('Error');
        return;
      }
      setContent('');
      playHaptic('Success');
      void queryClient.invalidateQueries({ queryKey: ['article-comments', articleId] });
      if (parentId) {
        void queryClient.invalidateQueries({ queryKey: ['comment-replies', parentId] });
        onClearReply?.();
      }
      onSubmitted?.();
    } catch {
      Toast.show(t('comments.post_error', 'Publication impossible.'), 'error');
      playHaptic('Error');
    } finally {
      setSending(false);
    }
  };

  const canSend = Boolean(content.trim()) && !sending;

  return (
    <View
      style={{
        backgroundColor: palette.card,
        borderTopColor: palette.border,
        borderTopWidth: StyleSheet.hairlineWidth,
      }}
    >
      {replyTarget ? (
        <View style={styles.replyBanner}>
          <NativeText
            variant="caption"
            tone="secondary"
            numberOfLines={1}
            style={styles.replyBannerText}
          >
            {t('comments.replying_to', 'En réponse à {name}', { name: replyTarget.authorLabel })}
          </NativeText>
          <Pressable
            onPress={() => {
              playHaptic('Light');
              onClearReply?.();
            }}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t('common.cancel', 'Annuler')}
          >
            <X size={14} color={palette.textSecondary} strokeWidth={2.2} />
          </Pressable>
        </View>
      ) : null}
      <View style={styles.stickyComposerInner}>
        <View style={styles.stickyInputWrap}>
          <NativeTextField
            value={content}
            onChangeText={setContent}
            placeholder={
              replyTarget
                ? t('comments.reply_placeholder', 'Écrire une réponse…')
                : t('comments.placeholder', 'Ajouter un commentaire…')
            }
            accessibilityLabel={
              replyTarget
                ? t('comments.reply_placeholder', 'Écrire une réponse…')
                : t('comments.placeholder', 'Ajouter un commentaire…')
            }
            multiline
            maxLength={2000}
            editable={!sending}
          />
        </View>
        <Pressable
          onPress={() => void submit()}
          disabled={!canSend}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={t('comments.send', 'Envoyer')}
          style={({ pressed }) => [
            styles.sendButton,
            {
              backgroundColor: canSend ? palette.primary : palette.surfaceElevated,
            },
            pressed && canSend ? styles.pressed : null,
          ]}
        >
          {sending ? (
            <NativeSpinner size="small" color={palette.onPrimary} />
          ) : (
            <Send
              size={16}
              color={canSend ? palette.onPrimary : palette.textTertiary}
              strokeWidth={2}
            />
          )}
        </Pressable>
      </View>
    </View>
  );
}

function CommentNode({
  comment,
  articleId,
  currentUserId,
  articleAuthorId,
  depth,
  onChanged,
  onReplyRequest,
}: {
  comment: ArticleCommentItem;
  articleId: string;
  currentUserId: string | null;
  articleAuthorId?: string | null;
  depth: number;
  onChanged: () => void;
  onReplyRequest?: (target: CommentReplyTarget) => void;
}) {
  const queryClient = useQueryClient();
  const { palette } = useNativeTheme();
  const reduceMotion = useReduceMotion();
  const locale = getI18n().locale || 'fr';
  const heartScale = useSharedValue(1);

  const heartAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: heartScale.value }],
  }));

  const [open, setOpen] = useState(false);
  const [replying, setReplying] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [liked, setLiked] = useState(false);
  const [likeCount, setLikeCount] = useState(comment.likeCount ?? 0);
  const [liking, setLiking] = useState(false);

  useEffect(() => {
    setLikeCount(comment.likeCount ?? 0);
  }, [comment.likeCount]);

  const replies = useInfiniteQuery({
    queryKey: ['comment-replies', comment.id],
    queryFn: async ({ pageParam }: { pageParam: string }) => {
      const res = await apiClient.getPostReplies(comment.id, {
        cursor: pageParam || undefined,
        limit: 20,
      });
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
    initialPageParam: '',
    getNextPageParam: (lastPage) =>
      lastPage.hasMore && lastPage.nextCursor ? lastPage.nextCursor : undefined,
    enabled: open,
  });

  const replyItems = replies.data?.pages.flatMap((page) => page.items ?? []) ?? [];
  const replyCount = comment.replyCount ?? 0;
  const isTombstone = Boolean(comment.tombstone);
  const authorName =
    comment.author?.name || comment.author?.username || t('comments.reader', 'Lecteur');
  const canDelete = Boolean(currentUserId && comment.author?.id === currentUserId);
  const isArticleAuthor = Boolean(articleAuthorId && comment.author?.id === articleAuthorId);

  const reloadAll = () => {
    void queryClient.invalidateQueries({ queryKey: ['comment-replies', comment.id] });
    onChanged();
  };

  const submitReply = async () => {
    const text = replyText.trim();
    if (!text || busy) return;
    playHaptic('Medium');
    setBusy(true);
    setError(null);
    try {
      const res = await apiClient.postArticleComment(articleId, text, comment.id);
      if (!res.ok) {
        setError(res.error);
        playHaptic('Error');
        return;
      }
      setReplyText('');
      setReplying(false);
      setOpen(true);
      playHaptic('Success');
      reloadAll();
    } catch {
      setError(t('comments.reply_error', 'Réponse impossible.'));
      playHaptic('Error');
    } finally {
      setBusy(false);
    }
  };

  const toggleCommentLike = async () => {
    if (liking) return;
    if (!currentUserId) {
      Toast.show(t('comments.login_to_like', 'Connectez-vous pour aimer un commentaire.'), 'info');
      return;
    }
    const nextLiked = !liked;
    playHaptic('Medium');
    if (nextLiked && !reduceMotion) {
      heartScale.value = withSequence(
        withSpring(1.14, SPRING_SNAPPY),
        withSpring(1, SPRING_SNAPPY)
      );
    }
    setLiking(true);
    setError(null);
    setLiked(nextLiked);
    setLikeCount((value) => Math.max(0, value + (nextLiked ? 1 : -1)));
    try {
      const res = await apiClient.toggleLike(comment.id);
      if (!res.ok) {
        setLiked(!nextLiked);
        setLikeCount(comment.likeCount ?? 0);
        setError(res.error || t('comments.like_error', 'Action impossible.'));
        return;
      }
      setLiked(res.data.liked);
    } catch {
      setLiked(!nextLiked);
      setLikeCount(comment.likeCount ?? 0);
      setError(t('comments.like_error', 'Action impossible.'));
    } finally {
      setLiking(false);
    }
  };

  const confirmRemove = () => {
    if (busy) return;
    Alert.alert(
      t('comments.delete_title', 'Supprimer ce commentaire ?'),
      t('comments.delete_message', 'Cette action est définitive.'),
      [
        { text: t('common.cancel', 'Annuler'), style: 'cancel' },
        {
          text: t('comments.delete', 'Supprimer'),
          style: 'destructive',
          onPress: () => void remove(),
        },
      ]
    );
  };

  const remove = async () => {
    if (busy) return;
    playHaptic('Light');
    setBusy(true);
    setError(null);
    try {
      const res = await apiClient.deleteArticleComment(comment.id);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      reloadAll();
    } catch {
      setError(t('comments.delete_error', 'Suppression impossible.'));
    } finally {
      setBusy(false);
    }
  };

  const likeColor = liked ? palette.engagementLike : palette.textSecondary;

  return (
    <View
      style={[
        styles.commentRow,
        depth > 0 && [styles.nestedReplyRow, { borderLeftColor: palette.borderStrong }],
      ]}
    >
      <View style={styles.commentMain}>
        {isTombstone ? (
          <View style={[styles.tombstoneAvatar, { borderColor: palette.borderStrong }]} />
        ) : (
          // Zéro double badge : `NativeUserHandle` affiche déjà `isCertified`.
          <NativeAvatar
            user={{
              id: comment.author?.id,
              name: comment.author?.name ?? null,
              username: comment.author?.username ?? null,
              logoUrl: comment.author?.logoUrl ?? null,
            }}
            size={depth > 0 ? 'xs' : 'sm'}
          />
        )}
        <View style={styles.commentBody}>
          {isTombstone ? (
            <NativeText variant="footnote" tone="secondary" italic>
              {comment.why || t('comments.deleted', 'Message supprimé')}
            </NativeText>
          ) : (
            <>
              <View style={styles.commentHeader}>
                <NativeUserHandle
                  user={{
                    id: comment.author?.id,
                    name: comment.author?.name,
                    username: comment.author?.username,
                    isCertified: comment.author?.isCertified,
                  }}
                  size="xs"
                  handle="inline"
                  timestamp={<NativeTimestamp timestamp={comment.createdAt} dot locale={locale} />}
                  fallbackName={authorName}
                  numberOfLines={1}
                  style={styles.commentHandle}
                />
                {isArticleAuthor ? (
                  <NativeBadge
                    label={t('comments.author_badge', 'Auteur')}
                    tone="brand"
                    size="sm"
                  />
                ) : null}
              </View>
              <Pressable
                onLongPress={() => {
                  playHaptic('Light');
                  void copyText(comment.content);
                  Toast.show(t('comments.copied', 'Commentaire copié.'), 'success');
                }}
              >
                <NativeText variant="body">{comment.content}</NativeText>
              </Pressable>
            </>
          )}

          {/* Actions fines sur 1 ligne (zéro grappe de gros boutons) */}
          <View style={styles.actionsRow}>
            {!isTombstone ? (
              <Pressable
                onPress={() => void toggleCommentLike()}
                hitSlop={10}
                disabled={liking}
                accessibilityRole="button"
                accessibilityLabel={
                  liked
                    ? t('comments.like_active_aria', 'Retirer votre j’aime ({count})', {
                        count: likeCount,
                      })
                    : t('comments.like_aria', 'Aimer ce commentaire ({count})', {
                        count: likeCount,
                      })
                }
                style={({ pressed }) => [styles.actionItem, pressed && styles.pressed]}
              >
                <Animated.View style={heartAnimatedStyle}>
                  <Heart
                    size={15}
                    color={likeColor}
                    fill={liked ? likeColor : 'transparent'}
                    strokeWidth={liked ? 2.2 : 1.85}
                  />
                </Animated.View>
                {likeCount > 0 ? (
                  <NativeText variant="counter" color={likeColor} tabularNums>
                    {likeCount}
                  </NativeText>
                ) : null}
              </Pressable>
            ) : null}

            {!isTombstone ? (
              <Pressable
                onPress={() => {
                  playHaptic('Light');
                  if (onReplyRequest) {
                    const label = comment.author?.username
                      ? `@${comment.author.username}`
                      : authorName;
                    onReplyRequest({ id: comment.id, authorLabel: label });
                  } else {
                    setReplying((value) => !value);
                    setReplyText('');
                  }
                }}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel={t('comments.reply', 'Répondre')}
                style={({ pressed }) => [styles.actionItem, pressed && styles.pressed]}
              >
                <MessageCircle size={15} color={palette.textSecondary} strokeWidth={1.85} />
                <NativeText variant="caption" tone="secondary">
                  {t('comments.reply', 'Répondre')}
                </NativeText>
              </Pressable>
            ) : null}

            {!isTombstone && canDelete ? (
              <Pressable
                onPress={confirmRemove}
                hitSlop={10}
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel={t('comments.delete', 'Supprimer')}
                style={({ pressed }) => [styles.actionItem, pressed && styles.pressed]}
              >
                <Trash2 size={14} color={palette.destructive} strokeWidth={1.85} />
              </Pressable>
            ) : null}

            {!isTombstone && !canDelete ? (
              <Pressable
                onPress={() => {
                  playHaptic('Light');
                  setReportOpen(true);
                }}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel={t('comments.report', 'Signaler')}
                style={({ pressed }) => [
                  styles.actionItem,
                  styles.actionTrailing,
                  pressed && styles.pressed,
                ]}
              >
                <Flag size={13.5} color={palette.textTertiary} strokeWidth={1.85} />
              </Pressable>
            ) : null}
          </View>

          {replyCount > 0 ? (
            <Pressable
              onPress={() => {
                playHaptic('Light');
                setOpen((value) => !value);
              }}
              hitSlop={8}
              accessibilityRole="button"
              style={({ pressed }) => [styles.repliesToggle, pressed && styles.pressed]}
            >
              {open ? (
                <ChevronUp size={14} color={palette.primary} strokeWidth={2} />
              ) : (
                <ChevronDown size={14} color={palette.primary} strokeWidth={2} />
              )}
              <NativeText variant="caption" tone="brand" tabularNums>
                {open
                  ? t('comments.hide_replies', 'Masquer les réponses')
                  : replyCount === 1
                    ? t('comments.one_reply', '1 réponse')
                    : t('comments.many_replies', '{count} réponses', { count: replyCount })}
              </NativeText>
            </Pressable>
          ) : null}

          <ReportSheet
            visible={reportOpen}
            targetId={comment.id}
            targetType="comment"
            onClose={() => setReportOpen(false)}
          />

          {error ? <NativeInlineMessage message={error} tone="danger" /> : null}

          {replying ? (
            <View style={styles.replyComposer}>
              <NativeTextField
                value={replyText}
                onChangeText={setReplyText}
                placeholder={t('comments.reply_placeholder', 'Écrire une réponse…')}
                accessibilityLabel={t('comments.reply_placeholder', 'Écrire une réponse…')}
                multiline
                maxLength={2000}
                editable={!busy}
              />
              <View style={styles.replyActions}>
                <NativeButton
                  label={t('common.cancel', 'Annuler')}
                  onPress={() => {
                    setReplying(false);
                    setReplyText('');
                  }}
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                />
                <NativeButton
                  label={t('comments.send', 'Envoyer')}
                  onPress={() => void submitReply()}
                  disabled={!replyText.trim()}
                  loading={busy}
                  variant="primary"
                  size="sm"
                />
              </View>
            </View>
          ) : null}

          {open ? (
            <View style={styles.repliesList}>
              {replies.isPending ? (
                <NativeText variant="footnote" tone="secondary">
                  {t('comments.loading_replies', 'Chargement des réponses…')}
                </NativeText>
              ) : replies.isError ? (
                <NativeInlineMessage
                  message={t('comments.replies_error', 'Impossible de charger les réponses.')}
                  tone="danger"
                />
              ) : (
                replyItems.map((reply) => (
                  <CommentNode
                    key={reply.id}
                    comment={reply}
                    articleId={articleId}
                    currentUserId={currentUserId}
                    articleAuthorId={articleAuthorId}
                    depth={Math.min(depth + 1, 3)}
                    onChanged={reloadAll}
                    onReplyRequest={onReplyRequest}
                  />
                ))
              )}
              {replies.hasNextPage ? (
                <Pressable
                  onPress={() => {
                    playHaptic('Light');
                    void replies.fetchNextPage();
                  }}
                  hitSlop={8}
                  style={({ pressed }) => [styles.loadMoreRow, pressed && styles.pressed]}
                >
                  <NativeText variant="caption" tone="brand">
                    {t('comments.load_more_replies', 'Afficher plus de réponses')}
                  </NativeText>
                </Pressable>
              ) : null}
            </View>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    gap: NATIVE_SPACING.sm,
  },
  rootStandalone: {
    marginTop: NATIVE_SPACING.lg,
  },
  headingRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: NATIVE_SPACING.xs,
  },
  emptyWrap: {
    paddingVertical: NATIVE_SPACING.md,
  },
  emptyStateCentered: {
    paddingVertical: 48,
    paddingHorizontal: NATIVE_SPACING.lg,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  emptyExcerptWrap: {
    paddingTop: NATIVE_SPACING.md,
    paddingBottom: NATIVE_SPACING.lg,
    gap: 12,
  },
  emptyExcerptBar: {
    borderLeftWidth: 2,
    paddingLeft: 14,
    gap: 6,
  },
  emptyExcerptText: {
    lineHeight: 22,
  },
  emptyExcerptButton: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: NATIVE_RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  emptyIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  list: {
    gap: NATIVE_SPACING.xs,
  },
  rowDivider: {
    marginVertical: NATIVE_SPACING.xs,
  },
  loadMoreRow: {
    paddingVertical: NATIVE_SPACING.sm,
    alignSelf: 'flex-start',
  },
  composerCard: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: NATIVE_SPACING.sm,
    borderRadius: NATIVE_RADII.lg,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    padding: NATIVE_SPACING.sm,
    marginTop: NATIVE_SPACING.xs,
  },
  composerField: {
    flex: 1,
  },
  stickyComposerInner: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: NATIVE_SPACING.sm,
    paddingTop: NATIVE_SPACING.sm,
    paddingHorizontal: NATIVE_SPACING.xs,
  },
  replyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: NATIVE_SPACING.sm,
    paddingHorizontal: NATIVE_SPACING.sm,
    paddingTop: NATIVE_SPACING.xs + 2,
  },
  replyBannerText: {
    flex: 1,
  },
  sortRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: NATIVE_SPACING.xs,
  },
  nestedReplyRow: {
    marginLeft: NATIVE_SPACING.sm + 2,
    paddingLeft: NATIVE_SPACING.sm + 2,
    borderLeftWidth: StyleSheet.hairlineWidth,
  },
  previewRoot: {
    marginTop: NATIVE_SPACING.xl,
    paddingTop: NATIVE_SPACING.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: NATIVE_SPACING.sm,
  },
  previewHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  previewList: {
    gap: NATIVE_SPACING.sm,
  },
  previewItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: NATIVE_SPACING.sm,
  },
  previewBody: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  previewEmpty: {
    paddingVertical: NATIVE_SPACING.xs,
  },
  engagementBar: {
    paddingBottom: NATIVE_SPACING.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  engagementBarInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: NATIVE_SPACING.xs,
  },
  engagementItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: NATIVE_RADII.pill,
  },
  quickReplyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: NATIVE_SPACING.sm,
    paddingHorizontal: NATIVE_SPACING.sm,
    paddingVertical: 8,
    borderRadius: NATIVE_RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  quickReplyPlaceholder: {
    flex: 1,
  },
  previewActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: NATIVE_SPACING.md,
    marginTop: 2,
  },
  previewActionMetric: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  seeAllFooter: {
    paddingTop: 2,
    alignSelf: 'flex-start',
  },
  retractedRoot: {
    position: 'relative',
    gap: 12,
    paddingBottom: NATIVE_SPACING.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  heroContainer: {
    width: '100%',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 16,
    gap: 10,
  },
  heroFallback: {
    width: '100%',
    paddingHorizontal: 20,
    paddingBottom: 8,
    gap: 10,
  },
  heroTopScrim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  heroCategoryPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: NATIVE_RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
    maxWidth: '48%',
  },
  heroGlassPill: {
    backgroundColor: 'rgba(16,16,20,0.52)',
    borderColor: 'rgba(255,255,255,0.18)',
  },
  heroResumePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: NATIVE_RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  heroResumeGlass: {
    backgroundColor: 'rgba(16,16,20,0.64)',
    borderColor: 'rgba(255,255,255,0.20)',
  },
  heroBottomBlock: {
    gap: 4,
  },
  heroTitle: {
    fontSize: 23,
    lineHeight: 28,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  hiddenCover: {
    opacity: 0,
  },
  retractedThreadWrap: {
    paddingHorizontal: 20,
  },
  passagesSection: {
    gap: 8,
    paddingTop: 2,
    paddingBottom: 6,
  },
  passagesLabel: {
    paddingHorizontal: 20,
  },
  passagesScroll: {
    paddingHorizontal: 20,
    gap: 10,
  },
  passageCard: {
    width: 240,
    flexDirection: 'row',
    borderRadius: 14,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  passageAccentBar: {
    width: 2.5,
  },
  passageCardBody: {
    flex: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 6,
    justifyContent: 'space-between',
  },
  passageText: {
    lineHeight: 19,
  },
  passageFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  passageAuthor: {
    flexShrink: 1,
  },
  retractedThreadRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 12,
  },
  retractedAvatarCol: {
    width: 40,
    alignItems: 'center',
  },
  retractedThreadLine: {
    width: 1.5,
    flex: 1,
    minHeight: 16,
    marginTop: 6,
    borderRadius: 1,
  },
  retractedMetaCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  retractedActions: {
    paddingTop: 6,
    marginLeft: -8,
  },
  discussionLoginBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: NATIVE_SPACING.sm,
    paddingHorizontal: NATIVE_SPACING.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  discussionChipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: NATIVE_SPACING.sm,
  },
  discussionChipText: {
    flex: 1,
  },
  stickyInputWrap: {
    flex: 1,
  },
  stickyLoginHint: {
    paddingVertical: NATIVE_SPACING.sm,
    paddingHorizontal: NATIVE_SPACING.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  sendButton: {
    width: 38,
    height: 38,
    borderRadius: NATIVE_RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
    flexShrink: 0,
  },
  commentRow: {
    paddingVertical: NATIVE_SPACING.xs,
  },
  commentMain: {
    flexDirection: 'row',
    gap: NATIVE_SPACING.gutter,
  },
  tombstoneAvatar: {
    width: 32,
    height: 32,
    borderRadius: 10,
    borderWidth: 1,
    borderStyle: 'dashed',
  },
  commentBody: {
    flex: 1,
    minWidth: 0,
    gap: 5,
  },
  commentHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  commentHandle: {
    flex: 1,
    minWidth: 0,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: NATIVE_SPACING.md,
    marginTop: 2,
    minHeight: 28,
  },
  actionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 4,
  },
  actionTrailing: {
    marginLeft: 'auto',
  },
  repliesToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    paddingVertical: 2,
  },
  replyComposer: {
    gap: NATIVE_SPACING.xs,
    marginTop: NATIVE_SPACING.xs,
  },
  replyActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: NATIVE_SPACING.xs,
  },
  repliesList: {
    marginTop: NATIVE_SPACING.xs,
    gap: NATIVE_SPACING.xs,
  },
  pressed: {
    opacity: 0.65,
  },
});

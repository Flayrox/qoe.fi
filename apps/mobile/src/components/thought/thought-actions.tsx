// =====================================================================
// ⚡ ThoughtActions — Barre d'engagement unifiée (NativeActionBar)
// =====================================================================
// - 100 % Lucide via `NativeActionBar` (tokens `engagementLike` vermillon,
//   `engagementRepost`, `engagementBookmark`, compteurs `tabular-nums`).
// - Ressort `SPRING_ELASTIC` sur Like (respecte `useReduceMotion()`).
// - Menu léger `NativeDropdownMenu` sur Repost (`Repartager` / `Citer`)
//   au lieu d'un `ActionSheet` plein écran.
// =====================================================================

import { formatCompactCount } from '@qoe/formatters';
import { getI18n } from '@qoe/i18n/core';
import { updatePostShadow, usePostShadow, type ApiResult, type PostShadow } from '@qoe/sdk/mobile';
import { router } from 'expo-router';
import { Bookmark, Heart, Quote, Repeat2 } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { ShareMenuButton } from '@/components/thought/share-menu';
import {
  NativeActionBar,
  NativeDropdownMenu,
  type NativeMenuAction,
  useNativeTheme,
} from '@/components/ui';
import { Toast } from '@/components/ui/toast';
import { useReduceMotion } from '@/hooks/use-user-settings';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';
import { SPRING_ELASTIC, TIMING_MICRO } from '@/lib/motion';

export interface ThoughtActionsPost {
  id: string;
  liked?: boolean;
  reposted?: boolean;
  bookmarked?: boolean;
  likeCount?: number;
  repostCount?: number;
  replyCount?: number;
  bookmarkCount?: number;
  author?: { id: string; username?: string | null; subdomain?: string | null } | null;
  content?: string;
}

export function ThoughtActions({
  post,
  size = 'md',
  onReply,
}: {
  post: ThoughtActionsPost;
  size?: 'sm' | 'md' | 'lg';
  onReply?: (postId: string) => void;
}) {
  const { palette } = useNativeTheme();
  const reduceMotion = useReduceMotion();
  const shadow = usePostShadow(post as ThoughtActionsPost & { id?: string });
  const [busy, setBusy] = useState<null | 'like' | 'repost' | 'bookmark'>(null);

  const likeBurstScale = useSharedValue(0);
  const likeBurstOpacity = useSharedValue(0);
  const repostBurstScale = useSharedValue(0);
  const repostBurstOpacity = useSharedValue(0);
  const bookmarkBurstScale = useSharedValue(0);
  const bookmarkBurstOpacity = useSharedValue(0);

  const liked = Boolean(shadow.liked);
  const reposted = Boolean(shadow.reposted);
  const bookmarked = Boolean((shadow as { bookmarked?: boolean }).bookmarked);

  const likeCount = shadow.likeCount ?? 0;
  const repostCount = shadow.repostCount ?? 0;
  const replyCount = shadow.replyCount ?? 0;
  const bookmarkCount = (shadow as { bookmarkCount?: number }).bookmarkCount ?? 0;

  const locale = getI18n().locale || 'fr';
  const iconSize = size === 'lg' ? 20 : size === 'sm' ? 17 : 18;

  const animateLikeBurst = () => {
    if (reduceMotion) return;
    likeBurstOpacity.value = 1;
    likeBurstScale.value = 0.6;
    likeBurstScale.value = withSequence(
      withSpring(1.38, SPRING_ELASTIC),
      withSpring(1.0, SPRING_ELASTIC)
    );
    likeBurstOpacity.value = withDelay(180, withTiming(0, TIMING_MICRO));
  };

  const animateRepostBurst = () => {
    if (reduceMotion) return;
    repostBurstOpacity.value = 1;
    repostBurstScale.value = 0.65;
    repostBurstScale.value = withSequence(
      withSpring(1.32, SPRING_ELASTIC),
      withSpring(1.0, SPRING_ELASTIC)
    );
    repostBurstOpacity.value = withDelay(180, withTiming(0, TIMING_MICRO));
  };

  const animateBookmarkBurst = () => {
    if (reduceMotion) return;
    bookmarkBurstOpacity.value = 1;
    bookmarkBurstScale.value = 0.65;
    bookmarkBurstScale.value = withSequence(
      withSpring(1.32, SPRING_ELASTIC),
      withSpring(1.0, SPRING_ELASTIC)
    );
    bookmarkBurstOpacity.value = withDelay(180, withTiming(0, TIMING_MICRO));
  };

  const likeBurstStyle = useAnimatedStyle(() => ({
    opacity: likeBurstOpacity.value,
    transform: [{ scale: likeBurstScale.value }],
  }));

  const repostBurstStyle = useAnimatedStyle(() => ({
    opacity: repostBurstOpacity.value,
    transform: [{ scale: repostBurstScale.value }],
  }));

  const bookmarkBurstStyle = useAnimatedStyle(() => ({
    opacity: bookmarkBurstOpacity.value,
    transform: [{ scale: bookmarkBurstScale.value }],
  }));

  async function runToggle(
    kind: 'like' | 'repost' | 'bookmark',
    next: boolean,
    api: () => Promise<ApiResult<{ liked?: boolean; reposted?: boolean; bookmarked?: boolean }>>
  ) {
    const patch: PostShadow =
      kind === 'like'
        ? { liked: next }
        : kind === 'repost'
          ? { reposted: next }
          : { bookmarked: next };

    updatePostShadow(post.id, patch);
    setBusy(kind);
    playHaptic(next ? 'ToggleOn' : 'ToggleOff');

    try {
      const res = await api();
      if (res.ok) {
        const confirmed: PostShadow =
          kind === 'like'
            ? { liked: Boolean(res.data?.liked) }
            : kind === 'repost'
              ? { reposted: Boolean(res.data?.reposted) }
              : { bookmarked: Boolean(res.data?.bookmarked) };
        updatePostShadow(post.id, confirmed);
      } else {
        updatePostShadow(
          post.id,
          kind === 'like' ? { liked } : kind === 'repost' ? { reposted } : { bookmarked }
        );
      }
    } catch {
      updatePostShadow(
        post.id,
        kind === 'like' ? { liked } : kind === 'repost' ? { reposted } : { bookmarked }
      );
    } finally {
      setBusy(null);
    }
  }

  const handleLike = () => {
    if (busy) return;
    const next = !liked;
    if (next) animateLikeBurst();
    void runToggle('like', next, () => apiClient.toggleLike(post.id));
  };

  const runRepost = () => {
    if (busy) return;
    const next = !reposted;
    if (next) animateRepostBurst();
    void runToggle('repost', next, () => apiClient.toggleRepost(post.id));
  };

  const handleBookmark = () => {
    if (busy) return;
    const next = !bookmarked;
    if (next) animateBookmarkBurst();
    void runToggle('bookmark', next, async () => {
      const res = await apiClient.toggleBookmark(post.id, 'thought');
      if (res.ok) {
        Toast.show(
          !bookmarked
            ? t('post.bookmarked', 'Ajouté à vos signets')
            : t('post.unbookmarked', 'Retiré de vos signets'),
          'success'
        );
      }
      return res;
    });
  };

  const handleReply = () => {
    playHaptic('Light');
    if (onReply) {
      onReply(post.id);
      return;
    }
    const handle = post.author?.username || post.author?.subdomain || undefined;
    router.push({
      pathname: '/compose',
      params: {
        parentId: post.id,
        replyingTo: handle ?? '',
        parentContent: (post.content ?? '').slice(0, 280),
      },
    });
  };

  const handleQuote = () => {
    playHaptic('Light');
    const handle = post.author?.username || post.author?.subdomain || undefined;
    router.push({
      pathname: '/compose',
      params: {
        repostId: post.id,
        quotedAuthor: handle ?? '',
        quotedText: (post.content ?? '').slice(0, 140),
      },
    });
  };

  const repostActions: NativeMenuAction[] = [
    {
      id: 'repost',
      title: reposted
        ? t('feed.remove_repost', 'Retirer le repartage')
        : t('feed.repost', 'Repartager'),
      icon: Repeat2,
      sfSymbol: 'arrow.2.squarepath',
      selected: reposted,
      disabled: busy !== null,
    },
    {
      id: 'quote',
      title: t('feed.quote_post', 'Citer la pensée'),
      icon: Quote,
      sfSymbol: 'text.quote',
    },
  ];

  const handleRepostAction = (actionId: string) => {
    if (actionId === 'repost') {
      runRepost();
      return;
    }
    if (actionId === 'quote') {
      handleQuote();
    }
  };

  const authorHandle = (
    post.author?.username ||
    post.author?.subdomain ||
    post.author?.id ||
    'author'
  ).replace(/^@/, '');
  const shareUrl = `https://qoe.fi/${authorHandle}/thought/${post.id}`;

  return (
    <View style={styles.wrap}>
      <NativeActionBar
        replyCount={replyCount}
        repostCount={repostCount}
        likeCount={likeCount}
        bookmarkCount={bookmarkCount}
        liked={liked}
        reposted={reposted}
        bookmarked={bookmarked}
        onReply={handleReply}
        onLike={handleLike}
        onBookmark={handleBookmark}
        shareSlot={<ShareMenuButton url={shareUrl} size={iconSize} />}
        showBookmark
        showShare
        size={size}
        locale={locale}
        formatCount={(count) => formatCompactCount(count, { locale })}
        labels={{
          reply: t('feed.reply', 'Répondre'),
          repost: t('feed.repost', 'Repartager'),
          like: t('feed.like', 'J’aime'),
          bookmark: t('post.bookmark', 'Enregistrer'),
          share: t('share.share', 'Partager'),
        }}
      />

      {/* Superposition transparente alignée sur `space-between` :
          slot 2 → menu natif léger Repartager / Citer (zéro ActionSheet),
          slot 3 → impulsion SPRING_ELASTIC du cœur Like. */}
      <View style={styles.overlayRow} pointerEvents="box-none">
        <View style={styles.overlaySpacer} pointerEvents="none" />

        <View style={styles.overlaySlot} pointerEvents="box-none">
          <Animated.View style={[styles.burstOverlay, repostBurstStyle]} pointerEvents="none">
            <Repeat2 size={iconSize + 2} color={palette.engagementRepost} strokeWidth={2.2} />
          </Animated.View>
          <NativeDropdownMenu
            actions={repostActions}
            onSelect={handleRepostAction}
            disabled={busy !== null}
          >
            <View
              style={styles.repostHitBox}
              accessibilityRole="button"
              accessibilityLabel={t('feed.repost', 'Repartager')}
              accessibilityState={{ selected: reposted }}
            />
          </NativeDropdownMenu>
        </View>

        <View style={styles.overlaySlot} pointerEvents="none">
          <Animated.View style={[styles.likeBurst, likeBurstStyle]}>
            <Heart
              size={iconSize + 2}
              color={palette.engagementLike}
              fill={palette.engagementLike}
              strokeWidth={2.2}
            />
          </Animated.View>
        </View>

        <View style={styles.overlaySlot} pointerEvents="none">
          <Animated.View style={[styles.likeBurst, bookmarkBurstStyle]}>
            <Bookmark
              size={iconSize + 2}
              color={palette.engagementBookmark}
              fill={palette.engagementBookmark}
              strokeWidth={2.2}
            />
          </Animated.View>
        </View>
        <View style={styles.overlaySpacer} pointerEvents="none" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'relative',
    width: '100%',
  },
  overlayRow: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  overlaySpacer: {
    width: 32,
    height: 36,
  },
  overlaySlot: {
    width: 48,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  repostHitBox: {
    width: 48,
    height: 36,
  },
  likeBurst: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  burstOverlay: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
});

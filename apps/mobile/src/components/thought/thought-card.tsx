// =====================================================================
// 🃏 ThoughtCard — Rangée pensée bord-à-bord (NativeFeedRow)
// =====================================================================
// - Colonne avatar `40px` (`size="feed"`) + `12px` gouttière + hairline.
// - Identité 1 ligne (`Nom ✓ @handle · 2h`), 0 double badge certifié.
// - Double-tap sur image → Like optimiste via `updatePostShadow`.
// =====================================================================

import { getPostShadow, updatePostShadow } from '@qoe/sdk/mobile';
import { router } from 'expo-router';
import { Pin } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';

import { normalizeThought, resolveDisplay, type AnyThought } from '@/components/thought/normalize';
import { PostContent } from '@/components/thought/post-content';
import { PostMenuButton } from '@/components/thought/post-menu';
import { RepliedTo } from '@/components/thought/replied-to';
import { RepostBanner } from '@/components/thought/repost-banner';
import { ThoughtActions } from '@/components/thought/thought-actions';
import { ThoughtHeader } from '@/components/thought/thought-header';
import {
  NATIVE_AVATAR_SIZES,
  NativeAvatar,
  NativeFeedRow,
  NativeText,
  useNativeTheme,
} from '@/components/ui';
import { apiClient } from '@/lib/api';
import { t } from '@/lib/i18n';

export const LINEAR_AVI_WIDTH = NATIVE_AVATAR_SIZES.feed;

export function ThoughtCard({
  thought,
  showThreadConnectorTop = false,
  showThreadConnectorBottom = false,
  hideBottomBorder = false,
  onPressProfile,
  onReply,
  disableNavigation = false,
}: {
  thought: AnyThought;
  showThreadConnectorTop?: boolean;
  showThreadConnectorBottom?: boolean;
  hideBottomBorder?: boolean;
  onPressProfile?: (username: string) => void;
  onReply?: (postId: string) => void;
  disableNavigation?: boolean;
}) {
  const { palette } = useNativeTheme();
  const post = normalizeThought(thought);
  const { display, quoted, isPureRepost } = resolveDisplay(post);

  const openThread = () => {
    if (disableNavigation) return;
    router.push({ pathname: '/thought/[id]', params: { id: post.id } });
  };

  const openProfile = (username?: string | null) => {
    if (!username) return;
    if (onPressProfile) {
      onPressProfile(username);
      return;
    }
    router.push({ pathname: '/user/[username]', params: { username } });
  };

  const handleDoubleTapLike = () => {
    const current = getPostShadow(display.id);
    if (current?.liked ?? display.liked) return;
    updatePostShadow(display.id, { liked: true });
    void apiClient.toggleLike(display.id).then((res) => {
      if (res.ok) {
        updatePostShadow(display.id, { liked: Boolean(res.data?.liked) });
      } else {
        updatePostShadow(display.id, { liked: false });
      }
    });
  };

  const hasBanner = Boolean(
    isPureRepost || post.isPinned || (post.parent && !isPureRepost && post.parent.author)
  );

  const bannerNode = hasBanner ? (
    <View style={styles.bannerStack}>
      {isPureRepost ? (
        <RepostBanner
          username={display.author.username}
          name={display.author.name}
          onPress={() => openProfile(display.author.username || display.author.id)}
        />
      ) : null}
      {post.isPinned ? (
        <View style={styles.pinRow}>
          <Pin size={12.5} color={palette.primary} strokeWidth={2} />
          <NativeText variant="caption" tone="brand">
            {t('feed.pinned', 'Épinglé')}
          </NativeText>
        </View>
      ) : null}
      {post.parent && !isPureRepost && post.parent.author ? (
        <RepliedTo
          handle={post.parent.author.username || post.parent.author.name}
          userId={post.parent.author.id}
        />
      ) : null}
    </View>
  ) : undefined;

  return (
    <NativeFeedRow
      banner={bannerNode}
      connectorTop={showThreadConnectorTop && !hasBanner}
      connectorBottom={showThreadConnectorBottom}
      hideDivider={hideBottomBorder}
      avatar={
        <Pressable
          onPress={() => openProfile(display.author.username || display.author.id)}
          hitSlop={4}
          accessibilityRole="button"
        >
          <NativeAvatar
            user={display.author}
            size="feed"
            recyclingKey={display.author.logoUrl ?? display.author.id}
          />
        </Pressable>
      }
      header={
        <View style={styles.headerRow}>
          <View style={styles.headerMeta}>
            <ThoughtHeader
              author={display.author}
              createdAt={display.createdAt}
              size="sm"
              showAvatar={false}
              onPressProfile={onPressProfile}
            />
          </View>
          <PostMenuButton post={display} />
        </View>
      }
      footer={<ThoughtActions post={display} size="sm" onReply={onReply} />}
    >
      <PostContent
        post={display}
        quoted={quoted}
        onPress={openThread}
        onDoubleTapLike={handleDoubleTapLike}
      />
    </NativeFeedRow>
  );
}

const styles = StyleSheet.create({
  bannerStack: {
    gap: 2,
  },
  pinRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minWidth: 0,
  },
  headerMeta: {
    flex: 1,
    minWidth: 0,
  },
});

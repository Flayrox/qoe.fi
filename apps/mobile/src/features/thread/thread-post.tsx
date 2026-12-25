// =====================================================================
// 🧵 ThreadPost — Un post parent/réponse dans un fil (NativeFeedRow)
// =====================================================================

import { niceDate, timeAgoCompact } from '@qoe/formatters';
import { getI18n } from '@qoe/i18n/core';
import { getPostShadow, updatePostShadow } from '@qoe/sdk/mobile';
import { router } from 'expo-router';
import { Pressable } from 'react-native';

import { resolveDisplay, type NormalizedThought } from '@/components/thought/normalize';
import { PostContent } from '@/components/thought/post-content';
import { ThoughtActions } from '@/components/thought/thought-actions';
import {
  NATIVE_AVATAR_SIZES,
  NativeAvatar,
  NativeFeedRow,
  NativeTimestamp,
  NativeUserHandle,
} from '@/components/ui';
import { apiClient } from '@/lib/api';

export const LINEAR_AVI_WIDTH = NATIVE_AVATAR_SIZES.feed;
export const REPLY_LINE_WIDTH = 2;
export const OUTER_SPACE = 12;

export function ThreadPost({
  post,
  showParentLine = false,
  showChildLine = false,
  indent = 0,
  onReply,
}: {
  post: NormalizedThought;
  showParentLine?: boolean;
  showChildLine?: boolean;
  indent?: number;
  onReply?: (postId: string) => void;
}) {
  const { display, quoted } = resolveDisplay(post);
  const locale = getI18n().locale || 'fr';

  const openProfile = () => {
    const username = display.author.username || display.author.id;
    router.push({ pathname: '/user/[username]', params: { username } });
  };

  const openThread = () => {
    router.push({ pathname: '/thought/[id]', params: { id: post.id } });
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

  const extraIndent = indent > 0 ? Math.min(indent, 3) * 28 : 0;

  return (
    <NativeFeedRow
      connectorTop={showParentLine}
      connectorBottom={showChildLine}
      hideDivider={showChildLine}
      style={extraIndent > 0 ? { paddingLeft: OUTER_SPACE + extraIndent } : undefined}
      avatar={
        <Pressable onPress={openProfile} hitSlop={4} accessibilityRole="button">
          <NativeAvatar
            user={display.author}
            size="feed"
            recyclingKey={display.author.logoUrl ?? display.author.id}
          />
        </Pressable>
      }
      header={
        <NativeUserHandle
          user={display.author}
          size="feed"
          handle="inline"
          numberOfLines={1}
          onPress={openProfile}
          timestamp={
            <NativeTimestamp
              timestamp={display.createdAt}
              dot
              locale={locale}
              formatRelative={(value, now, loc) => timeAgoCompact(value, { locale: loc, now })}
              formatAbsolute={(value) => niceDate(value)}
            />
          }
        />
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

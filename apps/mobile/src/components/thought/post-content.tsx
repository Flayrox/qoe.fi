// =====================================================================
// 📝 PostContent — Corps unifié d'une pensée (feed, fil, post focus)
// =====================================================================

import { feedKeys } from '@qoe/sdk/mobile';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ContentHider } from '@/components/thought/content-hider';
import { ExternalEmbedFromText } from '@/components/thought/external-embed';
import { PostMedia, type PostMediaItem } from '@/components/thought/post-media';
import { QuotedArticleCard } from '@/components/thought/quoted-article-card';
import { QuotedThoughtCard } from '@/components/thought/quoted-thought-card';
import { RichText } from '@/components/thought/rich-text';
import { ShowMoreTextButton } from '@/components/thought/show-more-text-button';
import { WhoCanReplyBadge } from '@/components/thought/who-can-reply';
import { NATIVE_RADII, NativeText, useNativeTheme } from '@/components/ui';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';
import type { NormalizedThought } from './normalize';

const MAX_POST_LINES = 25;

function countLines(text: string | undefined | null): number {
  if (!text) return 0;
  return text.split('\n').length;
}

function PollDisplay({
  thoughtId,
  poll,
}: {
  thoughtId: string;
  poll: NonNullable<NormalizedThought['poll']>;
}) {
  const { palette } = useNativeTheme();
  const queryClient = useQueryClient();
  const [localVote, setLocalVote] = useState<string | null | undefined>(undefined);
  const userVotedOptionId = localVote !== undefined ? localVote : poll.userVotedOptionId;
  const total = poll.totalVotes;

  const vote = useMutation({
    mutationFn: async ({ optionId, unvote }: { optionId: string; unvote?: boolean }) => {
      if (unvote) {
        const res = await apiClient.unvotePoll(thoughtId);
        if (!res.ok) throw new Error(res.error);
        return res.data;
      }
      const res = await apiClient.votePoll(thoughtId, optionId);
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
    onMutate: ({ optionId, unvote }) => {
      playHaptic('Selection');
      setLocalVote(unvote ? null : optionId);
    },
    onError: () => {
      playHaptic('Error');
      setLocalVote(undefined);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: feedKeys.all });
    },
  });

  return (
    <View style={styles.poll}>
      {poll.options.map((opt) => {
        const isMine = userVotedOptionId === opt.id;
        const pct = total > 0 ? Math.round((opt.voteCount / total) * 100) : 0;
        return (
          <Pressable
            key={opt.id}
            onPress={() => {
              if (poll.isExpired || vote.isPending) return;
              if (isMine) vote.mutate({ optionId: opt.id, unvote: true });
              else vote.mutate({ optionId: opt.id });
            }}
            disabled={poll.isExpired || vote.isPending}
            accessibilityRole="button"
            accessibilityState={{ selected: isMine, disabled: poll.isExpired }}
            style={({ pressed }) => [
              styles.pollOption,
              {
                borderColor: isMine ? palette.primary : palette.border,
                backgroundColor: palette.surfaceElevated,
              },
              pressed ? styles.pressed : null,
            ]}
          >
            <View
              style={[
                styles.pollBar,
                {
                  width: `${pct}%`,
                  backgroundColor: isMine ? palette.primarySoft : palette.surfaceSelected,
                },
              ]}
            />
            <View style={styles.pollOptionRow}>
              <View style={styles.pollOptionLabel}>
                {isMine ? <Check size={14} color={palette.primary} strokeWidth={2.4} /> : null}
                <NativeText variant="footnote" numberOfLines={1} style={styles.pollOptionText}>
                  {opt.text}
                </NativeText>
              </View>
              <NativeText variant="caption" tone="secondary" tabularNums>
                {pct}%
              </NativeText>
            </View>
          </Pressable>
        );
      })}
      <NativeText variant="caption" tone="secondary" tabularNums>
        {poll.isExpired
          ? t('poll.ended', 'Sondage terminé')
          : `${total} ${total <= 1 ? t('poll.vote', 'vote') : t('poll.votes', 'votes')}`}
      </NativeText>
    </View>
  );
}

export function PostContent({
  post,
  quoted,
  big = false,
  truncate = true,
  onPress,
  onDoubleTapLike,
}: {
  post: NormalizedThought;
  quoted?: NormalizedThought | null;
  big?: boolean;
  truncate?: boolean;
  onPress?: () => void;
  /** Double-tap sur un média → liker sans dé-liker. */
  onDoubleTapLike?: () => void;
}) {
  const [limitLines, setLimitLines] = useState(
    () => truncate && countLines(post.content) >= MAX_POST_LINES
  );

  const showMore = truncate && countLines(post.content) >= MAX_POST_LINES;
  const bodyStyle = big ? styles.bodyBig : styles.body;

  const mediaItems = useMemo<PostMediaItem[]>(() => {
    const items: PostMediaItem[] = [];
    if (post.imageUrl) {
      items.push({ id: `${post.id}-cover`, url: post.imageUrl });
    }
    if (post.attachments && post.attachments.length > 0) {
      for (const att of post.attachments) {
        if (att.url && att.url !== post.imageUrl) {
          items.push({ id: att.id || att.url, url: att.url });
        }
      }
    }
    return items;
  }, [post.attachments, post.id, post.imageUrl]);

  return (
    <View>
      <ContentHider hidden={Boolean(post.isHiddenByAuthor)}>
        {post.content ? (
          <View>
            <Pressable onPress={onPress} disabled={!onPress}>
              <RichText
                value={post.content}
                style={bodyStyle}
                authorHandle={post.author.username}
                numberOfLines={truncate && limitLines ? MAX_POST_LINES : undefined}
              />
            </Pressable>
            {showMore ? (
              <ShowMoreTextButton expanded={!limitLines} onPress={() => setLimitLines((v) => !v)} />
            ) : null}
          </View>
        ) : null}
      </ContentHider>

      {mediaItems.length > 0 ? (
        <PostMedia
          items={mediaItems}
          recyclingKey={post.id}
          onDoubleTapLike={onDoubleTapLike}
        />
      ) : (
        <ExternalEmbedFromText text={post.content} />
      )}

      {post.poll ? <PollDisplay thoughtId={post.id} poll={post.poll} /> : null}

      {post.quotedArticle ? <QuotedArticleCard article={post.quotedArticle} /> : null}

      {quoted ? <QuotedThoughtCard post={quoted} /> : null}

      <WhoCanReplyBadge restriction={post.replyRestriction} />
    </View>
  );
}

const styles = StyleSheet.create({
  body: {
    fontSize: 15,
    lineHeight: 21,
  },
  bodyBig: {
    fontSize: 17,
    lineHeight: 25,
  },
  poll: {
    marginTop: 8,
    gap: 6,
  },
  pollOption: {
    borderRadius: NATIVE_RADII.sm,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 9,
    paddingHorizontal: 11,
    overflow: 'hidden',
    position: 'relative',
  },
  pollBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    bottom: 0,
  },
  pollOptionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  pollOptionLabel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
    minWidth: 0,
  },
  pollOptionText: {
    flexShrink: 1,
  },
  pressed: {
    opacity: 0.72,
  },
});

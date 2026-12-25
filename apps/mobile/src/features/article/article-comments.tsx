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

import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import {
  ChevronDown,
  ChevronUp,
  Flag,
  Heart,
  MessageCircle,
  Send,
  Trash2,
} from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import {
  NATIVE_RADII,
  NATIVE_SPACING,
  NativeAvatar,
  NativeButton,
  NativeDivider,
  NativeInlineMessage,
  NativeLoadingState,
  NativeSpinner,
  NativeText,
  NativeTextField,
  NativeTimestamp,
  NativeUserHandle,
  ReportSheet,
  Toast,
  useNativeTheme,
} from '@/components/ui';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';
import { getI18n } from '@qoe/i18n/core';
import type { ArticleCommentItem } from '@qoe/sdk/mobile';

export function ArticleComments({
  articleId,
  currentUserId,
  embeddedInSheet = false,
  showComposer = true,
}: {
  articleId: string;
  currentUserId: string | null;
  embeddedInSheet?: boolean;
  showComposer?: boolean;
}) {
  const queryClient = useQueryClient();
  const { palette } = useNativeTheme();
  const [content, setContent] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  const items = query.data?.pages.flatMap((page) => page.items ?? []) ?? [];
  const total = query.data?.pages[0]?.totalCount ?? items.length;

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

      {query.isPending ? (
        <NativeLoadingState label={t('comments.loading', 'Chargement des commentaires…')} />
      ) : query.isError ? (
        <NativeInlineMessage
          message={t('comments.load_error', 'Impossible de charger les commentaires.')}
          tone="danger"
        />
      ) : items.length === 0 ? (
        <View style={styles.emptyWrap}>
          <NativeText variant="footnote" tone="secondary">
            {t('comments.empty', 'Aucun commentaire pour l’instant. Ouvrez la discussion.')}
          </NativeText>
        </View>
      ) : (
        <View style={styles.list}>
          {items.map((comment, index) => (
            <View key={comment.id}>
              {index > 0 ? <NativeDivider style={styles.rowDivider} /> : null}
              <CommentNode
                comment={comment}
                articleId={articleId}
                currentUserId={currentUserId}
                depth={0}
                onChanged={refresh}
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

/** Barre de saisie collante dédiée au `NativeKeyboardStickyView` dans la sheet. */
export function ArticleCommentComposer({
  articleId,
  currentUserId,
  onSubmitted,
}: {
  articleId: string;
  currentUserId: string | null;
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
      const res = await apiClient.postArticleComment(articleId, text, null);
      if (!res.ok) {
        Toast.show(res.error || t('comments.post_error', 'Publication impossible.'), 'error');
        playHaptic('Error');
        return;
      }
      setContent('');
      playHaptic('Success');
      void queryClient.invalidateQueries({ queryKey: ['article-comments', articleId] });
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
      style={[
        styles.stickyComposer,
        { backgroundColor: palette.card, borderTopColor: palette.border },
      ]}
    >
      <View style={styles.stickyInputWrap}>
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
  );
}

function CommentNode({
  comment,
  articleId,
  currentUserId,
  depth,
  onChanged,
}: {
  comment: ArticleCommentItem;
  articleId: string;
  currentUserId: string | null;
  depth: number;
  onChanged: () => void;
}) {
  const queryClient = useQueryClient();
  const { palette } = useNativeTheme();
  const locale = getI18n().locale || 'fr';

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
      reloadAll();
    } catch {
      setLiked(!nextLiked);
      setLikeCount(comment.likeCount ?? 0);
      setError(t('comments.like_error', 'Action impossible.'));
    } finally {
      setLiking(false);
    }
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
    <View style={[styles.commentRow, depth > 0 && { marginLeft: NATIVE_SPACING.md }]}>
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
              </View>
              <NativeText variant="body">{comment.content}</NativeText>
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
                <Heart
                  size={15}
                  color={likeColor}
                  fill={liked ? likeColor : 'transparent'}
                  strokeWidth={liked ? 2.2 : 1.85}
                />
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
                  setReplying((value) => !value);
                  setReplyText('');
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
                onPress={() => void remove()}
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
                    depth={Math.min(depth + 1, 3)}
                    onChanged={reloadAll}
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
  stickyComposer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: NATIVE_SPACING.sm,
    paddingTop: NATIVE_SPACING.sm,
    paddingHorizontal: NATIVE_SPACING.xs,
    borderTopWidth: StyleSheet.hairlineWidth,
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

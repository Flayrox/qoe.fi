// =====================================================================
// 💬 ArticleComments — discussion d'un article (mobile)
// =====================================================================
// Parité web : commentaires de niveau 1 paginés par curseur, réponses
// chargées à l'ouverture, réponse inline, suppression (tombstone), envoi
// réservé aux comptes connectés. Composé uniquement de `@qoe/ui/native`.
// =====================================================================

import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Heart } from 'lucide-react-native';

import {
  Avatar,
  NativeUserHandle,
  NativeButton,
  NativeCard,
  NativeDivider,
  NativeInlineMessage,
  NativeLoadingState,
  NativeText,
  NativeTextField,
  ReportSheet,
  Toast,
  useNativeTheme,
  NATIVE_SPACING,
} from '@/components/ui';
import { apiClient } from '@/lib/api';
import { t } from '@/lib/i18n';
import { formatDate } from '@qoe/formatters';
import type { ArticleCommentItem } from '@qoe/sdk/mobile';

function formatCommentDate(value: string): string {
  try {
    return formatDate(value, { day: 'numeric', month: 'short' }, 'fr-FR');
  } catch {
    return '';
  }
}

export function ArticleComments({
  articleId,
  currentUserId,
}: {
  articleId: string;
  currentUserId: string | null;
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
    setSending(true);
    setError(null);
    try {
      const res = await apiClient.postArticleComment(articleId, text, null);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setContent('');
      refresh();
    } catch {
      setError(t('comments.post_error', 'Publication impossible.'));
    } finally {
      setSending(false);
    }
  };

  return (
    <View style={{ gap: NATIVE_SPACING.sm, marginTop: NATIVE_SPACING.lg }}>
      <NativeDivider />
      <NativeText variant="subheading">
        {t('comments.title', 'Discussion')}
        {total > 0 ? ` (${total})` : ''}
      </NativeText>

      {query.isPending ? (
        <NativeLoadingState label={t('comments.loading', 'Chargement des commentaires…')} />
      ) : query.isError ? (
        <NativeInlineMessage
          message={t('comments.load_error', 'Impossible de charger les commentaires.')}
          tone="danger"
        />
      ) : items.length === 0 ? (
        <NativeText variant="footnote" tone="secondary">
          {t('comments.empty', 'Aucun commentaire pour l’instant. Ouvrez la discussion.')}
        </NativeText>
      ) : (
        <View>
          {items.map((comment) => (
            <CommentNode
              key={comment.id}
              comment={comment}
              articleId={articleId}
              currentUserId={currentUserId}
              depth={0}
              onChanged={refresh}
            />
          ))}
          {query.hasNextPage ? (
            <NativeButton
              label={t('comments.load_more', 'Afficher plus de commentaires')}
              onPress={() => void query.fetchNextPage()}
              loading={query.isFetchingNextPage}
              variant="outline"
              size="sm"
              style={{ marginTop: NATIVE_SPACING.sm, alignSelf: 'flex-start' }}
            />
          ) : null}
        </View>
      )}

      {error ? <NativeInlineMessage message={error} tone="danger" /> : null}

      {currentUserId ? (
        <NativeCard variant="filled" padding="md" style={{ gap: NATIVE_SPACING.sm }}>
          <NativeTextField
            value={content}
            onChangeText={setContent}
            placeholder={t('comments.placeholder', 'Ajouter un commentaire…')}
            accessibilityLabel={t('comments.placeholder', 'Ajouter un commentaire…')}
            multiline
            maxLength={2000}
            editable={!sending}
          />
          <NativeButton
            label={t('comments.send', 'Envoyer')}
            onPress={() => void submitRoot()}
            disabled={!content.trim()}
            loading={sending}
            variant="primary"
            size="sm"
            style={{ alignSelf: 'flex-end' }}
          />
        </NativeCard>
      ) : (
        <NativeText variant="footnote" tone="secondary" style={{ color: palette.textSecondary }}>
          {t('comments.login_required', 'Connectez-vous pour participer à la discussion.')}
        </NativeText>
      )}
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
  const [open, setOpen] = useState(false);
  const [replying, setReplying] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  // ⚠️ Le serveur renvoie `likeCount` mais pas d'état `liked` pour un
  // commentaire : on garde donc un état optimiste local, et on recharge le
  // fil après le toggle pour lire le compteur autoritaire.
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
    setBusy(true);
    setError(null);
    try {
      const res = await apiClient.postArticleComment(articleId, text, comment.id);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setReplyText('');
      setReplying(false);
      setOpen(true);
      reloadAll();
    } catch {
      setError(t('comments.reply_error', 'Réponse impossible.'));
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

  return (
    <View style={{ marginLeft: depth > 0 ? NATIVE_SPACING.md : 0, marginTop: NATIVE_SPACING.sm }}>
      <View style={{ flexDirection: 'row', gap: NATIVE_SPACING.sm }}>
        {isTombstone ? (
          <View
            style={{
              width: 28,
              height: 28,
              borderRadius: 14,
              borderWidth: 1,
              borderStyle: 'dashed',
              borderColor: 'transparent',
            }}
          />
        ) : (
          <Avatar
            user={{
              name: comment.author?.name ?? null,
              username: comment.author?.username ?? null,
              logoUrl: comment.author?.logoUrl ?? null,
            }}
            size="sm"
            showCertified={comment.author?.isCertified}
          />
        )}
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          {isTombstone ? (
            <NativeText variant="footnote" tone="secondary" italic>
              {comment.why || t('comments.deleted', 'Message supprimé')}
            </NativeText>
          ) : (
            <>
              <View
                style={{ flexDirection: 'row', alignItems: 'baseline', gap: NATIVE_SPACING.xs }}
              >
                <NativeUserHandle
                  user={{
                    name: comment.author?.name,
                    username: comment.author?.username,
                    isCertified: comment.author?.isCertified,
                  }}
                  size="xs"
                  handle="inline"
                  fallbackName={authorName}
                  numberOfLines={1}
                  style={{ flexShrink: 1 }}
                />
                <NativeText variant="caption" tone="secondary">
                  {formatCommentDate(comment.createdAt)}
                </NativeText>
              </View>
              <NativeText variant="body">{comment.content}</NativeText>
            </>
          )}

          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: NATIVE_SPACING.xs,
              marginTop: 2,
            }}
          >
            {replyCount > 0 ? (
              <NativeButton
                label={
                  open
                    ? t('comments.hide_replies', 'Masquer les réponses')
                    : replyCount === 1
                      ? t('comments.one_reply', '1 réponse')
                      : t('comments.many_replies', `${replyCount} réponses`)
                }
                onPress={() => setOpen((value) => !value)}
                variant="ghost"
                size="sm"
              />
            ) : null}
            {!isTombstone ? (
              <NativeButton
                label={likeCount > 0 ? `${likeCount}` : t('comments.like', 'J’aime')}
                onPress={() => void toggleCommentLike()}
                variant={liked ? 'primary' : 'ghost'}
                size="sm"
                loading={liking}
                accessibilityLabel={
                  liked
                    ? t('comments.like_active_aria', 'Retirer votre j’aime ({count})', {
                        count: likeCount,
                      })
                    : t('comments.like_aria', 'Aimer ce commentaire ({count})', {
                        count: likeCount,
                      })
                }
                icon={
                  <Heart
                    size={14}
                    color={liked ? palette.onPrimary : palette.primary}
                    fill={liked ? palette.onPrimary : 'transparent'}
                  />
                }
              />
            ) : null}
            {!isTombstone ? (
              <NativeButton
                label={t('comments.reply', 'Répondre')}
                onPress={() => {
                  setReplying((value) => !value);
                  setReplyText('');
                }}
                variant="ghost"
                size="sm"
              />
            ) : null}
            {!isTombstone && canDelete ? (
              <NativeButton
                label={t('comments.delete', 'Supprimer')}
                onPress={() => void remove()}
                disabled={busy}
                variant="ghost"
                size="sm"
              />
            ) : null}
            {!isTombstone ? (
              <NativeButton
                label={t('comments.report', 'Signaler')}
                onPress={() => setReportOpen(true)}
                variant="ghost"
                size="sm"
              />
            ) : null}
          </View>
          <ReportSheet
            visible={reportOpen}
            targetId={comment.id}
            targetType="comment"
            onClose={() => setReportOpen(false)}
          />

          {error ? <NativeInlineMessage message={error} tone="danger" /> : null}

          {replying ? (
            <View style={{ gap: NATIVE_SPACING.xs, marginTop: NATIVE_SPACING.xs }}>
              <NativeTextField
                value={replyText}
                onChangeText={setReplyText}
                placeholder={t('comments.reply_placeholder', 'Écrire une réponse…')}
                accessibilityLabel={t('comments.reply_placeholder', 'Écrire une réponse…')}
                multiline
                maxLength={2000}
                editable={!busy}
              />
              <NativeButton
                label={t('comments.send', 'Envoyer')}
                onPress={() => void submitReply()}
                disabled={!replyText.trim()}
                loading={busy}
                variant="primary"
                size="sm"
                style={{ alignSelf: 'flex-end' }}
              />
            </View>
          ) : null}

          {open ? (
            <View style={{ marginTop: NATIVE_SPACING.xs }}>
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
                <NativeButton
                  label={t('comments.load_more_replies', 'Afficher plus de réponses')}
                  onPress={() => void replies.fetchNextPage()}
                  loading={replies.isFetchingNextPage}
                  variant="ghost"
                  size="sm"
                  style={{ alignSelf: 'flex-start' }}
                />
              ) : null}
            </View>
          ) : null}
        </View>
      </View>
    </View>
  );
}

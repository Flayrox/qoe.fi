// =====================================================================
// ✍️ ArticleAnnotations — annotations publiques d'un article (mobile)
// =====================================================================
// Parité web : une « annotation » est un surlignage (Highlight) avec une
// note et une visibilité publique ou privée. Les surlignages publics d'un
// article sont listés (GET /v1/articles/{id}/highlights), votés
// (POST /v1/highlights/{id}/upvote) et commentés
// (GET/POST /v1/highlights/{id}/comments). Ses propres annotations
// restent visibles, avec édition de la note et bascule public/privé
// (PATCH /v1/highlights/{id}). Un commentaire d'annotation se supprime
// via DELETE /v1/highlights/comments/{commentId}.
// =====================================================================

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { ArrowBigUp, MessageSquare } from 'lucide-react-native';

import {
  Avatar,
  NativeBadge,
  NativeButton,
  NativeCard,
  NativeDivider,
  NativeInlineMessage,
  NativeLoadingState,
  NativeText,
  NativeTextField,
  NativeUserHandle,
  Toast,
  useNativeTheme,
  NATIVE_SPACING,
} from '@/components/ui';
import { apiClient } from '@/lib/api';
import { t } from '@/lib/i18n';
import { queryClient } from '@/lib/query-client';
import { formatDate } from '@qoe/formatters';
import type { AnnotationComment, Highlight } from '@qoe/sdk/mobile';

function formatAnnotationDate(value: string): string {
  try {
    return formatDate(value, { day: 'numeric', month: 'short' }, 'fr-FR');
  } catch {
    return '';
  }
}

function displayName(author: Highlight['reader'] | undefined | null): string {
  return author?.name || author?.username || t('annotations.reader', 'Lecteur');
}

export function ArticleAnnotations({
  articleId,
  currentUserId,
  allowPublicAnnotations = true,
}: {
  articleId: string;
  currentUserId: string | null;
  allowPublicAnnotations?: boolean;
}) {
  const query = useQuery({
    queryKey: ['article-annotations', articleId],
    queryFn: async () => {
      const res = await apiClient.getArticleHighlights(articleId);
      if (!res.ok)
        throw new Error(res.error || t('annotations.load_error', 'Chargement impossible.'));
      return res.data ?? [];
    },
    enabled: Boolean(articleId),
  });

  const all = query.data ?? [];
  // Le Go renvoie les surlignages publics + les siens. On garde donc les
  // publics, et ses propres annotations privées (marquées comme telles).
  const items = all.filter(
    (item) => item.isPublic || (currentUserId !== null && item.readerId === currentUserId)
  );

  // Un seul point d'invalidation partagé par la section et les surlignages
  // inline du lecteur (même article).
  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['article-annotations', articleId] });
    void queryClient.invalidateQueries({ queryKey: ['highlights', articleId] });
    void queryClient.invalidateQueries({ queryKey: ['library', 'highlights'] });
  };

  return (
    <View style={{ gap: NATIVE_SPACING.sm, marginTop: NATIVE_SPACING.lg }}>
      <NativeDivider />
      <NativeText variant="subheading">
        {t('annotations.title', 'Annotations')}
        {items.length > 0 ? ` (${items.length})` : ''}
      </NativeText>

      {!allowPublicAnnotations ? (
        <NativeText variant="footnote" tone="secondary">
          {t(
            'annotations.public_disabled',
            'Les annotations publiques sont désactivées pour cet article.'
          )}
        </NativeText>
      ) : null}

      {query.isPending ? (
        <NativeLoadingState label={t('annotations.loading', 'Chargement des annotations…')} />
      ) : query.isError ? (
        <View style={{ gap: NATIVE_SPACING.xs }}>
          <NativeInlineMessage
            message={
              query.error instanceof Error
                ? query.error.message
                : t('annotations.load_error', 'Chargement impossible.')
            }
            tone="danger"
          />
          <NativeButton
            label={t('common.retry', 'Réessayer')}
            onPress={() => void query.refetch()}
            variant="outline"
            size="sm"
            style={{ alignSelf: 'flex-start' }}
          />
        </View>
      ) : items.length === 0 ? (
        <NativeText variant="footnote" tone="secondary">
          {t(
            'annotations.empty',
            'Aucune annotation pour l’instant. Surlignez un passage puis choisissez « Annoter » pour en créer une.'
          )}
        </NativeText>
      ) : (
        <View style={{ gap: NATIVE_SPACING.sm }}>
          {items.map((highlight) => (
            <AnnotationCard
              key={highlight.id}
              highlight={highlight}
              articleId={articleId}
              currentUserId={currentUserId}
              allowPublicAnnotations={allowPublicAnnotations}
              onChanged={invalidate}
            />
          ))}
        </View>
      )}
    </View>
  );
}

function AnnotationCard({
  highlight,
  articleId,
  currentUserId,
  allowPublicAnnotations,
  onChanged,
}: {
  highlight: Highlight;
  articleId: string;
  currentUserId: string | null;
  allowPublicAnnotations: boolean;
  onChanged: () => void;
}) {
  const { palette } = useNativeTheme();
  const queryClient = useQueryClient();
  const mine = Boolean(currentUserId && highlight.readerId === currentUserId);
  const canReply = highlight.isPublic;

  const [error, setError] = useState<string | null>(null);
  const [upvoting, setUpvoting] = useState(false);
  const [editing, setEditing] = useState(false);
  const [noteDraft, setNoteDraft] = useState(highlight.note ?? '');
  const [savingNote, setSavingNote] = useState(false);
  const [savingVisibility, setSavingVisibility] = useState(false);
  const [threadOpen, setThreadOpen] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [threadError, setThreadError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    if (!editing) setNoteDraft(highlight.note ?? '');
  }, [highlight.note, editing]);

  const patchCaches = (updater: (item: Highlight) => Highlight) => {
    for (const key of [
      ['article-annotations', articleId],
      ['highlights', articleId],
    ]) {
      queryClient.setQueryData<Highlight[]>(key, (old) =>
        (old ?? []).map((item) => (item.id === highlight.id ? updater(item) : item))
      );
    }
  };

  const toggleUpvote = async () => {
    if (!currentUserId) {
      Toast.show(t('annotations.login_to_vote', 'Connectez-vous pour voter.'), 'info');
      return;
    }
    if (upvoting) return;
    setUpvoting(true);
    setError(null);
    const previous = {
      viewerUpvoted: highlight.viewerUpvoted,
      upvotesCount: highlight.upvotesCount,
    };
    patchCaches((item) => ({
      ...item,
      viewerUpvoted: !previous.viewerUpvoted,
      upvotesCount: Math.max(0, previous.upvotesCount + (previous.viewerUpvoted ? -1 : 1)),
    }));
    try {
      const res = await apiClient.toggleHighlightUpvote(highlight.id);
      if (!res.ok) {
        patchCaches((item) => ({ ...item, ...previous }));
        setError(res.error || t('annotations.vote_error', 'Vote impossible.'));
        return;
      }
      patchCaches((item) => ({
        ...item,
        viewerUpvoted: res.data.upvoted,
        upvotesCount: res.data.upvotesCount,
      }));
    } catch {
      patchCaches((item) => ({ ...item, ...previous }));
      setError(t('annotations.vote_error', 'Vote impossible.'));
    } finally {
      setUpvoting(false);
    }
  };

  const saveNote = async () => {
    if (savingNote) return;
    setSavingNote(true);
    setError(null);
    try {
      const res = await apiClient.updateHighlight(highlight.id, {
        note: noteDraft.trim() || null,
      });
      if (!res.ok) {
        setError(res.error || t('annotations.update_error', 'Mise à jour impossible.'));
        return;
      }
      setEditing(false);
      Toast.show(t('annotations.note_saved', 'Annotation mise à jour'), 'success');
      onChanged();
    } catch {
      setError(t('annotations.update_error', 'Mise à jour impossible.'));
    } finally {
      setSavingNote(false);
    }
  };

  const toggleVisibility = async () => {
    if (savingVisibility) return;
    const nextPublic = !highlight.isPublic;
    if (nextPublic && !allowPublicAnnotations) {
      setError(
        t(
          'annotations.public_disabled',
          'Les annotations publiques sont désactivées pour cet article.'
        )
      );
      return;
    }
    setSavingVisibility(true);
    setError(null);
    try {
      const res = await apiClient.updateHighlight(highlight.id, { isPublic: nextPublic });
      if (!res.ok) {
        setError(res.error || t('annotations.update_error', 'Mise à jour impossible.'));
        return;
      }
      Toast.show(
        nextPublic
          ? t('annotations.made_public', 'Annotation rendue publique')
          : t('annotations.made_private', 'Annotation rendue privée'),
        'success'
      );
      onChanged();
    } catch {
      setError(t('annotations.update_error', 'Mise à jour impossible.'));
    } finally {
      setSavingVisibility(false);
    }
  };

  const commentsQuery = useQuery({
    queryKey: ['highlight-comments', highlight.id],
    queryFn: async () => {
      const res = await apiClient.getHighlightComments(highlight.id);
      if (!res.ok)
        throw new Error(
          res.error || t('annotations.replies_load_error', 'Réponses indisponibles.')
        );
      return res.data ?? [];
    },
    enabled: threadOpen && canReply,
  });

  const submitReply = async () => {
    const text = replyText.trim();
    if (!text || sendingReply) return;
    setSendingReply(true);
    setThreadError(null);
    try {
      const res = await apiClient.createHighlightComment(highlight.id, text);
      if (!res.ok) {
        setThreadError(res.error || t('annotations.reply_error', 'Réponse impossible.'));
        return;
      }
      setReplyText('');
      setThreadOpen(true);
      void queryClient.invalidateQueries({ queryKey: ['highlight-comments', highlight.id] });
      onChanged();
    } catch {
      setThreadError(t('annotations.reply_error', 'Réponse impossible.'));
    } finally {
      setSendingReply(false);
    }
  };

  const removeReply = async (comment: AnnotationComment) => {
    if (deletingId) return;
    setDeletingId(comment.id);
    setThreadError(null);
    try {
      const res = await apiClient.deleteHighlightComment(comment.id);
      if (!res.ok) {
        setThreadError(res.error || t('annotations.delete_error', 'Suppression impossible.'));
        return;
      }
      void queryClient.invalidateQueries({ queryKey: ['highlight-comments', highlight.id] });
      onChanged();
    } catch {
      setThreadError(t('annotations.delete_error', 'Suppression impossible.'));
    } finally {
      setDeletingId(null);
    }
  };

  const replies = commentsQuery.data ?? [];
  const commentCount = Math.max(highlight.commentsCount ?? 0, replies.length);

  return (
    <NativeCard variant="filled" padding="md" style={{ gap: NATIVE_SPACING.xs }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: NATIVE_SPACING.xs,
          flexWrap: 'wrap',
        }}
      >
        <Avatar
          user={{
            name: highlight.reader?.name ?? null,
            username: highlight.reader?.username ?? null,
            logoUrl: highlight.reader?.logoUrl ?? null,
          }}
          size="sm"
        />
        <NativeUserHandle
          user={{
            id: highlight.reader?.id,
            name: highlight.reader?.name,
            username: highlight.reader?.username,
            isCertified: (highlight.reader as { isCertified?: boolean } | null)?.isCertified,
          }}
          size="xs"
          handle="inline"
          fallbackName={displayName(highlight.reader)}
          numberOfLines={1}
          style={{ flexShrink: 1 }}
        />
        <NativeText variant="caption" tone="secondary">
          {formatAnnotationDate(highlight.createdAt)}
        </NativeText>
        {highlight.isOfficial ? (
          <NativeBadge label={t('annotations.author_badge', 'Auteur')} tone="brand" size="sm" />
        ) : null}
        <NativeBadge
          label={
            highlight.isPublic
              ? t('annotations.public_badge', 'Publique')
              : t('annotations.private_badge', 'Privée')
          }
          tone={highlight.isPublic ? 'success' : 'neutral'}
          size="sm"
        />
      </View>

      <View
        style={{
          borderLeftWidth: 2,
          borderLeftColor: palette.borderStrong,
          paddingLeft: NATIVE_SPACING.sm,
        }}
      >
        <NativeText variant="body" italic numberOfLines={5}>
          « {highlight.text} »
        </NativeText>
      </View>

      {highlight.note?.trim() ? (
        <NativeText variant="body">{highlight.note}</NativeText>
      ) : (
        <NativeText variant="footnote" tone="secondary" italic>
          {t('annotations.no_note', 'Surlignage sans note.')}
        </NativeText>
      )}

      {mine && !highlight.isPublic ? (
        <NativeText variant="caption" tone="secondary">
          {t('annotations.private_hint', 'Visible par vous uniquement.')}
        </NativeText>
      ) : null}

      {error ? <NativeInlineMessage message={error} tone="danger" /> : null}

      {editing ? (
        <View style={{ gap: NATIVE_SPACING.xs, marginTop: NATIVE_SPACING.xs }}>
          <NativeTextField
            value={noteDraft}
            onChangeText={setNoteDraft}
            placeholder={t('article.selection_note_placeholder', 'Votre annotation…')}
            accessibilityLabel={t('article.selection_note_placeholder', 'Votre annotation…')}
            multiline
            maxLength={2000}
            editable={!savingNote}
          />
          <View
            style={{ flexDirection: 'row', gap: NATIVE_SPACING.xs, justifyContent: 'flex-end' }}
          >
            <NativeButton
              label={t('common.cancel', 'Annuler')}
              onPress={() => {
                setEditing(false);
                setNoteDraft(highlight.note ?? '');
              }}
              variant="ghost"
              size="sm"
              disabled={savingNote}
            />
            <NativeButton
              label={t('common.save', 'Enregistrer')}
              onPress={() => void saveNote()}
              variant="primary"
              size="sm"
              loading={savingNote}
            />
          </View>
        </View>
      ) : null}

      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: NATIVE_SPACING.xs,
          marginTop: NATIVE_SPACING.xs,
        }}
      >
        {highlight.isPublic ? (
          <NativeButton
            label={`${highlight.upvotesCount}`}
            onPress={() => void toggleUpvote()}
            variant={highlight.viewerUpvoted ? 'primary' : 'outline'}
            size="sm"
            loading={upvoting}
            accessibilityLabel={
              highlight.viewerUpvoted
                ? t('annotations.upvoted_aria', 'Retirer votre vote ({count})', {
                    count: highlight.upvotesCount,
                  })
                : t('annotations.upvote_aria', 'Voter pour cette annotation ({count})', {
                    count: highlight.upvotesCount,
                  })
            }
            icon={
              <ArrowBigUp
                size={15}
                color={highlight.viewerUpvoted ? palette.onPrimary : palette.textSecondary}
              />
            }
          />
        ) : null}

        {canReply ? (
          <NativeButton
            label={
              commentCount > 0
                ? t('annotations.replies_count', '{count} réponse(s)', { count: commentCount })
                : t('annotations.reply', 'Répondre')
            }
            onPress={() => {
              setThreadError(null);
              setThreadOpen((value) => !value);
            }}
            variant="ghost"
            size="sm"
            icon={<MessageSquare size={15} color={palette.primary} />}
          />
        ) : null}

        {mine ? (
          <>
            <NativeButton
              label={t('annotations.edit_note', 'Modifier la note')}
              onPress={() => {
                setError(null);
                setEditing((value) => !value);
              }}
              variant="ghost"
              size="sm"
              disabled={savingNote}
            />
            <NativeButton
              label={
                highlight.isPublic
                  ? t('annotations.make_private', 'Rendre privée')
                  : t('annotations.make_public', 'Rendre publique')
              }
              onPress={() => void toggleVisibility()}
              variant="ghost"
              size="sm"
              loading={savingVisibility}
              disabled={savingVisibility || (!highlight.isPublic && !allowPublicAnnotations)}
              accessibilityLabel={
                highlight.isPublic
                  ? t('annotations.make_private', 'Rendre privée')
                  : t('annotations.make_public', 'Rendre publique')
              }
            />
          </>
        ) : null}
      </View>

      {threadOpen && canReply ? (
        <View style={{ gap: NATIVE_SPACING.xs, marginTop: NATIVE_SPACING.xs }}>
          {commentsQuery.isPending ? (
            <NativeText variant="footnote" tone="secondary">
              {t('annotations.replies_loading', 'Chargement des réponses…')}
            </NativeText>
          ) : commentsQuery.isError ? (
            <NativeInlineMessage
              message={
                commentsQuery.error instanceof Error
                  ? commentsQuery.error.message
                  : t('annotations.replies_load_error', 'Réponses indisponibles.')
              }
              tone="danger"
            />
          ) : replies.length === 0 ? (
            <NativeText variant="footnote" tone="secondary">
              {t('annotations.no_replies', 'Aucune réponse pour l’instant.')}
            </NativeText>
          ) : (
            replies.map((comment) => {
              const canDelete = Boolean(currentUserId && comment.author?.id === currentUserId);
              return (
                <View
                  key={comment.id}
                  style={{
                    flexDirection: 'row',
                    gap: NATIVE_SPACING.xs,
                    paddingVertical: NATIVE_SPACING.xs,
                    borderTopWidth: 1,
                    borderTopColor: palette.border,
                  }}
                >
                  <Avatar
                    user={{
                      name: comment.author?.name ?? null,
                      username: comment.author?.username ?? null,
                      logoUrl: comment.author?.logoUrl ?? null,
                    }}
                    size="sm"
                  />
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <View
                      style={{
                        flexDirection: 'row',
                        alignItems: 'baseline',
                        gap: NATIVE_SPACING.xs,
                      }}
                    >
                      <NativeUserHandle
                        user={{
                          id: comment.author?.id,
                          name: comment.author?.name,
                          username: comment.author?.username,
                          isCertified: (comment.author as { isCertified?: boolean } | null)
                            ?.isCertified,
                        }}
                        size="xs"
                        handle="inline"
                        fallbackName={displayName(comment.author)}
                        numberOfLines={1}
                        style={{ flexShrink: 1 }}
                      />
                      <NativeText variant="caption" tone="secondary">
                        {formatAnnotationDate(comment.createdAt)}
                      </NativeText>
                    </View>
                    <NativeText variant="body">{comment.content}</NativeText>
                    {canDelete ? (
                      <NativeButton
                        label={t('comments.delete', 'Supprimer')}
                        onPress={() => void removeReply(comment)}
                        variant="ghost"
                        size="sm"
                        loading={deletingId === comment.id}
                        disabled={deletingId !== null}
                        style={{ alignSelf: 'flex-start' }}
                      />
                    ) : null}
                  </View>
                </View>
              );
            })
          )}

          {threadError ? <NativeInlineMessage message={threadError} tone="danger" /> : null}

          {currentUserId ? (
            <View style={{ gap: NATIVE_SPACING.xs }}>
              <NativeTextField
                value={replyText}
                onChangeText={setReplyText}
                placeholder={t('annotations.reply_placeholder', 'Répondre à cette annotation…')}
                accessibilityLabel={t(
                  'annotations.reply_placeholder',
                  'Répondre à cette annotation…'
                )}
                multiline
                maxLength={2000}
                editable={!sendingReply}
              />
              <NativeButton
                label={t('comments.send', 'Envoyer')}
                onPress={() => void submitReply()}
                disabled={!replyText.trim() || sendingReply}
                loading={sendingReply}
                variant="primary"
                size="sm"
                style={{ alignSelf: 'flex-end' }}
              />
            </View>
          ) : (
            <NativeText variant="footnote" tone="secondary">
              {t('annotations.login_to_reply', 'Connectez-vous pour répondre à cette annotation.')}
            </NativeText>
          )}
        </View>
      ) : null}
    </NativeCard>
  );
}

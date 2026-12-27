// =====================================================================
// ✍️ ArticleAnnotations — annotations publiques & privées (sheet ou inline)
// =====================================================================
// - Filtre rapide par `NativeFilterChip` (Toutes · Publiques · Mes notes).
// - Actions fines 100 % Lucide (`ArrowBigUp`, `MessageSquare`, `Pencil`,
//   `Globe`/`Lock`, `Trash2`), `NativeTimestamp` (locale active i18n),
//   `NativeAvatar` sans double badge, `playHaptic()`, `useNativeTheme()`.
// =====================================================================

import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowBigUp,
  CornerUpLeft,
  Globe,
  Lock,
  MessageSquare,
  Pencil,
  Trash2,
} from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import {
  NATIVE_RADII,
  NATIVE_SPACING,
  NativeAvatar,
  NativeBadge,
  NativeButton,
  NativeDivider,
  NativeFilterChip,
  NativeInlineMessage,
  NativeLoadingState,
  NativeText,
  NativeTextField,
  NativeTimestamp,
  NativeUserHandle,
  Toast,
  useNativeTheme,
} from '@/components/ui';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';
import { queryClient as rootQueryClient } from '@/lib/query-client';
import { getI18n } from '@qoe/i18n/core';
import type { AnnotationComment, Highlight } from '@qoe/sdk/mobile';

import { isAuthorExplanation } from './annotation-layers';

type AnnotationFilter = 'all' | 'author' | 'public' | 'mine';

function displayName(author: Highlight['reader'] | undefined | null): string {
  return author?.name || author?.username || t('annotations.reader', 'Lecteur');
}

export function ArticleAnnotations({
  articleId,
  currentUserId,
  articleAuthorId = null,
  allowPublicAnnotations = true,
  embeddedInSheet = false,
  initialFilter = 'all',
  onJumpToHighlight,
}: {
  articleId: string;
  currentUserId: string | null;
  articleAuthorId?: string | null;
  allowPublicAnnotations?: boolean;
  embeddedInSheet?: boolean;
  initialFilter?: AnnotationFilter;
  onJumpToHighlight?: (highlight: Highlight) => void;
}) {
  const [filter, setFilter] = useState<AnnotationFilter>(initialFilter);

  useEffect(() => {
    setFilter(initialFilter);
  }, [initialFilter]);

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
  const items = all.filter(
    (item) =>
      item.isOfficial ||
      item.isPublic ||
      (currentUserId !== null && item.readerId === currentUserId)
  );
  const authorCount = items.filter((item) => isAuthorExplanation(item, articleAuthorId)).length;
  const publicCount = items.filter(
    (item) => item.isPublic && !isAuthorExplanation(item, articleAuthorId)
  ).length;
  const mineCount = items.filter(
    (item) => currentUserId !== null && item.readerId === currentUserId
  ).length;

  const filteredItems = items.filter((item) => {
    if (filter === 'author') return isAuthorExplanation(item, articleAuthorId);
    if (filter === 'public') return item.isPublic && !isAuthorExplanation(item, articleAuthorId);
    if (filter === 'mine') return currentUserId !== null && item.readerId === currentUserId;
    return true;
  });

  const invalidate = () => {
    void rootQueryClient.invalidateQueries({ queryKey: ['article-annotations', articleId] });
    void rootQueryClient.invalidateQueries({ queryKey: ['highlights', articleId] });
    void rootQueryClient.invalidateQueries({ queryKey: ['library', 'highlights'] });
  };

  return (
    <View style={[styles.root, !embeddedInSheet && styles.rootStandalone]}>
      {!embeddedInSheet ? (
        <>
          <NativeDivider />
          <View style={styles.headingRow}>
            <NativeText variant="subheading">{t('annotations.title', 'Annotations')}</NativeText>
            {items.length > 0 ? (
              <NativeText variant="counter" tone="secondary" tabularNums>
                {items.length}
              </NativeText>
            ) : null}
          </View>
        </>
      ) : null}

      {items.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          <NativeFilterChip
            label={t('annotations.filter_all', 'Toutes')}
            count={items.length}
            selected={filter === 'all'}
            onPress={() => {
              playHaptic('Selection');
              setFilter('all');
            }}
          />
          {authorCount > 0 ? (
            <NativeFilterChip
              label={t('annotations.filter_author', 'Auteur')}
              count={authorCount}
              selected={filter === 'author'}
              onPress={() => {
                playHaptic('Selection');
                setFilter('author');
              }}
            />
          ) : null}
          <NativeFilterChip
            label={t('annotations.filter_public', 'Publiques')}
            count={publicCount}
            selected={filter === 'public'}
            onPress={() => {
              playHaptic('Selection');
              setFilter('public');
            }}
          />
          {currentUserId ? (
            <NativeFilterChip
              label={t('annotations.filter_mine', 'Les miennes')}
              count={mineCount}
              selected={filter === 'mine'}
              onPress={() => {
                playHaptic('Selection');
                setFilter('mine');
              }}
            />
          ) : null}
        </ScrollView>
      ) : null}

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
        <View style={styles.errorWrap}>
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
            style={styles.selfStart}
          />
        </View>
      ) : filteredItems.length === 0 ? (
        <View style={styles.emptyWrap}>
          <NativeText variant="footnote" tone="secondary">
            {items.length === 0
              ? t(
                  'annotations.empty',
                  'Aucune annotation pour l’instant. Surlignez un passage puis choisissez « Annoter » pour en créer une.'
                )
              : t('annotations.empty_filter', 'Aucune annotation dans ce filtre.')}
          </NativeText>
        </View>
      ) : (
        <View style={styles.list}>
          {filteredItems.map((highlight) => (
            <AnnotationCard
              key={highlight.id}
              highlight={highlight}
              articleId={articleId}
              currentUserId={currentUserId}
              isAuthorNote={isAuthorExplanation(highlight, articleAuthorId)}
              allowPublicAnnotations={allowPublicAnnotations}
              onChanged={invalidate}
              onJumpToHighlight={onJumpToHighlight}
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
  isAuthorNote,
  allowPublicAnnotations,
  onChanged,
  onJumpToHighlight,
}: {
  highlight: Highlight;
  articleId: string;
  currentUserId: string | null;
  isAuthorNote: boolean;
  allowPublicAnnotations: boolean;
  onChanged: () => void;
  onJumpToHighlight?: (highlight: Highlight) => void;
}) {
  const { palette } = useNativeTheme();
  const queryClient = useQueryClient();
  const locale = getI18n().locale || 'fr';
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
    playHaptic('Medium');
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
    playHaptic('Light');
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
    playHaptic('Light');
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
    playHaptic('Medium');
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
    playHaptic('Light');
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
  const upvoteColor = highlight.viewerUpvoted ? palette.primary : palette.textSecondary;

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: palette.surfaceElevated,
          borderColor: palette.border,
        },
      ]}
    >
      <View style={styles.cardHeader}>
        <NativeAvatar
          user={{
            id: highlight.reader?.id,
            name: highlight.reader?.name ?? null,
            username: highlight.reader?.username ?? null,
            logoUrl: highlight.reader?.logoUrl ?? null,
          }}
          size="xs"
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
          timestamp={<NativeTimestamp timestamp={highlight.createdAt} dot locale={locale} />}
          fallbackName={displayName(highlight.reader)}
          numberOfLines={1}
          style={styles.cardHandle}
        />
        {isAuthorNote ? (
          <NativeBadge label={t('annotations.author_badge', 'Auteur')} tone="brand" size="sm" />
        ) : null}
        {!highlight.isPublic ? (
          <Lock size={13} color={palette.textTertiary} strokeWidth={2} />
        ) : null}
      </View>

      <Pressable
        disabled={!onJumpToHighlight}
        onPress={() => {
          if (!onJumpToHighlight) return;
          playHaptic('Light');
          onJumpToHighlight(highlight);
        }}
        style={[
          styles.quoteBar,
          { borderLeftColor: isAuthorNote ? palette.primary : palette.borderStrong },
        ]}
      >
        <NativeText variant="editorialQuote" numberOfLines={5} style={styles.quoteText}>
          « {highlight.text} »
        </NativeText>
        {onJumpToHighlight ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 }}>
            <CornerUpLeft size={12} color={palette.primary} strokeWidth={2} />
            <NativeText variant="caption" tone="brand">
              {t('annotations.jump_to_text', 'Voir dans le texte')}
            </NativeText>
          </View>
        ) : null}
      </Pressable>

      {highlight.note?.trim() ? (
        <NativeText variant="body">{highlight.note}</NativeText>
      ) : (
        <NativeText variant="footnote" tone="secondary" italic>
          {t('annotations.no_note', 'Surlignage sans note.')}
        </NativeText>
      )}

      {mine && !highlight.isPublic ? (
        <NativeText variant="caption" tone="tertiary">
          {t('annotations.private_hint', 'Visible par vous uniquement.')}
        </NativeText>
      ) : null}

      {error ? <NativeInlineMessage message={error} tone="danger" /> : null}

      {editing ? (
        <View style={styles.editBlock}>
          <NativeTextField
            value={noteDraft}
            onChangeText={setNoteDraft}
            placeholder={t('article.selection_note_placeholder', 'Votre annotation…')}
            accessibilityLabel={t('article.selection_note_placeholder', 'Votre annotation…')}
            multiline
            maxLength={2000}
            editable={!savingNote}
          />
          <View style={styles.editActions}>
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

      {/* Actions fines sur 1 ligne */}
      <View style={styles.actionsRow}>
        {highlight.isPublic ? (
          <Pressable
            onPress={() => void toggleUpvote()}
            hitSlop={10}
            disabled={upvoting}
            accessibilityRole="button"
            accessibilityLabel={
              highlight.viewerUpvoted
                ? t('annotations.upvoted_aria', 'Retirer votre vote ({count})', {
                    count: highlight.upvotesCount,
                  })
                : t('annotations.upvote_aria', 'Voter pour cette annotation ({count})', {
                    count: highlight.upvotesCount,
                  })
            }
            style={({ pressed }) => [styles.actionItem, pressed && styles.pressed]}
          >
            <ArrowBigUp
              size={17}
              color={upvoteColor}
              fill={highlight.viewerUpvoted ? upvoteColor : 'transparent'}
              strokeWidth={highlight.viewerUpvoted ? 2.1 : 1.85}
            />
            <NativeText variant="counter" color={upvoteColor} tabularNums>
              {highlight.upvotesCount}
            </NativeText>
          </Pressable>
        ) : null}

        {canReply ? (
          <Pressable
            onPress={() => {
              playHaptic('Light');
              setThreadError(null);
              setThreadOpen((value) => !value);
            }}
            hitSlop={10}
            accessibilityRole="button"
            style={({ pressed }) => [styles.actionItem, pressed && styles.pressed]}
          >
            <MessageSquare size={15} color={palette.textSecondary} strokeWidth={1.85} />
            <NativeText variant="caption" tone="secondary" tabularNums>
              {commentCount > 0 ? commentCount : t('annotations.reply', 'Répondre')}
            </NativeText>
          </Pressable>
        ) : null}

        {mine ? (
          <View style={styles.mineActions}>
            <Pressable
              onPress={() => {
                playHaptic('Light');
                setError(null);
                setEditing((value) => !value);
              }}
              hitSlop={10}
              disabled={savingNote}
              accessibilityRole="button"
              accessibilityLabel={t('annotations.edit_note', 'Modifier la note')}
              style={({ pressed }) => [styles.actionItem, pressed && styles.pressed]}
            >
              <Pencil size={14} color={palette.textSecondary} strokeWidth={1.85} />
            </Pressable>
            <Pressable
              onPress={() => void toggleVisibility()}
              hitSlop={10}
              disabled={savingVisibility || (!highlight.isPublic && !allowPublicAnnotations)}
              accessibilityRole="button"
              accessibilityLabel={
                highlight.isPublic
                  ? t('annotations.make_private', 'Rendre privée')
                  : t('annotations.make_public', 'Rendre publique')
              }
              style={({ pressed }) => [styles.actionItem, pressed && styles.pressed]}
            >
              {highlight.isPublic ? (
                <Globe size={14.5} color={palette.success} strokeWidth={1.85} />
              ) : (
                <Lock size={14.5} color={palette.textSecondary} strokeWidth={1.85} />
              )}
            </Pressable>
          </View>
        ) : null}
      </View>

      {threadOpen && canReply ? (
        <View style={[styles.threadWrap, { borderTopColor: palette.border }]}>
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
                <View key={comment.id} style={styles.replyRow}>
                  <NativeAvatar
                    user={{
                      id: comment.author?.id,
                      name: comment.author?.name ?? null,
                      username: comment.author?.username ?? null,
                      logoUrl: comment.author?.logoUrl ?? null,
                    }}
                    size="2xs"
                  />
                  <View style={styles.replyBody}>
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
                      timestamp={
                        <NativeTimestamp timestamp={comment.createdAt} dot locale={locale} />
                      }
                      fallbackName={displayName(comment.author)}
                      numberOfLines={1}
                    />
                    <NativeText variant="footnote">{comment.content}</NativeText>
                    {canDelete ? (
                      <Pressable
                        onPress={() => void removeReply(comment)}
                        hitSlop={8}
                        disabled={deletingId !== null}
                        accessibilityRole="button"
                        accessibilityLabel={t('comments.delete', 'Supprimer')}
                        style={({ pressed }) => [styles.deleteReplyBtn, pressed && styles.pressed]}
                      >
                        <Trash2 size={13} color={palette.destructive} strokeWidth={1.85} />
                        <NativeText variant="caption" tone="danger">
                          {t('comments.delete', 'Supprimer')}
                        </NativeText>
                      </Pressable>
                    ) : null}
                  </View>
                </View>
              );
            })
          )}

          {threadError ? <NativeInlineMessage message={threadError} tone="danger" /> : null}

          {currentUserId ? (
            <View style={styles.editBlock}>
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
                style={styles.selfEnd}
              />
            </View>
          ) : (
            <NativeText variant="footnote" tone="secondary">
              {t('annotations.login_to_reply', 'Connectez-vous pour répondre à cette annotation.')}
            </NativeText>
          )}
        </View>
      ) : null}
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
  filterRow: {
    gap: NATIVE_SPACING.sm,
    paddingBottom: NATIVE_SPACING.xs,
  },
  errorWrap: {
    gap: NATIVE_SPACING.xs,
  },
  emptyWrap: {
    paddingVertical: NATIVE_SPACING.md,
  },
  list: {
    gap: NATIVE_SPACING.gutter,
  },
  card: {
    borderRadius: NATIVE_RADII.md,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    padding: NATIVE_SPACING.gutter,
    gap: NATIVE_SPACING.sm,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: NATIVE_SPACING.sm,
  },
  cardHandle: {
    flex: 1,
    minWidth: 0,
  },
  quoteBar: {
    borderLeftWidth: 2,
    paddingLeft: NATIVE_SPACING.gutter,
  },
  quoteText: {
    fontSize: 15.5,
    lineHeight: 23,
  },
  editBlock: {
    gap: NATIVE_SPACING.xs,
  },
  editActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: NATIVE_SPACING.xs,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: NATIVE_SPACING.md,
    minHeight: 28,
  },
  mineActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: NATIVE_SPACING.md,
    marginLeft: 'auto',
  },
  actionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 4,
  },
  threadWrap: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: NATIVE_SPACING.sm,
    gap: NATIVE_SPACING.sm,
  },
  replyRow: {
    flexDirection: 'row',
    gap: NATIVE_SPACING.sm,
  },
  replyBody: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  deleteReplyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    paddingVertical: 2,
  },
  selfStart: {
    alignSelf: 'flex-start',
  },
  selfEnd: {
    alignSelf: 'flex-end',
  },
  pressed: {
    opacity: 0.65,
  },
});

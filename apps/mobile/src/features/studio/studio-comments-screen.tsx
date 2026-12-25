// =====================================================================
// 💬 StudioCommentsScreen — modération des commentaires v2
// =====================================================================
// GET /v1/articles?publisherId= · GET /v1/articles/{id}/comments
// POST/DELETE /v1/articles/comments/{id}/hide · DELETE /v1/articles/comments/{id}
// Identité unifiée `NativeAvatar` + `NativeUserHandle`, sélecteur
// d'article en `NativeFilterChip` défilant, actions via `NativeDropdownMenu`.
// =====================================================================

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ellipsis, Eye, EyeOff, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';

import { formatStudioRelative } from './studio-format';
import { StudioScreenShell } from './studio-shell';
import {
  NATIVE_RADII,
  NativeAvatar,
  NativeBadge,
  NativeDropdownMenu,
  NativeEmptyState,
  NativeErrorState,
  NativeFilterChip,
  NativeInlineMessage,
  NativeLoadingState,
  NativeText,
  NativeUserHandle,
  Toast,
  useNativeTheme,
  type NativeMenuAction,
} from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useStudioWorkspace } from '@/features/studio/studio-context';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';
import type { ArticleCommentItem } from '@qoe/sdk/mobile';

function commentHidden(comment: ArticleCommentItem): boolean {
  const raw = comment as ArticleCommentItem & {
    isHiddenByModerator?: boolean;
    hidden?: boolean;
    hiddenByModerator?: boolean;
  };
  return Boolean(raw.isHiddenByModerator || raw.hidden || raw.hiddenByModerator);
}

function CommentsContent({
  publisherId,
  workspaceType,
}: {
  publisherId: string;
  workspaceType: 'PERSONAL' | 'MEDIA';
}) {
  const { palette } = useNativeTheme();
  const queryClient = useQueryClient();
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const articlesQuery = useQuery({
    queryKey: ['studio', 'comments', 'articles', publisherId, workspaceType],
    queryFn: async () => {
      const res = await apiClient.listStudioArticles({ publisherId, workspaceType });
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
  });

  const articles = articlesQuery.data ?? [];
  const withComments = articles.filter((article) => (article.commentsCount ?? 0) > 0);
  const ordered = [...withComments, ...articles.filter((article) => !(article.commentsCount ?? 0))];
  const activeId =
    selectedId && articles.some((article) => article.id === selectedId)
      ? selectedId
      : (withComments[0]?.id ?? articles[0]?.id ?? null);

  const commentsQuery = useQuery({
    queryKey: ['studio', 'comments', 'list', activeId],
    enabled: Boolean(activeId),
    queryFn: async () => {
      const res = await apiClient.getArticleComments(activeId as string, { limit: 100 });
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (commentId: string) => {
      const res = await apiClient.deleteArticleComment(commentId);
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
    onSuccess: async () => {
      playHaptic('Success');
      Toast.show(t('studio.comment_deleted', 'Commentaire supprimé.'), 'success');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['studio', 'comments', 'list', activeId] }),
        queryClient.invalidateQueries({
          queryKey: ['studio', 'comments', 'articles', publisherId, workspaceType],
        }),
      ]);
    },
    onError: (err) => {
      Toast.show(
        err instanceof Error
          ? err.message
          : t('studio.comment_delete_error', 'Suppression impossible.'),
        'error'
      );
    },
  });

  const hideMutation = useMutation({
    mutationFn: async ({ id, hidden }: { id: string; hidden: boolean }) => {
      const res = await apiClient.hideArticleComment(id, hidden);
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
    onSuccess: async (_data, variables) => {
      playHaptic('Success');
      Toast.show(
        variables.hidden
          ? t('studio.comment_hidden', 'Commentaire masqué.')
          : t('studio.comment_restored', 'Commentaire restauré.'),
        'success'
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['studio', 'comments', 'list', activeId] }),
        queryClient.invalidateQueries({
          queryKey: ['studio', 'comments', 'articles', publisherId, workspaceType],
        }),
      ]);
    },
    onError: (err) => {
      Toast.show(
        err instanceof Error ? err.message : t('studio.comment_hide_error', 'Action impossible.'),
        'error'
      );
    },
  });

  const toggleHidden = (comment: ArticleCommentItem, hidden: boolean) => {
    if (hidden) {
      const author =
        comment.author?.name || comment.author?.username || t('studio.comment_reader', 'Lecteur');
      Alert.alert(
        t('studio.comment_hide_title', 'Masquer ce commentaire ?'),
        t('studio.comment_hide_message', 'Le commentaire de {author} sera masqué.', { author }),
        [
          { text: t('studio.cancel', 'Annuler'), style: 'cancel' },
          {
            text: t('studio.hide', 'Masquer'),
            style: 'destructive',
            onPress: () => hideMutation.mutate({ id: comment.id, hidden: true }),
          },
        ]
      );
      return;
    }
    hideMutation.mutate({ id: comment.id, hidden: false });
  };

  const confirmDelete = (comment: ArticleCommentItem) => {
    const author =
      comment.author?.name || comment.author?.username || t('studio.comment_reader', 'Lecteur');
    Alert.alert(
      t('studio.comment_delete_title', 'Supprimer ce commentaire ?'),
      t('studio.comment_delete_message', 'Le commentaire de {author} sera retiré.', { author }),
      [
        { text: t('studio.cancel', 'Annuler'), style: 'cancel' },
        {
          text: t('studio.delete', 'Supprimer'),
          style: 'destructive',
          onPress: () => deleteMutation.mutate(comment.id),
        },
      ]
    );
  };

  if (articlesQuery.isPending) {
    return <NativeLoadingState label={t('studio.comments_loading', 'Chargement des articles…')} />;
  }

  if (articlesQuery.isError) {
    return (
      <NativeErrorState
        message={
          articlesQuery.error instanceof Error
            ? articlesQuery.error.message
            : t('studio.comments_articles_error', 'Impossible de charger les articles.')
        }
        onRetry={() => void articlesQuery.refetch()}
        retryLabel={t('studio.retry', 'Réessayer')}
      />
    );
  }

  if (articles.length === 0) {
    return (
      <NativeEmptyState
        title={t('studio.comments_no_articles_title', 'Aucun article')}
        message={t(
          'studio.comments_no_articles_message',
          'Publiez un article pour recevoir et modérer des commentaires.'
        )}
      />
    );
  }

  const comments = commentsQuery.data?.items ?? [];

  return (
    <>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.chipsScroll}
        contentContainerStyle={styles.chipsRow}
      >
        {ordered.map((article) => (
          <NativeFilterChip
            key={article.id}
            label={article.title || t('studio.untitled', 'Sans titre')}
            count={article.commentsCount ?? 0}
            selected={article.id === activeId}
            tone="monochrome"
            onPress={() => {
              playHaptic('Selection');
              setSelectedId(article.id);
            }}
            style={styles.articleChip}
          />
        ))}
      </ScrollView>

      {commentsQuery.isPending ? (
        <NativeLoadingState
          label={t('studio.comments_loading_list', 'Chargement des commentaires…')}
        />
      ) : commentsQuery.isError ? (
        <NativeErrorState
          message={
            commentsQuery.error instanceof Error
              ? commentsQuery.error.message
              : t('studio.comments_error', 'Impossible de charger les commentaires.')
          }
          onRetry={() => void commentsQuery.refetch()}
          retryLabel={t('studio.retry', 'Réessayer')}
        />
      ) : comments.length === 0 ? (
        <NativeEmptyState
          title={t('studio.comments_empty_title', 'Aucun commentaire')}
          message={t('studio.comments_empty', 'Aucun commentaire sur cet article.')}
        />
      ) : (
        <View style={styles.commentsList}>
          {comments.map((comment) => {
            const hidden = commentHidden(comment);
            const authorUser = {
              id: comment.author?.id,
              name:
                comment.author?.name ||
                comment.author?.username ||
                t('studio.comment_reader', 'Lecteur'),
              username: comment.author?.username ?? null,
              logoUrl: comment.author?.logoUrl ?? null,
            };
            const actions: NativeMenuAction[] = [
              hidden
                ? {
                    id: 'restore',
                    title: t('studio.restore', 'Restaurer'),
                    icon: Eye,
                    sfSymbol: 'eye',
                  }
                : {
                    id: 'hide',
                    title: t('studio.hide', 'Masquer'),
                    icon: EyeOff,
                    sfSymbol: 'eye.slash',
                  },
              {
                id: 'delete',
                title: t('studio.delete', 'Supprimer'),
                icon: Trash2,
                sfSymbol: 'trash',
                destructive: true,
              },
            ];

            return (
              <View
                key={comment.id}
                style={[
                  styles.commentCard,
                  {
                    backgroundColor: palette.creatorSurface,
                    borderColor: palette.creatorBorder,
                  },
                  comment.parentId ? styles.replyCard : null,
                ]}
              >
                <View style={styles.commentHeader}>
                  <NativeAvatar user={authorUser} size="sm" />
                  <View style={styles.flex}>
                    <NativeUserHandle
                      user={authorUser}
                      size="sm"
                      handle="hidden"
                      timestamp={formatStudioRelative(comment.createdAt)}
                    />
                  </View>
                  {hidden ? (
                    <NativeBadge
                      label={t('studio.comment_hidden_badge', 'Masqué')}
                      tone="warning"
                    />
                  ) : null}
                  {!comment.tombstone ? (
                    <NativeDropdownMenu
                      title={authorUser.name}
                      actions={actions}
                      onSelect={(actionId) => {
                        if (actionId === 'hide') toggleHidden(comment, true);
                        else if (actionId === 'restore') toggleHidden(comment, false);
                        else if (actionId === 'delete') confirmDelete(comment);
                      }}
                    >
                      <View
                        style={[styles.moreButton, { backgroundColor: palette.surfaceElevated }]}
                        accessibilityRole="button"
                        accessibilityLabel={t('studio.comment_actions', 'Actions du commentaire')}
                      >
                        <Ellipsis size={16} color={palette.textSecondary} strokeWidth={2} />
                      </View>
                    </NativeDropdownMenu>
                  ) : null}
                </View>

                {comment.tombstone ? (
                  <NativeInlineMessage
                    message={t('studio.comment_tombstone', 'Commentaire supprimé.')}
                    tone="info"
                  />
                ) : (
                  <NativeText variant="body">{comment.content}</NativeText>
                )}
              </View>
            );
          })}
        </View>
      )}
    </>
  );
}

export function StudioCommentsScreen() {
  const { publisherId, workspaceType, isCreator, isLoading, refetch } = useStudioWorkspace();
  const allowed = Boolean(publisherId) && isCreator;

  return (
    <StudioScreenShell
      title={t('studio.comments_title', 'Modération')}
      subtitle={t('studio.comments_subtitle', 'Modération par article')}
    >
      {isLoading ? (
        <NativeLoadingState label={t('studio.loading', 'Chargement du studio…')} />
      ) : !publisherId ? (
        <NativeEmptyState
          title={t('studio.no_workspace_title', 'Aucune publication')}
          message={t(
            'studio.no_workspace_message',
            'Ce compte n’est rattaché à aucune publication. Impossible d’ouvrir le studio.'
          )}
          action={{
            label: t('studio.retry', 'Réessayer'),
            onPress: refetch,
            variant: 'secondary',
          }}
        />
      ) : !isCreator ? (
        <NativeEmptyState
          title={t('studio.restricted_title', 'Espace auteur')}
          message={t(
            'studio.restricted_message',
            'Le studio est réservé aux comptes créateurs et administrateurs.'
          )}
        />
      ) : null}
      {allowed && publisherId ? (
        <CommentsContent publisherId={publisherId} workspaceType={workspaceType} />
      ) : null}
    </StudioScreenShell>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
    minWidth: 0,
  },
  chipsScroll: {
    marginHorizontal: -Spacing.md,
    flexGrow: 0,
  },
  chipsRow: {
    paddingHorizontal: Spacing.md,
    gap: 8,
  },
  articleChip: {
    maxWidth: 220,
  },
  commentsList: {
    gap: Spacing.sm,
  },
  commentCard: {
    borderRadius: NATIVE_RADII.lg,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    padding: 14,
    gap: 8,
  },
  replyCard: {
    marginLeft: Spacing.lg,
  },
  commentHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  moreButton: {
    width: 30,
    height: 26,
    borderRadius: NATIVE_RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

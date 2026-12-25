// =====================================================================
// 💬 StudioCommentsScreen — modération des commentaires (mobile)
// =====================================================================
// Même flux que la page communauté du studio web : liste des articles du
// workspace (GET /v1/articles?publisherId=), commentaires d'un article
// (GET /v1/articles/{id}/comments), masquage/restauration
// (POST/DELETE /v1/articles/comments/{id}/hide) et suppression
// (DELETE /v1/articles/comments/{id}).
// =====================================================================

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { Alert, StyleSheet, View } from 'react-native';

import { CustomSubHeader } from '@/components/header/CustomSubHeader';
import {
  NativeBadge,
  NativeButton,
  NativeCard,
  NativeEmptyState,
  NativeErrorState,
  NativeInlineMessage,
  NativeListRow,
  NativeListSection,
  NativeListSeparator,
  NativeLoadingState,
  NativeScreen,
  NativeText,
  Toast,
  useNativeTheme,
} from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useStudioWorkspace } from '@/features/studio/studio-context';
import { apiClient } from '@/lib/api';
import { t } from '@/lib/i18n';
import { formatDateTime } from '@qoe/formatters';
import type { ArticleCommentItem } from '@qoe/sdk/mobile';

function formatWhen(value?: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return formatDateTime(date);
}

function StudioShell({ children }: { children: ReactNode }) {
  const { palette } = useNativeTheme();
  return (
    <View style={{ flex: 1, backgroundColor: palette.background }}>
      <CustomSubHeader
        title={t('studio.comments_title', 'Commentaires')}
        subtitle={t('studio.comments_subtitle', 'Modération par article')}
      />
      <NativeScreen
        scroll
        edges={['bottom']}
        padded
        contentContainerStyle={{ paddingTop: 115, paddingBottom: 64, gap: Spacing.md }}
      >
        {children}
      </NativeScreen>
    </View>
  );
}

function CommentsContent({
  publisherId,
  workspaceType,
}: {
  publisherId: string;
  workspaceType: 'PERSONAL' | 'MEDIA';
}) {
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
        t('studio.comment_hide_message', 'Le commentaire de {author} sera masqué.', {
          author,
        }),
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
      t('studio.comment_delete_message', 'Le commentaire de {author} sera retiré.', {
        author,
      }),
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
      <NativeListSection title={t('studio.comments_choose_article', 'Choisir un article')}>
        {ordered.map((article, index) => (
          <View key={article.id}>
            <NativeListRow
              label={article.title}
              description={t('studio.comments_count', '{count} commentaire(s)', {
                count: String(article.commentsCount ?? 0),
              })}
              selected={article.id === activeId}
              right={
                article.id === activeId ? (
                  <NativeBadge label={t('studio.selected', 'Sélectionné')} tone="brand" />
                ) : undefined
              }
              onPress={() => setSelectedId(article.id)}
              accessibilityLabel={article.title}
            />
            {index < ordered.length - 1 ? <NativeListSeparator /> : null}
          </View>
        ))}
      </NativeListSection>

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
        <NativeCard padding="md">
          <NativeText variant="footnote" tone="secondary">
            {t('studio.comments_empty', 'Aucun commentaire sur cet article.')}
          </NativeText>
        </NativeCard>
      ) : (
        comments.map((comment) => {
          const author =
            comment.author?.name ||
            comment.author?.username ||
            t('studio.comment_reader', 'Lecteur');
          return (
            <NativeCard
              key={comment.id}
              padding="md"
              style={[styles.commentCard, comment.parentId ? styles.replyCard : null]}
            >
              <View style={styles.commentHeader}>
                <NativeText variant="callout" numberOfLines={1} style={styles.authorName}>
                  {author}
                </NativeText>
                <NativeText variant="caption" tone="tertiary">
                  {formatWhen(comment.createdAt)}
                </NativeText>
              </View>
              {comment.tombstone ? (
                <NativeInlineMessage
                  message={t('studio.comment_tombstone', 'Commentaire supprimé.')}
                  tone="info"
                />
              ) : (
                <NativeText variant="body">{comment.content}</NativeText>
              )}
              {!comment.tombstone ? (
                <View style={styles.commentActions}>
                  {commentHidden(comment) ? (
                    <NativeButton
                      label={t('studio.restore', 'Restaurer')}
                      variant="ghost"
                      size="sm"
                      onPress={() => toggleHidden(comment, false)}
                      loading={hideMutation.isPending && hideMutation.variables?.id === comment.id}
                    />
                  ) : (
                    <NativeButton
                      label={t('studio.hide', 'Masquer')}
                      variant="ghost"
                      size="sm"
                      onPress={() => toggleHidden(comment, true)}
                      loading={hideMutation.isPending && hideMutation.variables?.id === comment.id}
                    />
                  )}
                  <NativeButton
                    label={t('studio.delete', 'Supprimer')}
                    variant="ghost"
                    size="sm"
                    onPress={() => confirmDelete(comment)}
                    loading={deleteMutation.isPending && deleteMutation.variables === comment.id}
                  />
                </View>
              ) : null}
            </NativeCard>
          );
        })
      )}

      <NativeInlineMessage
        message={t(
          'studio.comments_footnote',
          'Masquer retire le commentaire du fil public sans le supprimer ; supprimer le remplace par un marqueur.'
        )}
      />
    </>
  );
}

function commentHidden(comment: ArticleCommentItem): boolean {
  const raw = comment as ArticleCommentItem & {
    isHiddenByModerator?: boolean;
    hidden?: boolean;
    hiddenByModerator?: boolean;
  };
  return Boolean(raw.isHiddenByModerator || raw.hidden || raw.hiddenByModerator);
}

export function StudioCommentsScreen() {
  const { palette } = useNativeTheme();
  const { publisherId, workspaceType, isCreator, isLoading, refetch } = useStudioWorkspace();
  const allowed = Boolean(publisherId) && isCreator;

  return (
    <StudioShell>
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
          icon={<NativeText color={palette.textSecondary}>◌</NativeText>}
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
    </StudioShell>
  );
}

const styles = StyleSheet.create({
  commentCard: {
    gap: Spacing.xs,
  },
  replyCard: {
    marginLeft: Spacing.lg,
  },
  commentHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  authorName: {
    flex: 1,
  },
  commentActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
});

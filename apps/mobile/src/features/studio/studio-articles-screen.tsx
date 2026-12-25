// =====================================================================
// 📚 Studio mobile — Liste des articles et brouillons
// =====================================================================
// Même endpoint que le studio web : GET /v1/articles?publisherId=
// (session JWT, brouillons inclus). Filtres locaux par état, ouverture de
// l'éditeur, suppression via DELETE /v1/articles/{id}.
// =====================================================================

import { SquarePen } from 'lucide-react-native';
import type { StudioArticle } from '@qoe/sdk/mobile';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useFocusEffect, router, type Href } from 'expo-router';
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { Alert, StyleSheet, View } from 'react-native';

import { StudioScreenShell } from './studio-shell';
import {
  NativeBadge,
  NativeButton,
  NativeCard,
  NativeEmptyState,
  NativeErrorState,
  NativeIconButton,
  NativeLoadingState,
  NativeSegmentedControl,
  NativeText,
  Toast,
  useNativeTheme,
} from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useStudioWorkspace } from '@/features/studio/studio-context';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

type FilterKey = 'all' | 'drafts' | 'scheduled' | 'published';

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function formatDate(value: string | null | undefined): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return `${pad2(date.getDate())}/${pad2(date.getMonth() + 1)}/${date.getFullYear()} à ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

function isScheduled(article: StudioArticle): boolean {
  return !article.published && (article.status === 'SCHEDULED' || Boolean(article.scheduledAt));
}

function statusInfo(article: StudioArticle): {
  label: string;
  tone: 'neutral' | 'success' | 'warning' | 'info' | 'danger';
} {
  if (article.published) {
    return { label: t('studio.status_published', 'Publié'), tone: 'success' };
  }
  if (isScheduled(article)) {
    return { label: t('studio.status_scheduled', 'Programmé'), tone: 'warning' };
  }
  if (article.status === 'SUBMITTED') {
    return { label: t('studio.status_submitted', 'En relecture'), tone: 'info' };
  }
  return { label: t('studio.status_draft', 'Brouillon'), tone: 'neutral' };
}

export function StudioArticlesScreen() {
  const { palette } = useNativeTheme();
  const queryClient = useQueryClient();
  const {
    publisherId,
    workspaceType,
    isCreator,
    isLoading: workspaceLoading,
    isError: workspaceError,
    refetch: refetchWorkspace,
  } = useStudioWorkspace();
  const [filter, setFilter] = useState<FilterKey>('all');
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const articlesQuery = useQuery({
    queryKey: ['studio', 'articles', publisherId, workspaceType],
    enabled: Boolean(publisherId),
    queryFn: async () => {
      const res = await apiClient.listStudioArticles({
        publisherId: publisherId!,
        workspaceType,
      });
      if (!res.ok) throw new Error(res.error);
      const data = res.data;
      return Array.isArray(data) ? data : [];
    },
  });

  const refetchArticles = articlesQuery.refetch;
  useFocusEffect(
    useCallback(() => {
      if (publisherId) void refetchArticles();
    }, [publisherId, refetchArticles])
  );

  const articles = useMemo(() => articlesQuery.data ?? [], [articlesQuery.data]);

  const counts = useMemo(
    () => ({
      all: articles.length,
      drafts: articles.filter((article) => !article.published && !isScheduled(article)).length,
      scheduled: articles.filter(isScheduled).length,
      published: articles.filter((article) => article.published).length,
    }),
    [articles]
  );

  const visible = useMemo(() => {
    if (filter === 'published') return articles.filter((article) => article.published);
    if (filter === 'scheduled') return articles.filter(isScheduled);
    if (filter === 'drafts')
      return articles.filter((article) => !article.published && !isScheduled(article));
    return articles;
  }, [articles, filter]);

  function confirmDelete(article: StudioArticle) {
    if (deletingId) return;
    Alert.alert(
      t('studio.delete_title', 'Supprimer l’article ?'),
      t('studio.delete_message_named', '« {title} » sera supprimé définitivement.', {
        title: article.title,
      }),
      [
        { text: t('common.cancel', 'Annuler'), style: 'cancel' },
        {
          text: t('studio.delete', 'Supprimer'),
          style: 'destructive',
          onPress: () => void handleDelete(article),
        },
      ]
    );
  }

  async function handleDelete(article: StudioArticle) {
    if (!publisherId) return;
    setDeletingId(article.id);
    try {
      const res = await apiClient.deleteArticle(article.id, publisherId);
      if (!res.ok) throw new Error(res.error);
      await queryClient.invalidateQueries({
        queryKey: ['studio', 'articles', publisherId, workspaceType],
      });
      playHaptic('Success');
      Toast.show(t('studio.deleted_ok', 'Article supprimé.'), 'success');
    } catch (err) {
      playHaptic('Heavy');
      Toast.show(
        err instanceof Error ? err.message : t('studio.error_delete', 'Suppression impossible.'),
        'error'
      );
    } finally {
      setDeletingId(null);
    }
  }

  const screen = (children: ReactNode) => (
    <StudioScreenShell
      title={t('studio.articles_title', 'Articles')}
      subtitle={t('studio.articles_subtitle', 'Studio créateur')}
      headerRight={
        <NativeIconButton
          variant="glass"
          size="md"
          accessibilityLabel={t('studio.new_article', 'Nouvel article')}
          onPress={() => router.push('/studio/articles/new' as Href)}
          icon={<SquarePen size={18} color={palette.primary} strokeWidth={2.1} />}
        />
      }
    >
      {children}
    </StudioScreenShell>
  );

  if (workspaceLoading) {
    return screen(<NativeLoadingState label={t('studio.loading', 'Chargement du studio…')} />);
  }
  if (workspaceError) {
    return screen(
      <NativeErrorState
        message={t('studio.error_workspace', 'Impossible de charger votre espace créateur.')}
        onRetry={refetchWorkspace}
        retryLabel={t('common.retry', 'Réessayer')}
      />
    );
  }
  if (!publisherId) {
    return screen(
      <NativeEmptyState
        title={t('studio.no_workspace_title', 'Aucune publication')}
        message={t(
          'studio.no_workspace_message',
          'Aucune publication personnelle n’est associée à ce compte.'
        )}
      />
    );
  }
  if (!isCreator) {
    return screen(
      <NativeEmptyState
        title={t('studio.restricted_title', 'Accès réservé')}
        message={t(
          'studio.restricted_message',
          'Le studio est réservé aux créateurs et aux administrateurs.'
        )}
      />
    );
  }

  return screen(
    <>
      <NativeButton
        label={t('studio.new_article', 'Nouvel article')}
        variant="primary"
        fullWidth
        onPress={() => router.push('/studio/articles/new' as Href)}
      />

      <NativeSegmentedControl<FilterKey>
        value={filter}
        onChange={setFilter}
        options={[
          { key: 'all', label: `${t('studio.filter_all', 'Tous')} (${counts.all})` },
          { key: 'drafts', label: `${t('studio.filter_drafts', 'Brouillons')} (${counts.drafts})` },
          {
            key: 'scheduled',
            label: `${t('studio.filter_scheduled', 'Programmés')} (${counts.scheduled})`,
          },
          {
            key: 'published',
            label: `${t('studio.filter_published', 'Publiés')} (${counts.published})`,
          },
        ]}
      />

      {articlesQuery.isPending ? (
        <NativeLoadingState label={t('studio.loading_articles', 'Chargement des articles…')} />
      ) : articlesQuery.isError ? (
        <NativeErrorState
          message={t('studio.error_articles', 'Impossible de charger vos articles.')}
          onRetry={() => void articlesQuery.refetch()}
          retryLabel={t('common.retry', 'Réessayer')}
        />
      ) : visible.length === 0 ? (
        <NativeEmptyState
          title={t('studio.articles_empty_title', 'Aucun article')}
          message={t(
            'studio.articles_empty_message',
            'Écrivez votre premier article ou changez de filtre.'
          )}
          action={{
            label: t('studio.new_article', 'Nouvel article'),
            onPress: () => router.push('/studio/articles/new' as Href),
          }}
        />
      ) : (
        visible.map((article) => {
          const badge = statusInfo(article);
          const scheduled = isScheduled(article) && article.scheduledAt;
          return (
            <NativeCard key={article.id} variant="outlined" padding="md" style={styles.card}>
              <View style={styles.headerRow}>
                <NativeText variant="callout" numberOfLines={2} style={styles.title}>
                  {article.title || t('studio.untitled', 'Sans titre')}
                </NativeText>
                <NativeBadge label={badge.label} tone={badge.tone} />
              </View>
              {article.published && article.hasUnpublishedChanges ? (
                <NativeBadge
                  label={t('studio.pending_changes_short', 'Modifications en brouillon')}
                  tone="info"
                />
              ) : null}
              <NativeText variant="caption" tone="secondary">
                {scheduled
                  ? t('studio.article_scheduled_for', 'Parution prévue le {date}', {
                      date: formatDate(article.scheduledAt),
                    })
                  : article.updatedAt
                    ? t('studio.article_updated_at', 'Modifié le {date}', {
                        date: formatDate(article.updatedAt),
                      })
                    : t('studio.article_no_date', 'Date inconnue')}
                {article.category?.name ? ` · ${article.category.name}` : ''}
                {typeof article.commentsCount === 'number'
                  ? ` · ${t('studio.article_comments_count', '{count} commentaire(s)', {
                      count: String(article.commentsCount),
                    })}`
                  : ''}
              </NativeText>
              <View style={styles.row}>
                <NativeButton
                  label={t('studio.edit', 'Modifier')}
                  variant="secondary"
                  size="sm"
                  disabled={deletingId === article.id}
                  onPress={() => router.push(`/studio/articles/${article.id}` as Href)}
                />
                <NativeButton
                  label={t('studio.delete', 'Supprimer')}
                  variant="destructive"
                  size="sm"
                  loading={deletingId === article.id}
                  disabled={Boolean(deletingId)}
                  onPress={() => confirmDelete(article)}
                />
              </View>
            </NativeCard>
          );
        })
      )}
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: {
    paddingTop: 115,
    paddingBottom: 64,
    gap: Spacing.md,
  },
  card: { gap: Spacing.sm },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  title: { flex: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    flexWrap: 'wrap',
  },
});

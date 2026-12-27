// =====================================================================
// 📚 Studio mobile — Liste des articles et brouillons (v2 épurée)
// =====================================================================
// Même endpoint que le studio web : GET /v1/articles?publisherId=
// (session JWT, brouillons inclus). Filtres `NativeFilterChip` 1 ligne,
// lignes `NativeEditorialCard variant="compact"`, menu `⋯` natif
// (`Modifier`, `Ouvrir`, `Supprimer` avec confirmation), zéro bouton
// dupliqué « Nouvel article » et zéro `formatDate` local.
// =====================================================================

import type { StudioArticle } from '@qoe/sdk/mobile';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useFocusEffect, router, type Href } from 'expo-router';
import {
  BookOpen,
  CalendarDays,
  Ellipsis,
  ExternalLink,
  FolderTree,
  Images,
  Languages,
  PenLine,
  Trash2,
} from 'lucide-react-native';
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';

import { formatStudioDateTime, formatStudioRelative } from './studio-format';
import { StudioScreenShell } from './studio-shell';
import { CHROME_METRICS } from '@/components/navigation/bottom-chrome-policy';
import {
  NativeDropdownMenu,
  NativeEditorialCard,
  NativeEmptyState,
  NativeErrorState,
  NativeFilterChip,
  NativeGlassSurface,
  NativeLoadingState,
  NativeText,
  Toast,
  useNativeTheme,
  type NativeMenuAction,
} from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useStudioWorkspace } from '@/features/studio/studio-context';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

type FilterKey = 'all' | 'drafts' | 'scheduled' | 'published';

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
  const { palette, scheme } = useNativeTheme();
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

  function articleActions(article: StudioArticle): NativeMenuAction[] {
    const actions: NativeMenuAction[] = [
      {
        id: 'edit',
        title: t('studio.edit', 'Modifier'),
        icon: PenLine,
        sfSymbol: 'pencil',
      },
    ];
    if (article.published && article.slug) {
      actions.push({
        id: 'open',
        title: t('studio.open_article', 'Ouvrir'),
        icon: ExternalLink,
        sfSymbol: 'arrow.up.right.square',
      });
    }
    actions.push({
      id: 'delete',
      title: t('studio.delete', 'Supprimer'),
      icon: Trash2,
      sfSymbol: 'trash',
      destructive: true,
      disabled: Boolean(deletingId),
    });
    return actions;
  }

  function onSelectArticleAction(article: StudioArticle, actionId: string) {
    if (actionId === 'edit') {
      router.push(`/studio/articles/${article.id}` as Href);
    } else if (actionId === 'open' && article.slug) {
      router.push(`/article/${article.slug}` as Href);
    } else if (actionId === 'delete') {
      confirmDelete(article);
    }
  }

  const toolActions: NativeMenuAction[] = useMemo(
    () => [
      {
        id: 'categories',
        title: t('studio.categories_title', 'Catégories'),
        icon: FolderTree,
        sfSymbol: 'folder',
      },
      {
        id: 'agenda',
        title: t('studio.agenda_title', 'Agenda'),
        icon: CalendarDays,
        sfSymbol: 'calendar',
      },
      {
        id: 'assets',
        title: t('studio.assets_title', 'Médiathèque'),
        icon: Images,
        sfSymbol: 'photo.on.rectangle',
      },
      {
        id: 'books',
        title: t('studio.books_title', 'Livres EPUB'),
        icon: BookOpen,
        sfSymbol: 'book',
      },
      {
        id: 'translate',
        title: t('studio.translate_title', 'Traduire'),
        icon: Languages,
        sfSymbol: 'globe',
      },
    ],
    []
  );

  function onSelectToolAction(actionId: string) {
    playHaptic('Light');
    if (actionId === 'categories') router.push('/studio/categories' as Href);
    else if (actionId === 'agenda') router.push('/studio/agenda' as Href);
    else if (actionId === 'assets') router.push('/studio/assets' as Href);
    else if (actionId === 'books') router.push('/studio/books' as Href);
    else if (actionId === 'translate') router.push('/studio/translate' as Href);
  }

  const screen = (children: ReactNode) => (
    <StudioScreenShell
      title={t('studio.articles_title', 'Articles')}
      subtitle={t('studio.articles_subtitle', 'Espace créateur')}
      headerRight={
        <NativeDropdownMenu
          title={t('studio.articles_tools_title', 'Outils éditoriaux')}
          actions={toolActions}
          onSelect={onSelectToolAction}
        >
          <NativeGlassSurface
            tier="chrome"
            interactive
            colorScheme={scheme}
            borderRadius={CHROME_METRICS.buttonRadius}
            containerStyle={styles.headerMoreButton}
            style={styles.headerMoreButton}
          >
            <Ellipsis size={CHROME_METRICS.iconSize - 1} color={palette.text} strokeWidth={2} />
          </NativeGlassSurface>
        </NativeDropdownMenu>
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

  const chips: { key: FilterKey; label: string; count: number }[] = [
    { key: 'all', label: t('studio.filter_all', 'Tous'), count: counts.all },
    { key: 'drafts', label: t('studio.filter_drafts', 'Brouillons'), count: counts.drafts },
    {
      key: 'scheduled',
      label: t('studio.filter_scheduled', 'Programmés'),
      count: counts.scheduled,
    },
    {
      key: 'published',
      label: t('studio.filter_published', 'Publiés'),
      count: counts.published,
    },
  ];

  return screen(
    <>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.chipsScroll}
        contentContainerStyle={styles.chipsRow}
      >
        {chips.map((chip) => (
          <NativeFilterChip
            key={chip.key}
            label={chip.label}
            count={chip.count}
            selected={filter === chip.key}
            tone="monochrome"
            onPress={() => {
              playHaptic('Selection');
              setFilter(chip.key);
            }}
          />
        ))}
      </ScrollView>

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
        <View
          style={[
            styles.listSurface,
            { backgroundColor: palette.background, borderColor: palette.border },
          ]}
        >
          {visible.map((article, index) => {
            const badge = statusInfo(article);
            const dotColor =
              badge.tone === 'success'
                ? palette.success
                : badge.tone === 'warning'
                  ? palette.warning
                  : badge.tone === 'info'
                    ? palette.info
                    : palette.textTertiary;
            const scheduled = isScheduled(article) && article.scheduledAt;
            const dateMeta = scheduled
              ? t('studio.article_scheduled_for', 'Parution prévue le {date}', {
                  date: formatStudioDateTime(article.scheduledAt),
                })
              : article.updatedAt
                ? t('studio.article_updated_at', 'Modifié · {date}', {
                    date: formatStudioRelative(article.updatedAt),
                  })
                : t('studio.article_no_date', 'Date inconnue');

            return (
              <View
                key={article.id}
                style={[
                  index > 0
                    ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.border }
                    : null,
                  deletingId === article.id ? styles.deletingRow : null,
                ]}
              >
                <NativeEditorialCard
                  variant="compact"
                  title={article.title || t('studio.untitled', 'Sans titre')}
                  coverUrl={article.imageUrl}
                  category={article.category?.name}
                  publishedAtLabel={
                    scheduled
                      ? formatStudioRelative(article.scheduledAt)
                      : formatStudioRelative(article.updatedAt)
                  }
                  style={styles.editorialRow}
                  onPress={() => router.push(`/studio/articles/${article.id}` as Href)}
                />
                <View style={styles.metaFooter}>
                  <View style={styles.metaBadges}>
                    <View style={[styles.statusDot, { backgroundColor: dotColor }]} />
                    <NativeText
                      variant="caption"
                      tone="secondary"
                      style={styles.statusLabel}
                      numberOfLines={1}
                    >
                      {badge.label}
                    </NativeText>
                    {article.published && article.hasUnpublishedChanges ? (
                      <NativeText variant="caption" tone="brand" numberOfLines={1}>
                        · {t('studio.pending_changes_short', 'Modifié')}
                      </NativeText>
                    ) : null}
                    <NativeText
                      variant="caption"
                      tone="tertiary"
                      numberOfLines={1}
                      style={styles.flex}
                    >
                      {' · '}
                      {dateMeta}
                      {typeof article.commentsCount === 'number' && article.commentsCount > 0
                        ? ` · ${article.commentsCount}`
                        : ''}
                    </NativeText>
                  </View>

                  <NativeDropdownMenu
                    title={article.title || t('studio.untitled', 'Sans titre')}
                    actions={articleActions(article)}
                    onSelect={(actionId) => onSelectArticleAction(article, actionId)}
                  >
                    <View
                      style={styles.moreButton}
                      accessibilityRole="button"
                      accessibilityLabel={t('studio.article_more_actions', 'Actions de l’article')}
                    >
                      <Ellipsis size={18} color={palette.textTertiary} strokeWidth={2} />
                    </View>
                  </NativeDropdownMenu>
                </View>
              </View>
            );
          })}
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
    minWidth: 0,
  },
  headerMoreButton: {
    width: CHROME_METRICS.buttonSize,
    height: CHROME_METRICS.buttonSize,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipsScroll: {
    marginHorizontal: -Spacing.md,
    flexGrow: 0,
  },
  chipsRow: {
    paddingHorizontal: Spacing.md,
    gap: 8,
  },
  listSurface: {
    marginHorizontal: -Spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  editorialRow: {
    borderBottomWidth: 0,
    paddingBottom: 6,
  },
  metaFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  metaBadges: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    flexShrink: 0,
  },
  statusLabel: {
    fontWeight: '600',
  },
  moreButton: {
    width: 34,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deletingRow: {
    opacity: 0.45,
  },
});

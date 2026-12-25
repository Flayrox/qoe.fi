// =====================================================================
// 🎛️ StudioDashboardScreen — accueil du Studio Créateur (mobile)
// =====================================================================
// Réutilise GET /v1/analytics/dashboard?publisherId=&workspaceType=PERSONAL
// (même contrat que la page d'accueil du studio web). Aucune métrique n'est
// recalculée côté client : les compteurs viennent du serveur.
// =====================================================================

import { useQuery } from '@tanstack/react-query';
import { router, type Href } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { CustomSubHeader } from '@/components/header/CustomSubHeader';
import {
  ActionSheet,
  NativeBadge,
  NativeCard,
  NativeEmptyState,
  NativeErrorState,
  NativeInlineMessage,
  NativeListRow,
  NativeListSection,
  NativeListSeparator,
  NativeLoadingState,
  NativeScreen,
  NativeSelectRow,
  NativeText,
  useNativeTheme,
} from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useStudioWorkspace } from '@/features/studio/studio-context';
import { apiClient } from '@/lib/api';
import { t } from '@/lib/i18n';
import { formatDate, formatDateTime } from '@qoe/formatters';

function formatEuro(cents: number): string {
  const value = Number.isFinite(cents) ? cents / 100 : 0;
  return `${value.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} €`;
}

function formatDay(value?: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return formatDate(date, { day: 'numeric', month: 'short', year: 'numeric' });
}

function StudioShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  const { palette } = useNativeTheme();
  return (
    <View style={{ flex: 1, backgroundColor: palette.background }}>
      <CustomSubHeader title={title} subtitle={subtitle} />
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

function StatCard({ label, value, hint }: { label: string; value: string; hint?: string }) {
  const { palette } = useNativeTheme();
  return (
    <NativeCard padding="md" style={styles.statCard}>
      <NativeText variant="caption" tone="secondary">
        {label}
      </NativeText>
      <NativeText variant="title" color={palette.text}>
        {value}
      </NativeText>
      {hint ? (
        <NativeText variant="caption" tone="tertiary">
          {hint}
        </NativeText>
      ) : null}
    </NativeCard>
  );
}

const SHORTCUTS: { key: string; label: string; description: string; href: Href }[] = [
  {
    key: 'new',
    label: t('studio.shortcut_new_article', 'Écrire un article'),
    description: t('studio.shortcut_new_article_desc', 'Brouillon, programmation ou publication'),
    href: '/studio/articles/new' as Href,
  },
  {
    key: 'articles',
    label: t('studio.shortcut_articles', 'Mes articles'),
    description: t('studio.shortcut_articles_desc', 'Publiés, brouillons et programmés'),
    href: '/studio/articles' as Href,
  },
  {
    key: 'agenda',
    label: t('studio.agenda_title', 'Agenda'),
    description: t('studio.shortcut_agenda_desc', 'Programmation, idées et échéances'),
    href: '/studio/agenda' as Href,
  },
  {
    key: 'comments',
    label: t('studio.comments_title', 'Commentaires'),
    description: t('studio.shortcut_comments_desc', 'Modération par article'),
    href: '/studio/comments' as Href,
  },
  {
    key: 'audience',
    label: t('studio.audience_title', 'Abonnés & newsletters'),
    description: t('studio.shortcut_audience_desc', 'Abonnés, numéros et clics'),
    href: '/studio/audience' as Href,
  },
  {
    key: 'revenue',
    label: t('studio.revenue_title', 'Revenus & versements'),
    description: t('studio.shortcut_revenue_desc', 'Gains, Stripe Connect et formules'),
    href: '/studio/revenue' as Href,
  },
  {
    key: 'team',
    label: t('studio.shortcut_team', 'Équipe, clés & audit'),
    description: t(
      'studio.shortcut_team_desc',
      'Membres, invitations, clés API et journal d’activité'
    ),
    href: '/studio/media-admin' as Href,
  },
  {
    key: 'media',
    label: t('studio.media_title', 'Médias'),
    description: t('studio.shortcut_media_desc', 'Médiathèque et envois d’images'),
    href: '/studio/media' as Href,
  },
  {
    key: 'categories',
    label: t('studio.categories_title', 'Catégories'),
    description: t('studio.shortcut_categories_desc', 'Créer et organiser les catégories'),
    href: '/studio/categories' as Href,
  },
  {
    key: 'media-create',
    label: t('studio.shortcut_media_create', 'Créer un média'),
    description: t('studio.shortcut_media_create_desc', 'Nouvelle publication média et réglages'),
    href: '/studio/media-create' as Href,
  },
  {
    key: 'settings',
    label: t('studio.settings_title', 'Réglages'),
    description: t('studio.shortcut_settings_desc', 'Profil, navigation, réseaux et domaine'),
    href: '/studio/settings' as Href,
  },
];

function DashboardContent({
  publisherId,
  workspaceType,
}: {
  publisherId: string;
  workspaceType: 'PERSONAL' | 'MEDIA';
}) {
  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: ['studio', 'dashboard', publisherId, workspaceType],
    queryFn: async () => {
      const res = await apiClient.getAnalyticsDashboard(publisherId, workspaceType);
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
  });

  if (isPending) {
    return (
      <NativeLoadingState label={t('studio.dashboard_loading', 'Chargement du tableau de bord…')} />
    );
  }

  if (isError || !data) {
    return (
      <NativeErrorState
        message={
          error instanceof Error
            ? error.message
            : t('studio.dashboard_error', 'Impossible de charger le tableau de bord.')
        }
        onRetry={() => void refetch()}
        retryLabel={t('studio.retry', 'Réessayer')}
      />
    );
  }

  const recent = data.recentArticles ?? [];
  const drafts = data.draftArticles ?? [];
  const scheduledArticles = data.scheduledArticles ?? [];
  const scheduledThoughts = data.scheduledThoughts ?? [];
  const latest = data.latestPublishedArticle;

  return (
    <>
      <View style={styles.statGrid}>
        <StatCard
          label={t('studio.stat_published', 'Articles publiés')}
          value={String(data.publishedCount ?? 0)}
        />
        <StatCard
          label={t('studio.stat_subscribers', 'Abonnés')}
          value={String(data.subscribersCount ?? 0)}
          hint={t('studio.stat_premium_hint', '{count} payants', {
            count: String(data.premiumSubscribersCount ?? 0),
          })}
        />
        <StatCard
          label={t('studio.stat_premium', 'Abonnés payants')}
          value={String(data.premiumSubscribersCount ?? 0)}
        />
        <StatCard
          label={t('studio.stat_mrr', 'Volume abonnés (LTV)')}
          value={formatEuro(data.mrrCents ?? 0)}
        />
        <StatCard
          label={t('studio.stat_pageviews', 'Pages vues (30 j)')}
          value={String(data.pageviews30d ?? 0)}
        />
        <StatCard
          label={t('studio.stat_visitors', 'Visiteurs (30 j)')}
          value={String(data.visitors30d ?? 0)}
        />
      </View>

      <NativeListSection title={t('studio.shortcuts_title', 'Raccourcis')}>
        {SHORTCUTS.map((shortcut, index) => (
          <View key={shortcut.key}>
            <NativeListRow
              label={shortcut.label}
              description={shortcut.description}
              onPress={() => router.push(shortcut.href)}
              accessibilityLabel={shortcut.label}
            />
            {index < SHORTCUTS.length - 1 ? <NativeListSeparator /> : null}
          </View>
        ))}
      </NativeListSection>

      {latest ? (
        <NativeCard variant="elevated" padding="lg">
          <NativeText variant="caption" tone="secondary">
            {t('studio.latest_title', 'Dernier article publié')}
          </NativeText>
          <NativeText variant="heading" style={styles.cardTitle}>
            {latest.title}
          </NativeText>
          <NativeText variant="footnote" tone="secondary">
            {[
              latest.categoryName,
              t('studio.latest_reading_time', '{minutes} min de lecture', {
                minutes: String(latest.readingTime),
              }),
              t('studio.latest_bookmarks', '{count} signets', {
                count: String(latest._count?.bookmarks ?? 0),
              }),
              t('studio.latest_highlights', '{count} surlignages', {
                count: String(latest._count?.highlights ?? 0),
              }),
            ]
              .filter(Boolean)
              .join(' · ')}
          </NativeText>
        </NativeCard>
      ) : null}

      <NativeListSection
        title={t('studio.recent_title', 'Publications récentes')}
        footnote={
          recent.length === 0
            ? t('studio.recent_empty', 'Aucun article pour le moment.')
            : undefined
        }
      >
        {recent.map((article, index) => (
          <View key={article.id}>
            <NativeListRow
              label={article.title}
              description={[
                article.categoryName,
                t('studio.updated_on', 'Modifié le {date}', {
                  date: formatDay(article.updatedAt),
                }),
              ]
                .filter(Boolean)
                .join(' · ')}
              right={
                <NativeBadge
                  label={
                    article.published
                      ? t('studio.status_published', 'Publié')
                      : t('studio.status_draft', 'Brouillon')
                  }
                  tone={article.published ? 'success' : 'neutral'}
                />
              }
              onPress={() =>
                router.push({
                  pathname: '/studio/articles/[id]',
                  params: { id: article.id },
                } as Href)
              }
              accessibilityLabel={article.title}
            />
            {index < recent.length - 1 ? <NativeListSeparator /> : null}
          </View>
        ))}
      </NativeListSection>

      <NativeListSection
        title={t('studio.drafts_title', 'Brouillons')}
        footnote={drafts.length === 0 ? t('studio.drafts_empty', 'Aucun brouillon.') : undefined}
      >
        {drafts.map((article, index) => (
          <View key={article.id}>
            <NativeListRow
              label={article.title}
              description={t('studio.updated_on', 'Modifié le {date}', {
                date: formatDay(article.updatedAt),
              })}
              right={<NativeBadge label={t('studio.status_draft', 'Brouillon')} tone="warning" />}
              onPress={() =>
                router.push({
                  pathname: '/studio/articles/[id]',
                  params: { id: article.id },
                } as Href)
              }
              accessibilityLabel={article.title}
            />
            {index < drafts.length - 1 ? <NativeListSeparator /> : null}
          </View>
        ))}
      </NativeListSection>

      <NativeListSection
        title={t('studio.scheduled_title', 'Programmés')}
        footnote={
          scheduledArticles.length === 0 && scheduledThoughts.length === 0
            ? t('studio.scheduled_empty', 'Rien de programmé.')
            : undefined
        }
      >
        {scheduledArticles.map((article, index) => (
          <View key={`article-${article.id}`}>
            <NativeListRow
              label={article.title}
              description={formatDateTime(article.scheduledAt)}
              right={<NativeBadge label={t('studio.kind_article', 'Article')} tone="info" />}
              onPress={() =>
                router.push({
                  pathname: '/studio/articles/[id]',
                  params: { id: article.id },
                } as Href)
              }
              accessibilityLabel={article.title}
            />
            {index < scheduledArticles.length - 1 || scheduledThoughts.length > 0 ? (
              <NativeListSeparator />
            ) : null}
          </View>
        ))}
        {scheduledThoughts.map((thought, index) => (
          <View key={`thought-${thought.id}`}>
            <NativeListRow
              label={thought.content}
              description={formatDateTime(thought.scheduledAt)}
              right={<NativeBadge label={t('studio.kind_thought', 'Pensée')} tone="neutral" />}
              accessibilityLabel={thought.content}
            />
            {index < scheduledThoughts.length - 1 ? <NativeListSeparator /> : null}
          </View>
        ))}
      </NativeListSection>
    </>
  );
}

export function StudioDashboardScreen() {
  const { palette } = useNativeTheme();
  const {
    me,
    publisherId,
    workspaceType,
    workspaces,
    selectedWorkspace,
    selectWorkspace,
    isCreator,
    isLoading,
    refetch,
  } = useStudioWorkspace();
  const [workspaceOpen, setWorkspaceOpen] = useState(false);

  return (
    <StudioShell
      title={t('studio.title', 'Studio Créateur')}
      subtitle={me?.name ?? t('studio.subtitle', 'Tableau de bord')}
    >
      {workspaces.length > 0 ? (
        <NativeListSection title={t('studio.workspace_title', 'Espace de travail')}>
          <NativeSelectRow
            label={t('studio.workspace_label', 'Publication')}
            description={
              selectedWorkspace?.type === 'MEDIA'
                ? t('studio.workspace_media', 'Média · {role}', {
                    role: selectedWorkspace.role ?? '—',
                  })
                : t('studio.workspace_personal', 'Profil personnel')
            }
            valueLabel={
              selectedWorkspace?.name ||
              selectedWorkspace?.slug ||
              t('studio.workspace_default', 'Ma publication')
            }
            onPress={() => setWorkspaceOpen(true)}
            disabled={workspaces.length <= 1}
          />
        </NativeListSection>
      ) : null}
      <ActionSheet
        visible={workspaceOpen}
        title={t('studio.workspace_title', 'Espace de travail')}
        onClose={() => setWorkspaceOpen(false)}
        groups={[
          {
            items: workspaces.map((workspace) => ({
              key: workspace.id,
              label:
                (workspace.name ||
                  workspace.slug ||
                  t('studio.workspace_default', 'Ma publication')) +
                (workspace.type === 'MEDIA'
                  ? ` · ${workspace.role ?? t('studio.workspace_media_short', 'Média')}`
                  : ''),
              icon: { ios: 'building.2', android: 'business', web: 'business' } as const,
              onPress: () => {
                selectWorkspace(workspace.id);
                setWorkspaceOpen(false);
              },
            })),
          },
        ]}
      />
      <NativeListSection title={t('studio.overview_title', 'Vue d’ensemble')}>
        {isLoading ? (
          <View style={{ paddingVertical: Spacing.lg }}>
            <NativeLoadingState label={t('studio.loading', 'Chargement du studio…')} />
          </View>
        ) : !publisherId ? (
          <NativeEmptyState
            icon={<NativeText color={palette.textSecondary}>◌</NativeText>}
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
      </NativeListSection>

      {publisherId && isCreator ? (
        <DashboardContent publisherId={publisherId} workspaceType={workspaceType} />
      ) : null}

      <NativeInlineMessage
        message={t(
          'studio.footnote',
          'Les vues studio reprennent les endpoints du studio web. Les actions non exposées par l’API restent sur le web.'
        )}
      />
    </StudioShell>
  );
}

const styles = StyleSheet.create({
  statGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  statCard: {
    flexBasis: '47%',
    flexGrow: 1,
    gap: Spacing.xs,
  },
  cardTitle: {
    marginTop: Spacing.xs,
    marginBottom: Spacing.xs,
  },
});

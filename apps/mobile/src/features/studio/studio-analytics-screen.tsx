// =====================================================================
// 📊 StudioAnalyticsScreen — Analytics Créateur (/studio/analytics)
// =====================================================================
// Coquille mince : helpers, composants visuels et styles vivent dans ./analytics/.
// =====================================================================

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, type Href } from 'expo-router';
import {
  ArrowUpRight,
  BarChart3,
  ChevronRight,
  FileText,
  Gauge,
  Globe,
  RefreshCw,
  ShieldAlert,
  Users,
  Wallet,
} from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';

import {
  NativeBadge,
  NativeEmptyState,
  NativeErrorState,
  NativeFilterChip,
  NativeIconButton,
  NativeListRow,
  NativeListSection,
  NativeListSeparator,
  NativeLoadingState,
  NativeStickyTabs,
  NativeText,
  useNativeTheme,
} from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useStudioWorkspace } from '@/features/studio/studio-context';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';
import type { AnalyticsPeriod, ArticleReadingStats } from '@qoe/sdk/mobile';

import {
  DailyTrendChart,
  KpiTile,
  ProvenanceBars,
  ReadingQualityBar,
  SectionCard,
  TopContentRow,
} from './analytics/analytics-components';
import {
  ANALYTICS_WINDOWS,
  computeAudienceBreakdown,
  computeBreakdownRows,
  computeReadingQuality,
  formatDurationCompact,
  formatPercentLocalized,
  sourceDisplayLabel,
  type AnalyticsTabKey,
  type AnalyticsWindow,
} from './analytics/analytics-helpers';
import { styles } from './analytics/analytics-styles';
import { formatStudioCount, formatStudioCurrency } from './studio-format';
import { resolveMediaPermissions } from './studio-nav';
import { StudioScreenShell } from './studio-shell';

export {
  ANALYTICS_WINDOWS,
  buildDailySeriesBars,
  computeAudienceBreakdown,
  computeBarWidthPercent,
  computeBreakdownRows,
  computeReadingQuality,
  formatDurationCompact,
  formatPercentLocalized,
  normalizeAnalyticsPeriod,
  normalizePercent,
  type AnalyticsTabKey,
  type AnalyticsWindow,
  type AudienceBreakdown,
  type BreakdownRow,
  type DailySeriesBar,
  type ReadingQualitySummary,
} from './analytics/analytics-helpers';

const TOP_CONTENT_LIMIT = 25;
const READING_QUALITY_SAMPLE_LIMIT = 8;

export function StudioAnalyticsScreen() {
  const { palette } = useNativeTheme();
  const queryClient = useQueryClient();
  const {
    publisherId,
    workspaceType,
    selectedWorkspace,
    hideFinancials,
    isLoading: workspaceLoading,
    isError: workspaceError,
    refetch: refetchWorkspace,
  } = useStudioWorkspace();

  const [period, setPeriod] = useState<AnalyticsWindow>('30d');
  const [activeTab, setActiveTab] = useState<AnalyticsTabKey>('overview');

  const canViewAnalytics = useMemo(() => {
    if (workspaceType !== 'MEDIA') return true;
    const role = selectedWorkspace?.role;
    if (!role) return false;
    return resolveMediaPermissions(role).includes('media:view_analytics');
  }, [workspaceType, selectedWorkspace?.role]);

  const queryEnabled = Boolean(publisherId) && canViewAnalytics;
  const apiPeriod: AnalyticsPeriod = period;

  const creatorQuery = useQuery({
    queryKey: ['studio', 'analytics', 'creator', publisherId, apiPeriod],
    enabled: queryEnabled,
    staleTime: 60_000,
    queryFn: async () => {
      if (!publisherId) throw new Error('publisherId requis');
      const res = await apiClient.getCreatorAnalytics(publisherId, { period: apiPeriod });
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
  });

  const provenanceQuery = useQuery({
    queryKey: ['studio', 'analytics', 'provenance', publisherId, apiPeriod],
    enabled: queryEnabled,
    staleTime: 60_000,
    queryFn: async () => {
      if (!publisherId) throw new Error('publisherId requis');
      const res = await apiClient.getAnalyticsProvenance(publisherId, { period: apiPeriod });
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
  });

  const topContentQuery = useQuery({
    queryKey: ['studio', 'analytics', 'top-content', publisherId],
    enabled: queryEnabled,
    staleTime: 60_000,
    queryFn: async () => {
      if (!publisherId) throw new Error('publisherId requis');
      const res = await apiClient.getAnalyticsTopContent(publisherId, {
        limit: TOP_CONTENT_LIMIT,
      });
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
  });

  const audienceQuery = useQuery({
    queryKey: ['studio', 'analytics', 'audience', publisherId],
    enabled: queryEnabled,
    staleTime: 60_000,
    queryFn: async () => {
      if (!publisherId) throw new Error('publisherId requis');
      const res = await apiClient.getAnalyticsAudience(publisherId);
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
  });

  const financialQuery = useQuery({
    queryKey: ['studio', 'analytics', 'financial', publisherId],
    enabled: queryEnabled,
    staleTime: 60_000,
    queryFn: async () => {
      if (!publisherId) throw new Error('publisherId requis');
      const res = await apiClient.getAnalyticsFinancial(publisherId);
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
  });

  const sampleArticleIds = useMemo(
    () => (topContentQuery.data ?? []).slice(0, READING_QUALITY_SAMPLE_LIMIT).map((i) => i.id),
    [topContentQuery.data]
  );

  // Échantillon réel des sessions d'articles phares pour alimenter qualité
  // `deep/skim/bounce`, taux de complétion et signets (sans inventer de chiffres).
  const qualitySampleQuery = useQuery({
    queryKey: [
      'studio',
      'analytics',
      'quality-sample',
      publisherId,
      apiPeriod,
      sampleArticleIds.join(','),
    ],
    enabled: queryEnabled && sampleArticleIds.length > 0,
    staleTime: 120_000,
    queryFn: async () => {
      const results = await Promise.all(
        sampleArticleIds.map(async (articleId) => {
          const res = await apiClient.getArticleReadingSessions(articleId, { period: apiPeriod });
          return res.ok ? res.data : null;
        })
      );
      const byArticleId: Record<string, ArticleReadingStats> = {};
      for (const entry of results) {
        if (entry) byArticleId[entry.articleId] = entry;
      }
      return byArticleId;
    },
  });

  const readingQuality = useMemo(() => {
    const map = qualitySampleQuery.data ?? {};
    const rates = Object.values(map).map((item) => item.completionRate);
    return computeReadingQuality(rates);
  }, [qualitySampleQuery.data]);

  const sourceRows = useMemo(() => {
    const raw = provenanceQuery.data?.bySource?.length
      ? provenanceQuery.data.bySource
      : (creatorQuery.data?.provenance?.bySource ?? []);
    return computeBreakdownRows(raw, 6);
  }, [provenanceQuery.data, creatorQuery.data]);

  const hostnameRows = useMemo(() => {
    const raw = provenanceQuery.data?.byHostname?.length
      ? provenanceQuery.data.byHostname
      : (creatorQuery.data?.provenance?.byHostname ?? []);
    return computeBreakdownRows(raw, 6);
  }, [provenanceQuery.data, creatorQuery.data]);

  const audienceStats = useMemo(() => {
    const total = audienceQuery.data?.total ?? 0;
    const active = audienceQuery.data?.active ?? 0;
    const premium = audienceQuery.data?.premium ?? financialQuery.data?.activeSubscribersCount ?? 0;
    return computeAudienceBreakdown(total, active, premium);
  }, [audienceQuery.data, financialQuery.data]);

  const isRefreshing =
    creatorQuery.isFetching ||
    provenanceQuery.isFetching ||
    topContentQuery.isFetching ||
    audienceQuery.isFetching ||
    financialQuery.isFetching;

  const handleRefresh = () => {
    if (!publisherId) return;
    playHaptic('Light');
    void queryClient.invalidateQueries({ queryKey: ['studio', 'analytics'] });
  };

  const tabs = useMemo(
    () => [
      {
        key: 'overview' as const,
        label: t('studio.analytics_tab_overview', 'Aperçu'),
      },
      {
        key: 'content' as const,
        label: t('studio.analytics_tab_content', 'Contenus'),
        badge: topContentQuery.data?.length || undefined,
      },
      {
        key: 'audience' as const,
        label: t('studio.analytics_tab_audience', 'Audience & Revenus'),
      },
    ],
    [topContentQuery.data?.length]
  );

  const renderHeaderRight = () =>
    queryEnabled ? (
      <NativeIconButton
        icon={<RefreshCw size={18} color={palette.text} strokeWidth={2} />}
        onPress={handleRefresh}
        disabled={isRefreshing}
        variant="glass"
        accessibilityLabel={t('common.refresh', 'Actualiser')}
      />
    ) : undefined;

  if (workspaceLoading) {
    return (
      <StudioScreenShell
        title={t('studio.analytics_title', 'Analytics')}
        useWorkspacePill
        backTo="/studio"
      >
        <NativeLoadingState label={t('common.loading', 'Chargement…')} />
      </StudioScreenShell>
    );
  }

  if (workspaceError || !publisherId) {
    return (
      <StudioScreenShell
        title={t('studio.analytics_title', 'Analytics')}
        useWorkspacePill
        backTo="/studio"
      >
        <NativeErrorState
          message={t(
            'studio.analytics_workspace_error',
            'Impossible de charger l’espace de publication.'
          )}
          onRetry={refetchWorkspace}
          retryLabel={t('common.retry', 'Réessayer')}
        />
      </StudioScreenShell>
    );
  }

  if (!canViewAnalytics) {
    return (
      <StudioScreenShell
        title={t('studio.analytics_title', 'Analytics')}
        useWorkspacePill
        backTo="/studio"
      >
        <NativeEmptyState
          icon={<ShieldAlert size={26} color={palette.warning} strokeWidth={1.9} />}
          title={t('studio.analytics_restricted_title', 'Accès restreint')}
          message={t(
            'studio.analytics_restricted_message',
            'Votre rôle dans cette publication ne permet pas de consulter les statistiques. Demandez un rôle Éditeur ou Administrateur.'
          )}
          action={{
            label: t('studio.analytics_back_hub', 'Retour au Hub Créateur'),
            onPress: () => router.replace('/studio' as Href),
            variant: 'secondary',
          }}
        />
      </StudioScreenShell>
    );
  }

  const creatorData = creatorQuery.data;
  const financialData = financialQuery.data;
  const topContent = topContentQuery.data ?? [];
  const primaryError = creatorQuery.error ?? provenanceQuery.error;

  return (
    <StudioScreenShell
      title={t('studio.analytics_title', 'Analytics')}
      useWorkspacePill
      backTo="/studio"
      headerRight={renderHeaderRight()}
      contentContainerStyle={{ gap: Spacing.md }}
    >
      {/* Sélecteur de période */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.periodRow}
      >
        {ANALYTICS_WINDOWS.map((win) => (
          <NativeFilterChip
            key={win.key}
            label={t(win.labelKey, win.fallback)}
            selected={period === win.key}
            tone="monochrome"
            onPress={() => {
              if (win.key === period) return;
              playHaptic('Selection');
              setPeriod(win.key);
            }}
          />
        ))}
      </ScrollView>

      {/* Onglets unifiés */}
      <NativeStickyTabs
        items={tabs}
        value={activeTab}
        onChange={(next) => {
          playHaptic('Selection');
          setActiveTab(next);
        }}
        tone="brand"
        scrollable={false}
      />

      {/* Onglet 1 : Aperçu */}
      {activeTab === 'overview' ? (
        creatorQuery.isPending && !creatorData ? (
          <NativeLoadingState label={t('studio.analytics_loading', 'Calcul des statistiques…')} />
        ) : primaryError && !creatorData ? (
          <NativeErrorState
            message={
              primaryError instanceof Error
                ? primaryError.message
                : t('studio.analytics_load_error', 'Impossible de charger les analytics.')
            }
            onRetry={handleRefresh}
            retryLabel={t('common.retry', 'Réessayer')}
          />
        ) : (
          <View style={styles.tabBody}>
            <View style={[styles.kpiGrid, { borderColor: palette.border }]}>
              <KpiTile
                label={t('studio.analytics_kpi_views', 'Lectures')}
                value={formatStudioCount(creatorData?.totalViews ?? 0)}
                hint={t('studio.analytics_kpi_articles_count', '{count} articles suivis', {
                  count: formatStudioCount(creatorData?.articleIds?.length ?? 0),
                })}
                accent={palette.primary}
              />
              <KpiTile
                label={t('studio.analytics_kpi_dwell', 'Temps moyen')}
                value={formatDurationCompact(creatorData?.avgDwellSeconds ?? 0)}
                hint={t('studio.analytics_kpi_dwell_hint', 'par session')}
              />
              <KpiTile
                label={t('studio.analytics_kpi_deep', 'Lecture profonde')}
                value={
                  readingQuality.sampleCount > 0 ? formatPercentLocalized(readingQuality.deep) : '—'
                }
                hint={
                  readingQuality.sampleCount > 0
                    ? t('studio.analytics_kpi_avg_completion', 'Moy. {pct}', {
                        pct: formatPercentLocalized(readingQuality.avgCompletionPercent),
                      })
                    : t('studio.analytics_kpi_no_sample', 'aucune mesure')
                }
                accent={readingQuality.sampleCount > 0 ? palette.success : undefined}
              />
              <KpiTile
                label={t('studio.analytics_kpi_active_subs', 'Abonnés actifs')}
                value={formatStudioCount(audienceStats.active)}
                hint={t('studio.analytics_kpi_total_subs', 'sur {count}', {
                  count: formatStudioCount(audienceStats.total),
                })}
              />
            </View>

            <SectionCard
              title={t('studio.analytics_trend_title', 'Évolution des lectures')}
              subtitle={t(
                'studio.analytics_trend_subtitle',
                'Sessions quotidiennes sur la période sélectionnée'
              )}
              icon={<BarChart3 size={17} color={palette.primary} strokeWidth={2} />}
            >
              <DailyTrendChart points={creatorData?.dailySeries ?? []} />
            </SectionCard>

            <SectionCard
              title={t('studio.analytics_quality_title', 'Qualité de lecture')}
              subtitle={
                readingQuality.sampleCount > 0
                  ? t(
                      'studio.analytics_quality_subtitle',
                      'Mesurée sur vos {count} articles les plus lus',
                      { count: readingQuality.sampleCount }
                    )
                  : t(
                      'studio.analytics_quality_subtitle_empty',
                      'Basée sur le taux de complétion réel des sessions'
                    )
              }
              icon={<Gauge size={17} color={palette.success} strokeWidth={2} />}
            >
              <ReadingQualityBar summary={readingQuality} />
            </SectionCard>

            <SectionCard
              title={t('studio.analytics_sources_title', 'Sources de trafic')}
              subtitle={t(
                'studio.analytics_sources_subtitle',
                'Répartition des lecteurs par canal d’acquisition'
              )}
              icon={<Globe size={17} color={palette.info} strokeWidth={2} />}
            >
              <ProvenanceBars
                rows={sourceRows}
                formatKey={sourceDisplayLabel}
                emptyLabel={t(
                  'studio.analytics_sources_empty',
                  'Aucune provenance enregistrée sur cette période.'
                )}
              />
            </SectionCard>

            {hostnameRows.length > 0 ? (
              <SectionCard
                title={t('studio.analytics_domains_title', 'Domaines référents')}
                subtitle={t('studio.analytics_domains_subtitle', 'Principales origines web')}
                icon={<ArrowUpRight size={17} color={palette.textSecondary} strokeWidth={2} />}
              >
                <ProvenanceBars
                  rows={hostnameRows}
                  emptyLabel={t(
                    'studio.analytics_domains_empty',
                    'Aucun domaine référent enregistré.'
                  )}
                />
              </SectionCard>
            ) : null}
          </View>
        )
      ) : null}

      {/* Onglet 2 : Contenus */}
      {activeTab === 'content' ? (
        topContentQuery.isPending && topContent.length === 0 ? (
          <NativeLoadingState label={t('common.loading', 'Chargement…')} />
        ) : topContentQuery.isError && topContent.length === 0 ? (
          <NativeErrorState
            message={
              topContentQuery.error instanceof Error
                ? topContentQuery.error.message
                : t(
                    'studio.analytics_content_error',
                    'Impossible de charger les meilleurs contenus.'
                  )
            }
            onRetry={handleRefresh}
            retryLabel={t('common.retry', 'Réessayer')}
          />
        ) : topContent.length === 0 ? (
          <NativeEmptyState
            icon={<FileText size={26} color={palette.primary} strokeWidth={1.9} />}
            title={t('studio.analytics_content_empty_title', 'Aucun article publié')}
            message={t(
              'studio.analytics_content_empty_message',
              'Publiez un premier article pour suivre ses lectures, sa complétion et ses signets.'
            )}
            action={{
              label: t('studio.new_article', 'Écrire un article'),
              onPress: () => router.push('/studio/articles/new' as Href),
              variant: 'primary',
            }}
          />
        ) : (
          <View style={[styles.contentListCard, { borderColor: palette.border }]}>
            {topContent.map((item, index) => (
              <TopContentRow
                key={item.id}
                rank={index + 1}
                item={item}
                stats={qualitySampleQuery.data?.[item.id]}
                showDivider={index < topContent.length - 1}
              />
            ))}
          </View>
        )
      ) : null}

      {/* Onglet 3 : Audience & Revenus */}
      {activeTab === 'audience' ? (
        (audienceQuery.isPending || financialQuery.isPending) &&
        !audienceQuery.data &&
        !financialData ? (
          <NativeLoadingState label={t('common.loading', 'Chargement…')} />
        ) : audienceQuery.isError && financialQuery.isError ? (
          <NativeErrorState
            message={t(
              'studio.analytics_audience_error',
              'Impossible de charger la synthèse audience et revenus.'
            )}
            onRetry={handleRefresh}
            retryLabel={t('common.retry', 'Réessayer')}
          />
        ) : (
          <View style={styles.tabBody}>
            <SectionCard
              title={t('studio.analytics_audience_split_title', 'Répartition des abonnés')}
              subtitle={t(
                'studio.analytics_audience_split_subtitle',
                '{active} actifs sur {total} abonnés ({rate})',
                {
                  active: formatStudioCount(audienceStats.active),
                  total: formatStudioCount(audienceStats.total),
                  rate: formatPercentLocalized(audienceStats.activeRatePercent),
                }
              )}
              icon={<Users size={17} color={palette.primary} strokeWidth={2} />}
            >
              {audienceStats.total === 0 ? (
                <NativeText variant="footnote" tone="secondary">
                  {t(
                    'studio.analytics_audience_empty',
                    'Aucun abonné pour le moment. Partagez vos articles pour faire grandir votre lectorat.'
                  )}
                </NativeText>
              ) : (
                <View style={styles.qualityWrap}>
                  <View style={[styles.stackedBar, { backgroundColor: palette.surfaceElevated }]}>
                    {audienceStats.premiumSharePercent > 0 ? (
                      <View
                        style={[
                          styles.stackedSegment,
                          {
                            width: `${audienceStats.premiumSharePercent}%`,
                            backgroundColor: palette.primary,
                          },
                        ]}
                      />
                    ) : null}
                    {audienceStats.freeSharePercent > 0 ? (
                      <View
                        style={[
                          styles.stackedSegment,
                          {
                            width: `${audienceStats.freeSharePercent}%`,
                            backgroundColor: palette.info,
                          },
                        ]}
                      />
                    ) : null}
                  </View>

                  <View style={styles.legendGrid}>
                    <View style={styles.legendItem}>
                      <View style={[styles.legendDot, { backgroundColor: palette.primary }]} />
                      <NativeText variant="caption" tone="secondary">
                        {t('studio.analytics_subs_paid', 'Payants')}
                      </NativeText>
                      <NativeText variant="footnoteStrong" tabularNums>
                        {formatStudioCount(audienceStats.premium)}
                      </NativeText>
                    </View>
                    <View style={styles.legendItem}>
                      <View style={[styles.legendDot, { backgroundColor: palette.info }]} />
                      <NativeText variant="caption" tone="secondary">
                        {t('studio.analytics_subs_free', 'Gratuits')}
                      </NativeText>
                      <NativeText variant="footnoteStrong" tabularNums>
                        {formatStudioCount(audienceStats.free)}
                      </NativeText>
                    </View>
                    <View style={styles.legendItem}>
                      <NativeBadge
                        label={formatPercentLocalized(
                          financialData?.conversionRatePercent ?? audienceStats.premiumSharePercent
                        )}
                        tone="brand"
                      />
                      <NativeText variant="micro" tone="tertiary">
                        {t('studio.analytics_conversion_short', 'Conversion')}
                      </NativeText>
                    </View>
                  </View>
                </View>
              )}
            </SectionCard>

            <View style={[styles.kpiGrid, { borderColor: palette.border }]}>
              <KpiTile
                label={t('studio.analytics_kpi_mrr', 'MRR')}
                value={
                  hideFinancials ? '••• €' : formatStudioCurrency(financialData?.mrrCents ?? 0)
                }
                hint={t('studio.analytics_kpi_mrr_hint', 'revenu mensuel')}
                accent={palette.primary}
              />
              <KpiTile
                label={t('studio.analytics_kpi_arr', 'ARR')}
                value={
                  hideFinancials ? '••• €' : formatStudioCurrency(financialData?.arrCents ?? 0)
                }
                hint={t('studio.analytics_kpi_arr_hint', 'annualisé')}
              />
              <KpiTile
                label={t('studio.analytics_kpi_gross', 'Volume brut')}
                value={
                  hideFinancials
                    ? '••• €'
                    : formatStudioCurrency(financialData?.grossVolumeCents ?? 0)
                }
                hint={t('studio.analytics_kpi_gross_hint', 'cumulé')}
              />
              <KpiTile
                label={t('studio.analytics_kpi_conversion', 'Taux de conversion')}
                value={formatPercentLocalized(financialData?.conversionRatePercent ?? 0)}
                hint={t('studio.analytics_kpi_paid_count', '{count} payants', {
                  count: formatStudioCount(
                    financialData?.activeSubscribersCount ?? audienceStats.premium
                  ),
                })}
                accent={palette.success}
              />
            </View>

            <NativeListSection title={t('studio.analytics_shortcuts', 'Gestion détaillée')}>
              <NativeListRow
                leading={
                  <View style={[styles.rowIconWrap, { backgroundColor: palette.primarySoft }]}>
                    <Users size={17} color={palette.primary} strokeWidth={2} />
                  </View>
                }
                label={t('studio.analytics_manage_audience', 'Gérer les abonnés')}
                description={t(
                  'studio.analytics_manage_audience_desc',
                  'Liste complète, recherche et export de l’audience'
                )}
                right={<ChevronRight size={17} color={palette.textTertiary} strokeWidth={2} />}
                onPress={() => {
                  playHaptic('Light');
                  router.push('/studio/audience' as Href);
                }}
              />
              <NativeListSeparator />
              <NativeListRow
                leading={
                  <View style={[styles.rowIconWrap, { backgroundColor: palette.primarySoft }]}>
                    <Wallet size={17} color={palette.primary} strokeWidth={2} />
                  </View>
                }
                label={t('studio.analytics_manage_revenue', 'Revenus & formules')}
                description={t(
                  'studio.analytics_manage_revenue_desc',
                  'Versements Stripe et paliers d’abonnement'
                )}
                right={<ChevronRight size={17} color={palette.textTertiary} strokeWidth={2} />}
                onPress={() => {
                  playHaptic('Light');
                  router.push('/studio/revenue' as Href);
                }}
              />
            </NativeListSection>
          </View>
        )
      ) : null}
    </StudioScreenShell>
  );
}

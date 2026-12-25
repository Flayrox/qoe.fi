// =====================================================================
// 📈 StudioArticleAnalyticsScreen — Détail article (`/studio/analytics/[id]`)
// =====================================================================
// Détail réel issu de `GET /v1/analytics/reading-sessions` +
// `GET /v1/articles/{id}` : lectures, temps de lecture estimé, profondeur
// de lecture, répartition deep/skim/bounce en barres visuelles, interactions,
// provenance et boutons rapides `Ouvrir l’article` & `Modifier`.
// =====================================================================

import { useQuery } from '@tanstack/react-query';
import { router, type Href } from 'expo-router';
import {
  BarChart3,
  Bookmark,
  ExternalLink,
  Gauge,
  Globe,
  Heart,
  Highlighter,
  MessageSquare,
  PenLine,
  RefreshCw,
  Repeat2,
  ShieldAlert,
} from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import {
  ANALYTICS_WINDOWS,
  buildDailySeriesBars,
  computeBreakdownRows,
  formatPercentLocalized,
  normalizePercent,
  type AnalyticsWindow,
  type BreakdownRow,
} from './studio-analytics-screen';
import { formatStudioCount, formatStudioDay, getActiveLocale } from './studio-format';
import { resolveMediaPermissions } from './studio-nav';
import { StudioScreenShell } from './studio-shell';
import {
  NATIVE_RADII,
  NativeBadge,
  NativeButton,
  NativeEmptyState,
  NativeErrorState,
  NativeFilterChip,
  NativeIconButton,
  NativeLoadingState,
  NativeText,
  useNativeTheme,
} from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useStudioWorkspace } from '@/features/studio/studio-context';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

export interface ArticleQualityBreakdown {
  bucket: 'deep' | 'skim' | 'bounce' | 'empty';
  completionPercent: number;
  deepPercent: number;
  skimPercent: number;
  bouncePercent: number;
}

/**
 * Traduit le taux de complétion réel d'un article (`0..1` ou `0..100`) en
 * indicateur de profondeur et barre de progression segmentée.
 */
export function buildSingleArticleQuality(
  completionRate: number | null | undefined
): ArticleQualityBreakdown {
  const pct = normalizePercent(completionRate);
  if (pct <= 0) {
    return {
      bucket: 'empty',
      completionPercent: 0,
      deepPercent: 0,
      skimPercent: 0,
      bouncePercent: 0,
    };
  }
  const bucket = pct >= 75 ? 'deep' : pct >= 50 ? 'skim' : 'bounce';
  return {
    bucket,
    completionPercent: pct,
    deepPercent: bucket === 'deep' ? pct : 0,
    skimPercent: bucket === 'skim' ? pct : 0,
    bouncePercent: bucket === 'bounce' ? pct : 0,
  };
}

function sourceDisplayLabel(rawKey: string): string {
  const normalized = rawKey.trim().toLowerCase();
  if (!normalized || normalized === 'direct' || normalized === 'none') {
    return t('studio.analytics_source_direct', 'Accès direct');
  }
  if (normalized === 'organic' || normalized === 'search') {
    return t('studio.analytics_source_search', 'Recherche');
  }
  if (normalized === 'social') {
    return t('studio.analytics_source_social', 'Réseaux sociaux');
  }
  if (normalized === 'newsletter' || normalized === 'email') {
    return t('studio.analytics_source_newsletter', 'Newsletter');
  }
  if (normalized === 'referral') {
    return t('studio.analytics_source_referral', 'Sites référents');
  }
  return rawKey;
}

function formatShortDay(isoDay: string): string {
  if (!isoDay) return '';
  const parsed = new Date(isoDay.length === 10 ? `${isoDay}T12:00:00Z` : isoDay);
  if (Number.isNaN(parsed.getTime())) return isoDay.slice(-5);
  try {
    return new Intl.DateTimeFormat(getActiveLocale(), {
      day: 'numeric',
      month: 'short',
    }).format(parsed);
  } catch {
    return isoDay.slice(5);
  }
}

function MetricTile({
  label,
  value,
  hint,
  accent,
}: {
  label: string;
  value: string;
  hint?: string;
  accent?: string;
}) {
  const { palette } = useNativeTheme();
  return (
    <View
      style={[
        styles.kpiTile,
        { backgroundColor: palette.creatorSurface, borderColor: palette.creatorBorder },
      ]}
    >
      <NativeText variant="caption" tone="secondary" numberOfLines={1}>
        {label}
      </NativeText>
      <NativeText
        variant="title"
        color={accent ?? palette.text}
        tabularNums
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {value}
      </NativeText>
      {hint ? (
        <NativeText variant="micro" tone="tertiary" tabularNums numberOfLines={1}>
          {hint}
        </NativeText>
      ) : null}
    </View>
  );
}

function BreakdownSection({
  title,
  icon,
  rows,
  emptyLabel,
  formatKey,
}: {
  title: string;
  icon: React.ReactNode;
  rows: readonly BreakdownRow[];
  emptyLabel: string;
  formatKey?: (key: string) => string;
}) {
  const { palette } = useNativeTheme();
  return (
    <View
      style={[
        styles.sectionCard,
        { backgroundColor: palette.creatorSurface, borderColor: palette.creatorBorder },
      ]}
    >
      <View style={styles.sectionTitleRow}>
        {icon}
        <NativeText variant="bodyStrong">{title}</NativeText>
      </View>
      {rows.length === 0 ? (
        <NativeText variant="footnote" tone="secondary">
          {emptyLabel}
        </NativeText>
      ) : (
        <View style={styles.barsList}>
          {rows.map((row) => (
            <View key={row.key} style={styles.barRow}>
              <View style={styles.barRowHeader}>
                <NativeText variant="footnoteStrong" numberOfLines={1} style={styles.barLabel}>
                  {formatKey ? formatKey(row.key) : row.key}
                </NativeText>
                <NativeText variant="caption" tone="secondary" tabularNums>
                  {formatStudioCount(row.count)} · {formatPercentLocalized(row.sharePercent)}
                </NativeText>
              </View>
              <View style={[styles.barTrack, { backgroundColor: palette.surfaceElevated }]}>
                <View
                  style={[
                    styles.barFill,
                    { width: `${row.widthPercent}%`, backgroundColor: palette.primary },
                  ]}
                />
              </View>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

export function StudioArticleAnalyticsScreen({ articleId }: { articleId?: string }) {
  const { palette } = useNativeTheme();
  const { publisherId, workspaceType, selectedWorkspace } = useStudioWorkspace();
  const [period, setPeriod] = useState<AnalyticsWindow>('30d');

  const canViewAnalytics = useMemo(() => {
    if (workspaceType !== 'MEDIA') return true;
    const role = selectedWorkspace?.role;
    if (!role) return false;
    return resolveMediaPermissions(role).includes('media:view_analytics');
  }, [workspaceType, selectedWorkspace?.role]);

  const enabled = Boolean(articleId) && canViewAnalytics;

  const statsQuery = useQuery({
    queryKey: ['studio', 'analytics', 'article', articleId, period],
    enabled,
    staleTime: 60_000,
    queryFn: async () => {
      if (!articleId) throw new Error('articleId requis');
      const res = await apiClient.getArticleReadingSessions(articleId, { period });
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
  });

  const articleQuery = useQuery({
    queryKey: ['studio', 'article', articleId],
    enabled,
    staleTime: 60_000,
    queryFn: async () => {
      if (!articleId) throw new Error('articleId requis');
      const res = await apiClient.getStudioArticle(articleId);
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
  });

  const stats = statsQuery.data;
  const article = articleQuery.data;

  const bars = useMemo(
    () => buildDailySeriesBars(stats?.timeseries ?? [], 30),
    [stats?.timeseries]
  );
  const peakViews = useMemo(() => bars.reduce((acc, item) => Math.max(acc, item.count), 0), [bars]);

  const sourceRows = useMemo(
    () => computeBreakdownRows(stats?.bySource ?? [], 6),
    [stats?.bySource]
  );
  const hostnameRows = useMemo(
    () => computeBreakdownRows(stats?.byHostname ?? [], 6),
    [stats?.byHostname]
  );
  const quality = useMemo(
    () => buildSingleArticleQuality(stats?.completionRate),
    [stats?.completionRate]
  );

  const targetPublisherId = article?.publisherId || publisherId || undefined;
  const canOpenLive = Boolean(article?.published && article?.slug && targetPublisherId);

  const handleRefresh = () => {
    playHaptic('Light');
    void statsQuery.refetch();
    void articleQuery.refetch();
  };

  if (!articleId) {
    return (
      <StudioScreenShell
        title={t('studio.article_analytics_title', 'Performance')}
        backTo="/studio/analytics"
      >
        <NativeErrorState
          message={t('studio.article_analytics_missing_id', 'Identifiant d’article manquant.')}
          onRetry={() => router.replace('/studio/analytics' as Href)}
          retryLabel={t('common.back', 'Retour')}
        />
      </StudioScreenShell>
    );
  }

  if (!canViewAnalytics) {
    return (
      <StudioScreenShell
        title={t('studio.article_analytics_title', 'Performance')}
        backTo="/studio"
      >
        <NativeEmptyState
          icon={<ShieldAlert size={26} color={palette.warning} strokeWidth={1.9} />}
          title={t('studio.analytics_restricted_title', 'Accès restreint')}
          message={t(
            'studio.analytics_restricted_message',
            'Votre rôle dans cette publication ne permet pas de consulter les statistiques. Demandez un rôle Éditeur ou Administrateur.'
          )}
        />
      </StudioScreenShell>
    );
  }

  const qualityLabel =
    quality.bucket === 'deep'
      ? t('studio.analytics_quality_deep', 'Lecture approfondie')
      : quality.bucket === 'skim'
        ? t('studio.analytics_quality_skim', 'Lecture parcourue')
        : quality.bucket === 'bounce'
          ? t('studio.analytics_quality_bounce', 'Rebond rapide')
          : t('studio.analytics_quality_pending', 'En attente de données');

  const qualityColor =
    quality.bucket === 'deep'
      ? palette.success
      : quality.bucket === 'skim'
        ? palette.warning
        : quality.bucket === 'bounce'
          ? palette.destructive
          : palette.textTertiary;

  return (
    <StudioScreenShell
      title={t('studio.article_analytics_title', 'Performance')}
      backTo="/studio/analytics"
      headerRight={
        <NativeIconButton
          icon={<RefreshCw size={18} color={palette.text} strokeWidth={2} />}
          onPress={handleRefresh}
          disabled={statsQuery.isFetching}
          variant="glass"
          accessibilityLabel={t('common.refresh', 'Actualiser')}
        />
      }
      contentContainerStyle={{ gap: Spacing.md }}
    >
      {/* Fiche article + actions rapides */}
      <View
        style={[
          styles.heroCard,
          { backgroundColor: palette.creatorSurface, borderColor: palette.creatorBorder },
        ]}
      >
        <View style={styles.badgeRow}>
          <NativeBadge
            label={
              article?.published
                ? t('studio.status_published', 'Publié')
                : t('studio.status_draft', 'Brouillon')
            }
            tone={article?.published ? 'success' : 'neutral'}
          />
          {article?.isPremium ? (
            <NativeBadge label={t('studio.article_premium', 'Premium')} tone="brand" />
          ) : null}
          {article?.updatedAt ? (
            <NativeText variant="caption" tone="tertiary" tabularNums>
              {formatStudioDay(article.updatedAt)}
            </NativeText>
          ) : null}
        </View>

        <NativeText variant="title" numberOfLines={3}>
          {article?.title || t('studio.article_analytics_loading_title', 'Article')}
        </NativeText>

        <View style={styles.actionRow}>
          {canOpenLive ? (
            <NativeButton
              label={t('studio.analytics_open_article', 'Ouvrir l’article')}
              size="sm"
              variant="secondary"
              icon={<ExternalLink size={15} color={palette.text} strokeWidth={2} />}
              onPress={() => {
                playHaptic('Light');
                router.push({
                  pathname: '/article/[slug]',
                  params: { slug: article!.slug, publisherId: targetPublisherId! },
                } as Href);
              }}
              style={styles.actionBtn}
            />
          ) : null}
          <NativeButton
            label={t('studio.analytics_edit_article', 'Modifier')}
            size="sm"
            variant="primary"
            icon={<PenLine size={15} color={palette.onPrimary} strokeWidth={2} />}
            onPress={() => {
              playHaptic('Light');
              router.push(`/studio/articles/${articleId}` as Href);
            }}
            style={styles.actionBtn}
          />
        </View>
      </View>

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
            tone="brand"
            onPress={() => {
              if (win.key === period) return;
              playHaptic('Selection');
              setPeriod(win.key);
            }}
          />
        ))}
      </ScrollView>

      {statsQuery.isPending && !stats ? (
        <NativeLoadingState label={t('studio.analytics_loading', 'Calcul des statistiques…')} />
      ) : statsQuery.isError && !stats ? (
        <NativeErrorState
          message={
            statsQuery.error instanceof Error
              ? statsQuery.error.message
              : t(
                  'studio.article_analytics_error',
                  'Impossible de charger les données de cet article.'
                )
          }
          onRetry={handleRefresh}
          retryLabel={t('common.retry', 'Réessayer')}
        />
      ) : (
        <View style={styles.bodyStack}>
          {/* KPIs */}
          <View style={styles.kpiGrid}>
            <MetricTile
              label={t('studio.analytics_kpi_views', 'Lectures')}
              value={formatStudioCount(stats?.totalViews ?? 0)}
              accent={palette.primary}
            />
            <MetricTile
              label={t('studio.analytics_kpi_completion', 'Profondeur')}
              value={
                quality.completionPercent > 0
                  ? formatPercentLocalized(quality.completionPercent)
                  : '—'
              }
              hint={qualityLabel}
              accent={quality.completionPercent > 0 ? qualityColor : undefined}
            />
            <MetricTile
              label={t('studio.analytics_kpi_reading_time', 'Temps estimé')}
              value={
                article?.readingTime && article.readingTime > 0
                  ? t('studio.analytics_minutes_short', '{count} min', {
                      count: article.readingTime,
                    })
                  : '—'
              }
              hint={t('studio.analytics_kpi_reading_time_hint', 'temps de lecture')}
            />
            <MetricTile
              label={t('studio.analytics_kpi_interactions', 'Interactions')}
              value={formatStudioCount(stats?.totalInteractions ?? 0)}
              hint={t('studio.analytics_kpi_bookmarks_hint', '{count} signets', {
                count: formatStudioCount(stats?.bookmarks ?? 0),
              })}
            />
          </View>

          {/* Barre de profondeur de lecture (deep / skim / bounce) */}
          <View
            style={[
              styles.sectionCard,
              { backgroundColor: palette.creatorSurface, borderColor: palette.creatorBorder },
            ]}
          >
            <View style={styles.sectionHeader}>
              <View style={styles.sectionTitleRow}>
                <Gauge size={17} color={qualityColor} strokeWidth={2} />
                <NativeText variant="bodyStrong">
                  {t('studio.analytics_quality_title', 'Qualité de lecture')}
                </NativeText>
              </View>
              <NativeText variant="footnoteStrong" color={qualityColor} tabularNums>
                {quality.completionPercent > 0
                  ? formatPercentLocalized(quality.completionPercent)
                  : '—'}
              </NativeText>
            </View>

            <View style={[styles.depthTrack, { backgroundColor: palette.surfaceElevated }]}>
              <View
                style={[
                  styles.depthThreshold,
                  { left: '50%', backgroundColor: palette.borderStrong },
                ]}
              />
              <View
                style={[
                  styles.depthThreshold,
                  { left: '75%', backgroundColor: palette.borderStrong },
                ]}
              />
              {quality.completionPercent > 0 ? (
                <View
                  style={[
                    styles.depthFill,
                    { width: `${quality.completionPercent}%`, backgroundColor: qualityColor },
                  ]}
                />
              ) : null}
            </View>

            <View style={styles.scaleRow}>
              <NativeText variant="micro" tone="tertiary" tabularNums>
                {t('studio.analytics_quality_scale_bounce', 'Rebond < 50 %')}
              </NativeText>
              <NativeText variant="micro" tone="tertiary" tabularNums>
                {t('studio.analytics_quality_scale_skim', 'Parcours 50–74 %')}
              </NativeText>
              <NativeText variant="micro" tone="tertiary" tabularNums>
                {t('studio.analytics_quality_scale_deep', 'Profonde ≥ 75 %')}
              </NativeText>
            </View>
          </View>

          {/* Courbe quotidienne */}
          <View
            style={[
              styles.sectionCard,
              { backgroundColor: palette.creatorSurface, borderColor: palette.creatorBorder },
            ]}
          >
            <View style={styles.sectionHeader}>
              <View style={styles.sectionTitleRow}>
                <BarChart3 size={17} color={palette.primary} strokeWidth={2} />
                <NativeText variant="bodyStrong">
                  {t('studio.analytics_trend_title', 'Évolution des lectures')}
                </NativeText>
              </View>
              {peakViews > 0 ? (
                <NativeText variant="micro" tone="tertiary" tabularNums>
                  {t('studio.analytics_chart_peak', 'Pic : {count}', {
                    count: formatStudioCount(peakViews),
                  })}
                </NativeText>
              ) : null}
            </View>

            {bars.length === 0 || peakViews === 0 ? (
              <NativeText variant="footnote" tone="secondary">
                {t(
                  'studio.analytics_chart_empty',
                  'Aucune session de lecture enregistrée sur cette période.'
                )}
              </NativeText>
            ) : (
              <View style={styles.chartWrap}>
                <View style={[styles.chartPlot, { borderBottomColor: palette.creatorBorder }]}>
                  {bars.map((bar) => (
                    <View key={bar.day} style={styles.chartBarSlot}>
                      <View
                        style={[
                          styles.chartBar,
                          {
                            height: `${bar.heightPercent}%`,
                            backgroundColor:
                              bar.count > 0 ? palette.primary : palette.surfaceElevated,
                          },
                        ]}
                      />
                    </View>
                  ))}
                </View>
                <View style={styles.chartAxisRow}>
                  <NativeText variant="micro" tone="tertiary" tabularNums>
                    {formatShortDay(bars[0].day)}
                  </NativeText>
                  <NativeText variant="micro" tone="tertiary" tabularNums>
                    {formatShortDay(bars[bars.length - 1].day)}
                  </NativeText>
                </View>
              </View>
            )}
          </View>

          {/* Détail des interactions */}
          <View
            style={[
              styles.sectionCard,
              { backgroundColor: palette.creatorSurface, borderColor: palette.creatorBorder },
            ]}
          >
            <NativeText variant="bodyStrong">
              {t('studio.analytics_engagement_title', 'Engagement des lecteurs')}
            </NativeText>
            <View style={styles.engagementGrid}>
              <View style={styles.engagementItem}>
                <Heart size={16} color={palette.engagementLike} strokeWidth={2} />
                <NativeText variant="bodyStrong" tabularNums>
                  {formatStudioCount(stats?.likes ?? 0)}
                </NativeText>
                <NativeText variant="micro" tone="secondary">
                  {t('studio.analytics_likes', 'J’aime')}
                </NativeText>
              </View>
              <View style={styles.engagementItem}>
                <Bookmark size={16} color={palette.engagementBookmark} strokeWidth={2} />
                <NativeText variant="bodyStrong" tabularNums>
                  {formatStudioCount(stats?.bookmarks ?? 0)}
                </NativeText>
                <NativeText variant="micro" tone="secondary">
                  {t('studio.analytics_bookmarks', 'Signets')}
                </NativeText>
              </View>
              <View style={styles.engagementItem}>
                <MessageSquare size={16} color={palette.info} strokeWidth={2} />
                <NativeText variant="bodyStrong" tabularNums>
                  {formatStudioCount(stats?.comments ?? 0)}
                </NativeText>
                <NativeText variant="micro" tone="secondary">
                  {t('studio.analytics_comments', 'Commentaires')}
                </NativeText>
              </View>
              <View style={styles.engagementItem}>
                <Highlighter size={16} color={palette.warning} strokeWidth={2} />
                <NativeText variant="bodyStrong" tabularNums>
                  {formatStudioCount(stats?.highlights ?? 0)}
                </NativeText>
                <NativeText variant="micro" tone="secondary">
                  {t('studio.analytics_highlights', 'Passages')}
                </NativeText>
              </View>
              <View style={styles.engagementItem}>
                <Repeat2 size={16} color={palette.engagementRepost} strokeWidth={2} />
                <NativeText variant="bodyStrong" tabularNums>
                  {formatStudioCount(stats?.reposts ?? 0)}
                </NativeText>
                <NativeText variant="micro" tone="secondary">
                  {t('studio.analytics_reposts', 'Repartages')}
                </NativeText>
              </View>
            </View>
          </View>

          {/* Sources */}
          <BreakdownSection
            title={t('studio.analytics_sources_title', 'Sources de trafic')}
            icon={<Globe size={17} color={palette.info} strokeWidth={2} />}
            rows={sourceRows}
            formatKey={sourceDisplayLabel}
            emptyLabel={t(
              'studio.analytics_sources_empty',
              'Aucune provenance enregistrée sur cette période.'
            )}
          />

          {hostnameRows.length > 0 ? (
            <BreakdownSection
              title={t('studio.analytics_domains_title', 'Domaines référents')}
              icon={<ExternalLink size={17} color={palette.textSecondary} strokeWidth={2} />}
              rows={hostnameRows}
              emptyLabel={t('studio.analytics_domains_empty', 'Aucun domaine référent enregistré.')}
            />
          ) : null}
        </View>
      )}
    </StudioScreenShell>
  );
}

const styles = StyleSheet.create({
  heroCard: {
    padding: 16,
    gap: 12,
    borderRadius: NATIVE_RADII.lg,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  actionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 2,
  },
  actionBtn: {
    flexGrow: 1,
  },
  periodRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
    alignItems: 'center',
  },
  bodyStack: {
    gap: Spacing.md,
  },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  kpiTile: {
    width: '48%',
    flexGrow: 1,
    minWidth: 148,
    padding: 14,
    gap: 4,
    borderRadius: NATIVE_RADII.lg,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
  },
  sectionCard: {
    padding: 16,
    gap: 12,
    borderRadius: NATIVE_RADII.lg,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  depthTrack: {
    height: 12,
    borderRadius: NATIVE_RADII.pill,
    overflow: 'hidden',
    position: 'relative',
  },
  depthFill: {
    height: '100%',
    borderRadius: NATIVE_RADII.pill,
  },
  depthThreshold: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 1,
    zIndex: 1,
  },
  scaleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 6,
  },
  chartWrap: {
    gap: 8,
  },
  chartPlot: {
    height: 104,
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 3,
    paddingTop: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  chartBarSlot: {
    flex: 1,
    height: '100%',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  chartBar: {
    width: '100%',
    minWidth: 3,
    maxWidth: 14,
    borderTopLeftRadius: 3,
    borderTopRightRadius: 3,
  },
  chartAxisRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  engagementGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  engagementItem: {
    width: '30%',
    flexGrow: 1,
    minWidth: 88,
    alignItems: 'center',
    gap: 3,
    paddingVertical: 10,
  },
  barsList: {
    gap: 10,
  },
  barRow: {
    gap: 5,
  },
  barRowHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  barLabel: {
    flexShrink: 1,
  },
  barTrack: {
    height: 7,
    borderRadius: NATIVE_RADII.pill,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: NATIVE_RADII.pill,
  },
});

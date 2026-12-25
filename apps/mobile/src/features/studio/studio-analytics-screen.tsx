// =====================================================================
// 📊 StudioAnalyticsScreen — Analytics Créateur (`/studio/analytics`)
// =====================================================================
// Facette Créateur unifiée (sans indigo) : `StudioScreenShell` +
// `CreatorWorkspacePill`, sélecteur de période `NativeFilterChip`
// (`7j · 30j · 90j`), onglets `NativeStickyTabs` (`Aperçu`, `Contenus`,
// `Audience & Revenus`), barres proportionnelles pures (zéro lib chart
// lourde), `tabularNums`, 100 % Lucide, RBAC `media:view_analytics`.
// =====================================================================

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, type Href } from 'expo-router';
import {
  ArrowUpRight,
  BarChart3,
  Bookmark,
  ChevronRight,
  Eye,
  FileText,
  Gauge,
  Globe,
  Heart,
  RefreshCw,
  ShieldAlert,
  Users,
  Wallet,
} from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import {
  formatStudioCount,
  formatStudioCurrency,
  formatStudioDay,
  getActiveLocale,
} from './studio-format';
import { resolveMediaPermissions } from './studio-nav';
import { StudioScreenShell } from './studio-shell';
import {
  NATIVE_RADII,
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
import type {
  AnalyticsDailySeriesPoint,
  AnalyticsPeriod,
  AnalyticsProvenanceBucket,
  AnalyticsTopContentItem,
  ArticleReadingStats,
} from '@qoe/sdk/mobile';

export type AnalyticsWindow = '7d' | '30d' | '90d';
export type AnalyticsTabKey = 'overview' | 'content' | 'audience';

export const ANALYTICS_WINDOWS: readonly {
  key: AnalyticsWindow;
  labelKey: string;
  fallback: string;
}[] = [
  { key: '7d', labelKey: 'studio.analytics_period_7d', fallback: '7j' },
  { key: '30d', labelKey: 'studio.analytics_period_30d', fallback: '30j' },
  { key: '90d', labelKey: 'studio.analytics_period_90d', fallback: '90j' },
];

const TOP_CONTENT_LIMIT = 25;
const READING_QUALITY_SAMPLE_LIMIT = 8;

export interface ReadingQualitySummary {
  /** Pourcentage de lectures profondes (completion >= 75 %). */
  deep: number;
  /** Pourcentage de lectures parcourues (50 % <= completion < 75 %). */
  skim: number;
  /** Pourcentage de rebonds / lectures courtes (completion < 50 %). */
  bounce: number;
  /** Nombre d'articles mesurés ayant un taux de complétion > 0. */
  sampleCount: number;
  /** Moyenne arrondie en % (0..100). */
  avgCompletionPercent: number;
}

export interface BreakdownRow {
  key: string;
  count: number;
  sharePercent: number;
  widthPercent: number;
}

export interface DailySeriesBar {
  day: string;
  count: number;
  heightPercent: number;
}

export interface AudienceBreakdown {
  total: number;
  active: number;
  premium: number;
  free: number;
  premiumSharePercent: number;
  freeSharePercent: number;
  activeRatePercent: number;
}

// ─── Helpers purs (exportés & testés dans studio-analytics.test.ts) ──

/** Valide une période analytics (`7d` | `30d` | `90d`), défaut `30d`. */
export function normalizeAnalyticsPeriod(value?: string | null): AnalyticsWindow {
  if (value === '7d' || value === '30d' || value === '90d') return value;
  return '30d';
}

/** Normalise un taux (ratio 0..1 ou déjà en 0..100) en entier 0..100. */
export function normalizePercent(value: number | null | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return 0;
  const scaled = value <= 1 ? value * 100 : value;
  return Math.min(100, Math.max(0, Math.round(scaled)));
}

/** Formate une durée en secondes (`45 s`, `2 min 5 s`, `1 h 10 min`). */
export function formatDurationCompact(seconds: number | null | undefined): string {
  const safe =
    typeof seconds === 'number' && Number.isFinite(seconds) && seconds > 0
      ? Math.round(seconds)
      : 0;
  if (safe < 60) return `${safe} s`;
  if (safe < 3600) {
    const mins = Math.floor(safe / 60);
    const rem = safe % 60;
    return rem > 0 ? `${mins} min ${rem} s` : `${mins} min`;
  }
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  return mins > 0 ? `${hours} h ${mins} min` : `${hours} h`;
}

/** Pourcentage formaté dans la locale active. */
export function formatPercentLocalized(value: number | null | undefined): string {
  const pct = normalizePercent(value);
  const locale = getActiveLocale();
  try {
    return new Intl.NumberFormat(locale, {
      style: 'percent',
      maximumFractionDigits: 0,
    }).format(pct / 100);
  } catch {
    return `${pct}%`;
  }
}

/** Largeur proportionnelle d'une barre (0..100) avec plancher visuel si > 0. */
export function computeBarWidthPercent(value: number, max: number): number {
  if (!Number.isFinite(value) || value <= 0 || !Number.isFinite(max) || max <= 0) return 0;
  const raw = (value / max) * 100;
  return Math.min(100, Math.max(4, Math.round(raw)));
}

/**
 * Agrège des `completionRate` réels en répartition `deep / skim / bounce`.
 * Seuils alignés sur le contrat Go (`>= 0.75` deep, `>= 0.50` skim, `< 0.50` bounce).
 * Garantit que `deep + skim + bounce === 100` dès qu'un article est mesuré.
 */
export function computeReadingQuality(rates: readonly number[]): ReadingQualitySummary {
  const valid = rates
    .filter((r) => typeof r === 'number' && Number.isFinite(r) && r > 0)
    .map((r) => (r <= 1 ? r : Math.min(1, r / 100)));

  if (valid.length === 0) {
    return { deep: 0, skim: 0, bounce: 0, sampleCount: 0, avgCompletionPercent: 0 };
  }

  let deepCount = 0;
  let skimCount = 0;
  let sum = 0;

  for (const rate of valid) {
    sum += rate;
    if (rate >= 0.75) {
      deepCount += 1;
    } else if (rate >= 0.5) {
      skimCount += 1;
    }
  }

  const total = valid.length;
  const deep = Math.round((deepCount / total) * 100);
  const skim = Math.round((skimCount / total) * 100);
  const bounce = Math.max(0, 100 - deep - skim);
  const avgCompletionPercent = Math.min(100, Math.round((sum / total) * 100));

  return { deep, skim, bounce, sampleCount: total, avgCompletionPercent };
}

/** Trie et convertit des buckets de provenance en lignes avec part % et barre. */
export function computeBreakdownRows(
  buckets: readonly AnalyticsProvenanceBucket[] | null | undefined,
  limit = 6
): BreakdownRow[] {
  if (!buckets || buckets.length === 0) return [];
  const cleaned = buckets
    .filter((b) => b && typeof b.count === 'number' && Number.isFinite(b.count) && b.count > 0)
    .map((b) => ({ key: b.key?.trim() || 'direct', count: b.count }))
    .sort((a, b) => b.count - a.count);

  if (cleaned.length === 0) return [];
  const total = cleaned.reduce((acc, item) => acc + item.count, 0);
  const max = cleaned[0].count;
  const capped = cleaned.slice(0, Math.max(1, limit));

  return capped.map((item) => ({
    key: item.key,
    count: item.count,
    sharePercent: total > 0 ? Math.round((item.count / total) * 100) : 0,
    widthPercent: computeBarWidthPercent(item.count, max),
  }));
}

/** Normalise une série quotidienne en barres verticales proportionnelles. */
export function buildDailySeriesBars(
  points: readonly AnalyticsDailySeriesPoint[] | null | undefined,
  maxBars = 30
): DailySeriesBar[] {
  if (!points || points.length === 0) return [];
  const sliced = points.slice(-Math.max(1, maxBars)).map((point) => ({
    day: point.day,
    count:
      typeof point.count === 'number' && Number.isFinite(point.count) && point.count > 0
        ? point.count
        : 0,
  }));
  const max = sliced.reduce((acc, item) => Math.max(acc, item.count), 0);

  return sliced.map((item) => ({
    day: item.day,
    count: item.count,
    heightPercent: max > 0 ? computeBarWidthPercent(item.count, max) : 0,
  }));
}

/** Calcule les parts gratuit/payant et le taux d'abonnés actifs. */
export function computeAudienceBreakdown(
  total: number,
  active: number,
  premium: number
): AudienceBreakdown {
  const safeTotal = Number.isFinite(total) && total > 0 ? Math.round(total) : 0;
  const safeActive =
    Number.isFinite(active) && active > 0 ? Math.min(safeTotal, Math.round(active)) : 0;
  const safePremium =
    Number.isFinite(premium) && premium > 0 ? Math.min(safeTotal, Math.round(premium)) : 0;
  const free = Math.max(0, safeTotal - safePremium);

  if (safeTotal === 0) {
    return {
      total: 0,
      active: 0,
      premium: 0,
      free: 0,
      premiumSharePercent: 0,
      freeSharePercent: 0,
      activeRatePercent: 0,
    };
  }

  const premiumSharePercent = Math.round((safePremium / safeTotal) * 100);
  const freeSharePercent = Math.max(0, 100 - premiumSharePercent);
  const activeRatePercent = Math.round((safeActive / safeTotal) * 100);

  return {
    total: safeTotal,
    active: safeActive,
    premium: safePremium,
    free,
    premiumSharePercent,
    freeSharePercent,
    activeRatePercent,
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

// ─── Sous-composants visuels ─────────────────────────────────────────

function KpiTile({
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

function SectionCard({
  title,
  subtitle,
  icon,
  children,
}: {
  title: string;
  subtitle?: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  const { palette } = useNativeTheme();
  return (
    <View
      style={[
        styles.sectionCard,
        { backgroundColor: palette.creatorSurface, borderColor: palette.creatorBorder },
      ]}
    >
      <View style={styles.sectionHeader}>
        <View style={styles.sectionHeaderText}>
          <View style={styles.sectionTitleRow}>
            {icon}
            <NativeText variant="bodyStrong" numberOfLines={1}>
              {title}
            </NativeText>
          </View>
          {subtitle ? (
            <NativeText variant="caption" tone="secondary">
              {subtitle}
            </NativeText>
          ) : null}
        </View>
      </View>
      {children}
    </View>
  );
}

function DailyTrendChart({ points }: { points: readonly AnalyticsDailySeriesPoint[] }) {
  const { palette } = useNativeTheme();
  const bars = useMemo(() => buildDailySeriesBars(points, 30), [points]);
  const maxValue = useMemo(() => bars.reduce((acc, item) => Math.max(acc, item.count), 0), [bars]);

  if (bars.length === 0 || maxValue === 0) {
    return (
      <NativeText variant="footnote" tone="secondary">
        {t(
          'studio.analytics_chart_empty',
          'Aucune session de lecture enregistrée sur cette période.'
        )}
      </NativeText>
    );
  }

  const firstDay = formatShortDay(bars[0].day);
  const lastDay = formatShortDay(bars[bars.length - 1].day);

  return (
    <View style={styles.chartWrap}>
      <View style={styles.chartMetaRow}>
        <NativeText variant="micro" tone="tertiary" tabularNums>
          {t('studio.analytics_chart_peak', 'Pic : {count}', {
            count: formatStudioCount(maxValue),
          })}
        </NativeText>
      </View>
      <View style={[styles.chartPlot, { borderBottomColor: palette.creatorBorder }]}>
        {bars.map((bar) => (
          <View key={bar.day} style={styles.chartBarSlot}>
            <View
              style={[
                styles.chartBar,
                {
                  height: `${bar.heightPercent}%`,
                  backgroundColor: bar.count > 0 ? palette.primary : palette.surfaceElevated,
                },
              ]}
            />
          </View>
        ))}
      </View>
      <View style={styles.chartAxisRow}>
        <NativeText variant="micro" tone="tertiary" tabularNums>
          {firstDay}
        </NativeText>
        <NativeText variant="micro" tone="tertiary" tabularNums>
          {lastDay}
        </NativeText>
      </View>
    </View>
  );
}

function ReadingQualityBar({ summary }: { summary: ReadingQualitySummary }) {
  const { palette } = useNativeTheme();

  if (summary.sampleCount === 0) {
    return (
      <NativeText variant="footnote" tone="secondary">
        {t(
          'studio.analytics_quality_empty',
          'Pas encore assez de sessions mesurées pour évaluer la profondeur de lecture.'
        )}
      </NativeText>
    );
  }

  return (
    <View style={styles.qualityWrap}>
      <View style={[styles.stackedBar, { backgroundColor: palette.surfaceElevated }]}>
        {summary.deep > 0 ? (
          <View
            style={[
              styles.stackedSegment,
              { width: `${summary.deep}%`, backgroundColor: palette.success },
            ]}
          />
        ) : null}
        {summary.skim > 0 ? (
          <View
            style={[
              styles.stackedSegment,
              { width: `${summary.skim}%`, backgroundColor: palette.warning },
            ]}
          />
        ) : null}
        {summary.bounce > 0 ? (
          <View
            style={[
              styles.stackedSegment,
              { width: `${summary.bounce}%`, backgroundColor: palette.destructive },
            ]}
          />
        ) : null}
      </View>

      <View style={styles.legendGrid}>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: palette.success }]} />
          <NativeText variant="caption" tone="secondary" numberOfLines={1}>
            {t('studio.analytics_quality_deep', 'Approfondie')}
          </NativeText>
          <NativeText variant="footnoteStrong" tabularNums>
            {formatPercentLocalized(summary.deep)}
          </NativeText>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: palette.warning }]} />
          <NativeText variant="caption" tone="secondary" numberOfLines={1}>
            {t('studio.analytics_quality_skim', 'Parcourue')}
          </NativeText>
          <NativeText variant="footnoteStrong" tabularNums>
            {formatPercentLocalized(summary.skim)}
          </NativeText>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: palette.destructive }]} />
          <NativeText variant="caption" tone="secondary" numberOfLines={1}>
            {t('studio.analytics_quality_bounce', 'Rebond')}
          </NativeText>
          <NativeText variant="footnoteStrong" tabularNums>
            {formatPercentLocalized(summary.bounce)}
          </NativeText>
        </View>
      </View>
    </View>
  );
}

function ProvenanceBars({
  rows,
  emptyLabel,
  formatKey,
}: {
  rows: readonly BreakdownRow[];
  emptyLabel: string;
  formatKey?: (key: string) => string;
}) {
  const { palette } = useNativeTheme();

  if (rows.length === 0) {
    return (
      <NativeText variant="footnote" tone="secondary">
        {emptyLabel}
      </NativeText>
    );
  }

  return (
    <View style={styles.barsList}>
      {rows.map((row) => (
        <View key={row.key} style={styles.barRow}>
          <View style={styles.barRowHeader}>
            <NativeText variant="footnoteStrong" numberOfLines={1} style={styles.barRowLabel}>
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
  );
}

function TopContentRow({
  rank,
  item,
  stats,
  showDivider,
}: {
  rank: number;
  item: AnalyticsTopContentItem;
  stats?: ArticleReadingStats | null;
  showDivider: boolean;
}) {
  const { palette } = useNativeTheme();
  const completion = stats ? normalizePercent(stats.completionRate) : null;
  const bookmarks = stats ? stats.bookmarks : null;

  return (
    <View>
      <Pressable
        onPress={() => {
          playHaptic('Light');
          router.push({
            pathname: '/studio/analytics/[id]',
            params: { id: item.id },
          } as Href);
        }}
        android_ripple={{ color: palette.scrim, borderless: false }}
        accessibilityRole="button"
        accessibilityLabel={t('studio.analytics_open_article_stats', 'Statistiques de {title}', {
          title: item.title,
        })}
        style={({ pressed }) => [
          styles.contentRow,
          pressed ? { backgroundColor: palette.surfaceSelected } : null,
        ]}
      >
        <View style={[styles.rankPill, { backgroundColor: palette.surfaceElevated }]}>
          <NativeText variant="footnoteStrong" tone="secondary" tabularNums>
            {rank}
          </NativeText>
        </View>

        <View style={styles.contentBody}>
          <NativeText variant="callout" numberOfLines={2}>
            {item.title || t('studio.article_untitled', 'Sans titre')}
          </NativeText>
          {item.publishedAt ? (
            <NativeText variant="caption" tone="tertiary" tabularNums>
              {formatStudioDay(item.publishedAt)}
            </NativeText>
          ) : null}
          <View style={styles.contentMetrics}>
            <View style={styles.metricChip}>
              <Eye size={13} color={palette.textSecondary} strokeWidth={1.9} />
              <NativeText variant="caption" tone="secondary" tabularNums>
                {formatStudioCount(item.viewsCount)}
              </NativeText>
            </View>
            {completion !== null && completion > 0 ? (
              <View style={styles.metricChip}>
                <Gauge size={13} color={palette.success} strokeWidth={1.9} />
                <NativeText variant="caption" tone="secondary" tabularNums>
                  {formatPercentLocalized(completion)}
                </NativeText>
              </View>
            ) : null}
            {bookmarks !== null && bookmarks > 0 ? (
              <View style={styles.metricChip}>
                <Bookmark size={13} color={palette.warning} strokeWidth={1.9} />
                <NativeText variant="caption" tone="secondary" tabularNums>
                  {formatStudioCount(bookmarks)}
                </NativeText>
              </View>
            ) : null}
            <View style={styles.metricChip}>
              <Heart size={13} color={palette.primary} strokeWidth={1.9} />
              <NativeText variant="caption" tone="secondary" tabularNums>
                {formatStudioCount(item.likesCount)}
              </NativeText>
            </View>
          </View>
        </View>

        <ChevronRight size={17} color={palette.textTertiary} strokeWidth={2} />
      </Pressable>
      {showDivider ? <NativeListSeparator /> : null}
    </View>
  );
}

// ─── Écran principal ─────────────────────────────────────────────────

export function StudioAnalyticsScreen() {
  const { palette } = useNativeTheme();
  const queryClient = useQueryClient();
  const {
    publisherId,
    workspaceType,
    selectedWorkspace,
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
      {/* En-tête de section + sélecteur de période */}
      <View style={styles.topBlock}>
        <NativeText variant="title">{t('studio.analytics_title', 'Analytics')}</NativeText>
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
      </View>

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
            <View style={styles.kpiGrid}>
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
          <View
            style={[
              styles.contentListCard,
              { backgroundColor: palette.creatorSurface, borderColor: palette.creatorBorder },
            ]}
          >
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

            <View style={styles.kpiGrid}>
              <KpiTile
                label={t('studio.analytics_kpi_mrr', 'MRR')}
                value={formatStudioCurrency(financialData?.mrrCents ?? 0)}
                hint={t('studio.analytics_kpi_mrr_hint', 'revenu mensuel')}
                accent={palette.primary}
              />
              <KpiTile
                label={t('studio.analytics_kpi_arr', 'ARR')}
                value={formatStudioCurrency(financialData?.arrCents ?? 0)}
                hint={t('studio.analytics_kpi_arr_hint', 'annualisé')}
              />
              <KpiTile
                label={t('studio.analytics_kpi_gross', 'Volume brut')}
                value={formatStudioCurrency(financialData?.grossVolumeCents ?? 0)}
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

const styles = StyleSheet.create({
  topBlock: {
    gap: Spacing.sm,
  },
  periodRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
    alignItems: 'center',
  },
  tabBody: {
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
    gap: Spacing.md,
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
  sectionHeaderText: {
    flex: 1,
    gap: 2,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  chartWrap: {
    gap: 8,
  },
  chartMetaRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  chartPlot: {
    height: 112,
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
    alignItems: 'center',
  },
  qualityWrap: {
    gap: 12,
  },
  stackedBar: {
    height: 12,
    borderRadius: NATIVE_RADII.pill,
    overflow: 'hidden',
    flexDirection: 'row',
    gap: 1,
  },
  stackedSegment: {
    height: '100%',
  },
  legendGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: Spacing.sm,
  },
  legendItem: {
    flex: 1,
    gap: 3,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: NATIVE_RADII.pill,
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
  barRowLabel: {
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
  contentListCard: {
    borderRadius: NATIVE_RADII.lg,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  contentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  rankPill: {
    width: 28,
    height: 28,
    borderRadius: NATIVE_RADII.sm,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  contentBody: {
    flex: 1,
    gap: 4,
  },
  contentMetrics: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 2,
  },
  metricChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  rowIconWrap: {
    width: 34,
    height: 34,
    borderRadius: NATIVE_RADII.sm,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
});

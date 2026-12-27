import { router, type Href } from 'expo-router';
import { Bookmark, ChevronRight, Eye, Gauge, Heart } from 'lucide-react-native';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Pressable, View, type LayoutChangeEvent } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { runOnJS } from 'react-native-reanimated';

import { NativeListSeparator, NativeText, useNativeTheme } from '@/components/ui';
import { formatStudioCount, formatStudioDay } from '@/features/studio/studio-format';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';
import type {
  AnalyticsDailySeriesPoint,
  AnalyticsTopContentItem,
  ArticleReadingStats,
} from '@qoe/sdk/mobile';

import {
  buildDailySeriesBars,
  formatPercentLocalized,
  formatShortDay,
  normalizePercent,
  type BreakdownRow,
  type ReadingQualitySummary,
} from './analytics-helpers';
import { styles } from './analytics-styles';

export function KpiTile({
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
    <View style={styles.kpiTile}>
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

export function SectionCard({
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
    <View style={[styles.sectionCard, { borderTopColor: palette.border }]}>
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

export function DailyTrendChart({ points }: { points: readonly AnalyticsDailySeriesPoint[] }) {
  const { palette } = useNativeTheme();
  const bars = useMemo(() => buildDailySeriesBars(points, 30), [points]);
  const maxValue = useMemo(() => bars.reduce((acc, item) => Math.max(acc, item.count), 0), [bars]);
  const [plotWidth, setPlotWidth] = useState(0);
  const [scrubIndex, setScrubIndex] = useState<number | null>(null);
  const lastIndexRef = useRef<number | null>(null);

  const handleLayout = useCallback((event: LayoutChangeEvent) => {
    setPlotWidth(event.nativeEvent.layout.width);
  }, []);

  const updateScrubFromX = useCallback(
    (x: number) => {
      if (bars.length === 0 || plotWidth <= 0) return;
      const ratio = Math.max(0, Math.min(0.9999, x / plotWidth));
      const idx = Math.floor(ratio * bars.length);
      if (idx !== lastIndexRef.current) {
        lastIndexRef.current = idx;
        playHaptic('Selection');
        setScrubIndex(idx);
      }
    },
    [bars.length, plotWidth]
  );

  const clearScrub = useCallback(() => {
    lastIndexRef.current = null;
    setScrubIndex(null);
  }, []);

  const scrubGesture = useMemo(() => {
    const pan = Gesture.Pan()
      .activeOffsetX([-6, 6])
      .failOffsetY([-14, 14])
      .onBegin((e) => {
        runOnJS(updateScrubFromX)(e.x);
      })
      .onUpdate((e) => {
        runOnJS(updateScrubFromX)(e.x);
      })
      .onFinalize(() => {
        runOnJS(clearScrub)();
      });

    const tap = Gesture.Tap().onEnd((e) => {
      runOnJS(updateScrubFromX)(e.x);
    });

    return Gesture.Race(pan, tap);
  }, [clearScrub, updateScrubFromX]);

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
  const activeBar = scrubIndex !== null ? bars[scrubIndex] : null;

  return (
    <View style={styles.chartWrap}>
      <View style={styles.chartMetaRow}>
        {activeBar ? (
          <View style={styles.chartScrubReadout}>
            <NativeText variant="footnoteStrong" color={palette.primary} tabularNums>
              {t('studio.analytics_scrub_views', '{count} lectures', {
                count: formatStudioCount(activeBar.count),
              })}
            </NativeText>
            <NativeText variant="caption" tone="secondary" tabularNums>
              · {formatShortDay(activeBar.day)}
            </NativeText>
          </View>
        ) : (
          <NativeText variant="micro" tone="tertiary" tabularNums>
            {t('studio.analytics_chart_peak', 'Pic : {count}', {
              count: formatStudioCount(maxValue),
            })}
          </NativeText>
        )}
      </View>
      <GestureDetector gesture={scrubGesture}>
        <View
          onLayout={handleLayout}
          style={[styles.chartPlot, { borderBottomColor: palette.border }]}
        >
          {bars.map((bar, idx) => {
            const isSelected = scrubIndex === idx;
            const isDimmed = scrubIndex !== null && !isSelected;
            return (
              <View key={bar.day} style={styles.chartBarSlot}>
                <View
                  style={[
                    styles.chartBar,
                    {
                      height: `${bar.heightPercent}%`,
                      backgroundColor:
                        bar.count > 0 || isSelected ? palette.primary : palette.surfaceElevated,
                      opacity: isDimmed ? 0.3 : 1,
                    },
                  ]}
                />
              </View>
            );
          })}
        </View>
      </GestureDetector>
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

export function ReadingQualityBar({ summary }: { summary: ReadingQualitySummary }) {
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

export function ProvenanceBars({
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

export function TopContentRow({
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

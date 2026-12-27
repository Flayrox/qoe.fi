import { View } from 'react-native';

import { NativeText, useNativeTheme } from '@/components/ui';

import { formatPercentLocalized, type BreakdownRow } from '../studio-analytics-screen';
import { formatStudioCount } from '../studio-format';

import { articleAnalyticsStyles as styles } from './article-analytics-styles';

export function ArticleMetricTile({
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

export function ArticleBreakdownSection({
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

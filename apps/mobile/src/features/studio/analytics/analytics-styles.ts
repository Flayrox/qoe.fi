import { StyleSheet } from 'react-native';

import { NATIVE_RADII } from '@/components/ui';
import { Spacing } from '@/constants/theme';

export const styles = StyleSheet.create({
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
    gap: 0,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    marginHorizontal: -Spacing.md,
    paddingHorizontal: Spacing.md,
  },
  kpiTile: {
    width: '50%',
    paddingVertical: 14,
    paddingRight: 12,
    gap: 3,
  },
  sectionCard: {
    paddingVertical: 18,
    gap: Spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    marginHorizontal: -Spacing.md,
    paddingHorizontal: Spacing.md,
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
    alignItems: 'center',
    minHeight: 20,
  },
  chartScrubReadout: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 5,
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
    marginHorizontal: -Spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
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

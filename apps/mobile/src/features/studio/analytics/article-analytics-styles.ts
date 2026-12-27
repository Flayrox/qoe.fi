import { StyleSheet } from 'react-native';

import { NATIVE_RADII } from '@/components/ui';
import { Spacing } from '@/constants/theme';

export const articleAnalyticsStyles = StyleSheet.create({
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

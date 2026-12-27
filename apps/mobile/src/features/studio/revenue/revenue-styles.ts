import { StyleSheet } from 'react-native';

import { NATIVE_RADII } from '@/components/ui';
import { Spacing } from '@/constants/theme';

export const revenueStyles = StyleSheet.create({
  kpiSurface: {
    borderRadius: NATIVE_RADII.lg,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  kpiRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  kpiCell: {
    flex: 1,
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 2,
  },
  kpiDividerV: {
    width: StyleSheet.hairlineWidth,
  },
  kpiDividerH: {
    height: StyleSheet.hairlineWidth,
  },
  card: {
    gap: Spacing.sm,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  padMd: {
    paddingVertical: Spacing.md,
  },
  sheetForm: {
    gap: Spacing.sm,
    paddingTop: 4,
  },
});

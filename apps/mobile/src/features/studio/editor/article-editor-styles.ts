import { StyleSheet } from 'react-native';

import { NATIVE_RADII, NATIVE_SPACING } from '@/components/ui';

export const articleEditorStyles = StyleSheet.create({
  container: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  pressed: {
    opacity: 0.68,
  },
  headerCenter: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1,
  },
  headerCenterWithCta: {
    paddingRight: 92,
  },
  autosaveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 15,
  },
  headerCtaAnchor: {
    position: 'absolute',
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 8,
  },
  headerMoreButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  markdownHintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: NATIVE_SPACING.sm,
    paddingHorizontal: NATIVE_SPACING.sm + 2,
    paddingVertical: NATIVE_SPACING.xs + 2,
    borderRadius: NATIVE_RADII.md,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
  },
  markdownHintActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  guardBody: {
    flex: 1,
    paddingHorizontal: NATIVE_SPACING.md,
    justifyContent: 'center',
  },
  canvas: {
    paddingHorizontal: NATIVE_SPACING.md,
    gap: NATIVE_SPACING.md,
  },
  sheetBody: {
    gap: NATIVE_SPACING.md,
    paddingBottom: NATIVE_SPACING.sm,
  },
  sheetStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: NATIVE_SPACING.sm,
  },
  sheetSection: {
    gap: NATIVE_SPACING.sm,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  chipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: NATIVE_SPACING.sm,
  },
  sheetCoverFrame: {
    position: 'relative',
    borderRadius: NATIVE_RADII.md,
    overflow: 'hidden',
  },
  sheetCover: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: NATIVE_RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  coverRemoveBtn: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  coverControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: NATIVE_SPACING.sm,
  },
  sheetToggleGroup: {
    borderRadius: NATIVE_RADII.md,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  toggleDivider: {
    height: StyleSheet.hairlineWidth,
    marginHorizontal: 14,
  },
  pickerSection: {
    gap: NATIVE_SPACING.sm,
  },
  pickerRow: {
    flexDirection: 'row',
    gap: NATIVE_SPACING.sm,
  },
  scheduleSummary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sheetActions: {
    gap: NATIVE_SPACING.sm,
    paddingTop: NATIVE_SPACING.xs,
  },
});

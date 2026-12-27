import { StyleSheet } from 'react-native';

import { NATIVE_RADII, NATIVE_SPACING } from '@/components/ui';

export const articleStyles = StyleSheet.create({
  container: {
    flex: 1,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: NATIVE_SPACING.gutter,
    padding: NATIVE_SPACING.md,
  },
  noHorizontalMargin: {
    marginHorizontal: 0,
  },
  progressTrack: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 2,
    zIndex: 120,
    overflow: 'hidden',
  },
  progressFill: {
    height: 2,
    width: '100%',
    transformOrigin: 'left',
  },
  content: {
    paddingHorizontal: NATIVE_SPACING.md,
  },
  contentInner: {
    gap: NATIVE_SPACING.sm,
  },
  headerBlock: {
    gap: NATIVE_SPACING.gutter,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: NATIVE_SPACING.sm,
    flexWrap: 'wrap',
  },
  subtitle: {
    marginTop: -4,
  },
  byline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: NATIVE_SPACING.gutter,
    marginTop: NATIVE_SPACING.xs,
  },
  bylineText: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  creatorBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    borderRadius: NATIVE_RADII.md,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 10,
    paddingHorizontal: NATIVE_SPACING.sm,
    marginTop: NATIVE_SPACING.xs,
  },
  creatorAction: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 28,
  },
  creatorDivider: {
    width: StyleSheet.hairlineWidth,
    height: 18,
  },
  headerDivider: {
    marginTop: NATIVE_SPACING.sm,
  },
  coverImage: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: NATIVE_RADII.md,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    marginTop: NATIVE_SPACING.sm,
  },
  offlineBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: NATIVE_SPACING.sm,
  },
  offlineBannerText: {
    flex: 1,
    gap: 2,
  },
  body: {
    marginTop: NATIVE_SPACING.sm,
  },
  articleWrap: {
    position: 'relative',
  },
  sheetTriggersRow: {
    flexDirection: 'row',
    gap: NATIVE_SPACING.sm,
    marginTop: NATIVE_SPACING.lg,
  },
  sheetTriggerCard: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: NATIVE_SPACING.sm,
    minHeight: 46,
    borderRadius: NATIVE_RADII.md,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: NATIVE_SPACING.gutter,
  },
  toolbarOuter: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 110,
  },
  toolbarPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: NATIVE_SPACING.sm,
    height: 50,
    gap: 2,
  },
  toolbarAction: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 48,
    minHeight: 44,
    paddingHorizontal: 10,
    gap: 5,
    borderRadius: NATIVE_RADII.pill,
  },
  toolbarPressed: {
    opacity: 0.6,
  },
  toolbarDisabled: {
    opacity: 0.35,
  },
  headerRightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  layerPickerOuter: {
    position: 'absolute',
    left: NATIVE_SPACING.md,
    right: NATIVE_SPACING.md,
    alignItems: 'center',
    zIndex: 115,
  },
  layerPickerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 6,
    gap: 4,
    maxWidth: '100%',
  },
  layerPickerScroll: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  layerChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: NATIVE_RADII.pill,
  },
  layerDivider: {
    width: StyleSheet.hairlineWidth,
    height: 18,
    marginHorizontal: 2,
  },
  resumeOuter: {
    position: 'absolute',
    left: NATIVE_SPACING.md,
    right: NATIVE_SPACING.md,
    alignItems: 'center',
    zIndex: 114,
  },
  resumePill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 14,
    paddingRight: 8,
    paddingVertical: 8,
    gap: 8,
  },
  resumeMain: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  resumeClose: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  commentsSheetBody: {
    gap: NATIVE_SPACING.md,
  },
  discussionThreadWrap: {
    paddingHorizontal: NATIVE_SPACING.md,
    paddingTop: NATIVE_SPACING.sm,
  },
  scaleOptionsRow: {
    flexDirection: 'row',
    gap: NATIVE_SPACING.sm,
    paddingVertical: NATIVE_SPACING.xs,
  },
  scaleOption: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: NATIVE_SPACING.gutter,
    borderRadius: NATIVE_RADII.md,
    borderCurve: 'continuous',
    borderWidth: 1,
    minHeight: 76,
  },
  quoteSheetBody: {
    gap: NATIVE_SPACING.gutter,
    paddingVertical: NATIVE_SPACING.xs,
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: NATIVE_SPACING.sm,
    paddingVertical: NATIVE_SPACING.xs,
  },
  statTile: {
    width: '48%',
    borderRadius: NATIVE_RADII.md,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    padding: NATIVE_SPACING.gutter,
    gap: 2,
  },
  paywall: {
    marginTop: NATIVE_SPACING.lg,
    alignItems: 'center',
    gap: NATIVE_SPACING.sm,
  },
  subscribeButton: {
    marginTop: NATIVE_SPACING.sm,
    minWidth: 200,
  },
  subscribePanel: {
    alignSelf: 'stretch',
    gap: NATIVE_SPACING.sm,
    marginTop: NATIVE_SPACING.sm,
  },
  tierCard: {
    gap: 4,
  },
  pressed: {
    opacity: 0.65,
  },
});

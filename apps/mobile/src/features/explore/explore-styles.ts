import { StyleSheet } from 'react-native';

import { NATIVE_RADII } from '@/components/ui';

export const exploreStyles = StyleSheet.create({
  headerContainer: {
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  titleRow: {
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingBottom: 10,
  },
  searchPillFlex: {
    flex: 1,
    minWidth: 0,
  },
  filterIconWrap: {
    position: 'relative',
    width: 38,
    height: 38,
    flexShrink: 0,
  },
  filterIconSurface: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeDot: {
    position: 'absolute',
    top: -3,
    right: -3,
    minWidth: 17,
    height: 17,
    borderRadius: NATIVE_RADII.pill,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  singleChipRail: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  listWrap: {
    flex: 1,
  },
  listContent: {
    paddingBottom: 112,
  },
  heroWrap: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 18,
    paddingBottom: 8,
    gap: 12,
  },
  sectionTitle: {
    flex: 1,
    minWidth: 0,
  },
  seeMoreBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    flexShrink: 0,
  },
  tagRail: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingBottom: 10,
  },
  trendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  trendRank: {
    width: 18,
    alignItems: 'center',
    alignSelf: 'flex-start',
    paddingTop: 2,
    flexShrink: 0,
  },
  trendBody: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  trendMeta: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  engagementRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginTop: 2,
  },
  statItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  creatorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  creatorBody: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  followPill: {
    minHeight: 32,
    paddingHorizontal: 14,
    borderRadius: NATIVE_RADII.pill,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  followLabel: {
    fontWeight: '600',
  },
  thoughtHitRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  thoughtHitBody: {
    flex: 1,
    minWidth: 0,
    gap: 6,
  },
  thoughtThumb: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: NATIVE_RADII.md,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    marginTop: 2,
  },
  countNote: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 6,
  },
  footerLoader: {
    paddingVertical: 16,
  },
  recentsContent: {
    paddingBottom: 112,
  },
  recentsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 8,
  },
  clearAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  recentsEmpty: {
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  recentAvatarsRail: {
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 14,
    gap: 14,
  },
  recentAvatarItem: {
    width: 60,
    alignItems: 'center',
    gap: 6,
  },
  recentAvatarLabel: {
    width: 60,
  },
  recentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 16,
    paddingRight: 8,
    minHeight: 48,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  recentRowMain: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
  },
  recentText: {
    flex: 1,
    minWidth: 0,
  },
  recentRemoveBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  quickTagsSection: {
    paddingHorizontal: 16,
    paddingTop: 20,
    gap: 10,
  },
  quickTagsLabel: {
    paddingBottom: 2,
  },
  quickTagsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
});

import { StyleSheet } from 'react-native';

import { CHROME_METRICS } from '@/components/navigation/bottom-chrome-policy';
import { NATIVE_RADII } from '@/components/ui';
import { Spacing } from '@/constants/theme';

export const HEADER_BAR_HEIGHT = 52;
export const TABS_HEIGHT = 46;

export const profileStyles = StyleSheet.create({
  container: {
    flex: 1,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.three,
    padding: Spacing.four,
  },
  content: {
    flexGrow: 1,
  },
  headerWrapper: {
    position: 'relative',
  },
  coverSlot: {
    width: '100%',
    zIndex: 1,
  },
  coverAnimated: {
    width: '100%',
    overflow: 'hidden',
  },
  coverImage: {
    width: '100%',
    height: '100%',
  },
  profileBody: {
    zIndex: 2,
  },
  avatarRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    paddingHorizontal: Spacing.three,
    marginTop: -40,
    zIndex: 3,
  },
  avatarAnimated: {
    zIndex: 3,
  },
  actionWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: Spacing.two,
    flexShrink: 1,
    paddingBottom: 2,
  },
  pillButton: {
    borderRadius: NATIVE_RADII.pill,
  },
  identity: {
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
    gap: 6,
  },
  profileName: {
    fontSize: 23,
    lineHeight: 28,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  bio: {
    marginTop: 2,
    lineHeight: 21,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 2,
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.four,
    marginTop: Spacing.two,
  },
  stat: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 4,
  },
  subscribePillWrap: {
    marginTop: Spacing.two,
    alignSelf: 'flex-start',
  },
  subscribePill: {
    borderRadius: NATIVE_RADII.pill,
  },
  creatorCardWrap: {
    marginTop: Spacing.three,
  },
  tabsPlaceholder: {
    marginTop: Spacing.three,
    minHeight: TABS_HEIGHT,
  },
  stickyTabsOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 40,
  },
  glassHeaderRoot: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 60,
  },
  glassHeaderSurface: {
    flex: 1,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  glassHeaderRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
  },
  headerSideSlot: {
    width: CHROME_METRICS.buttonSize,
    height: CHROME_METRICS.buttonSize,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerGlassTrigger: {
    width: CHROME_METRICS.buttonSize,
    height: CHROME_METRICS.buttonSize,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerRightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 8,
    minWidth: CHROME_METRICS.buttonSize,
  },
  stickyFollowPill: {
    height: 32,
    paddingHorizontal: 14,
    borderRadius: NATIVE_RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitleWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
    gap: 1,
  },
  iconPressed: {
    opacity: 0.72,
  },
  tabStateWrap: {
    paddingVertical: Spacing.four,
    paddingHorizontal: Spacing.three,
  },
  savedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  savedBody: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  savedMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
});

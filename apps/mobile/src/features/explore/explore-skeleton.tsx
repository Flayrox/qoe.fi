// =====================================================================
// 🦴 explore-skeleton.tsx — Squelettes calibrés pour Explorer
// =====================================================================
// Calibré à la géométrie réelle :
// - `ExploreSkeleton` : hero 16:10 + 3 lignes articles à miniature 72×72.
// - `ExploreResultsSkeleton` : 5 lignes résultats bord-à-bord hairline.
// 0 hex brut, 100 % jetons `@qoe/ui/native`.
// =====================================================================

import { StyleSheet, View } from 'react-native';

import {
  NATIVE_RADII,
  NativeSkeleton,
  SkeletonCircle,
  SkeletonText,
  useNativeTheme,
} from '@/components/ui';

export function ExploreSkeleton() {
  const { palette } = useNativeTheme();

  return (
    <View style={[styles.container, { backgroundColor: palette.background }]}>
      <View style={styles.heroWrap}>
        <NativeSkeleton width="100%" height={220} radius={NATIVE_RADII.lg} />
      </View>

      {[0, 1, 2].map((index) => (
        <View key={index} style={[styles.compactRow, { borderBottomColor: palette.border }]}>
          <View style={styles.compactLeft}>
            <View style={styles.byline}>
              <SkeletonCircle size={20} />
              <SkeletonText width="42%" />
            </View>
            <SkeletonText width="92%" />
            <SkeletonText width="68%" />
          </View>
          <NativeSkeleton width={72} height={72} radius={NATIVE_RADII.sm} />
        </View>
      ))}
    </View>
  );
}

export function ExploreResultsSkeleton({ count = 5 }: { count?: number }) {
  const { palette } = useNativeTheme();

  return (
    <View style={[styles.container, { backgroundColor: palette.background }]}>
      {Array.from({ length: count }, (_, index) => (
        <View key={index} style={[styles.compactRow, { borderBottomColor: palette.border }]}>
          <View style={styles.compactLeft}>
            <View style={styles.byline}>
              <SkeletonCircle size={20} />
              <SkeletonText width="38%" />
            </View>
            <SkeletonText width="88%" />
            <SkeletonText width="56%" />
          </View>
          <NativeSkeleton width={72} height={72} radius={NATIVE_RADII.sm} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  heroWrap: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 14,
  },
  compactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  compactLeft: {
    flex: 1,
    minWidth: 0,
    gap: 6,
  },
  byline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
});

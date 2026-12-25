// =====================================================================
// 🖼️ PostMedia — Médias d'une pensée (grille 1–4 + double-tap Like)
// =====================================================================
// - Rayon concentrique `NATIVE_RADII.md` (`14`), fond `surfaceElevated`,
//   bordure hairline `palette.border`, `recyclingKey` pour FlashList v2.
// - Grille propre 1 (16:9), 2 (côte-à-côte), 3 (gauche haute + 2 empilées),
//   4 (2×2).
// - Double-tap sur image → Like (`onDoubleTapLike`) + cœur central animé
//   (`SPRING_ELASTIC`, respecte `useReduceMotion()`) + `playHaptic('ToggleOn')`.
// - Simple tap → Lightbox multi-images (`images` + `initialIndex`).
// =====================================================================

import { Image } from 'expo-image';
import { Heart } from 'lucide-react-native';
import { useCallback, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { Lightbox, type LightboxImageItem } from '@/components/lightbox/lightbox';
import { NATIVE_RADII, useNativeTheme } from '@/components/ui';
import { useReduceMotion } from '@/hooks/use-user-settings';
import { playHaptic } from '@/lib/haptics';
import { SPRING_ELASTIC, TIMING_MICRO } from '@/lib/motion';

export interface PostMediaItem {
  id?: string;
  url: string;
  alt?: string | null;
}

export interface PostMediaProps {
  items: readonly PostMediaItem[];
  /** Appelé au double-tap sur une image (ne doit jamais dé-liker). */
  onDoubleTapLike?: () => void;
  /** Clé de recyclage optionnelle (ex. `post.id`). */
  recyclingKey?: string;
}

const GAP = 4;

export function PostMedia({ items, onDoubleTapLike, recyclingKey }: PostMediaProps) {
  const { palette } = useNativeTheme();
  const reduceMotion = useReduceMotion();
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const heartScale = useSharedValue(0);
  const heartOpacity = useSharedValue(0);

  const visibleItems = useMemo(
    () => items.filter((item) => Boolean(item.url && item.url.trim().length > 0)).slice(0, 4),
    [items]
  );

  const lightboxImages: LightboxImageItem[] = useMemo(
    () =>
      visibleItems.map((item) => ({
        uri: item.url,
        alt: item.alt ?? undefined,
      })),
    [visibleItems]
  );

  const triggerHeartBurst = useCallback(() => {
    playHaptic('ToggleOn');
    onDoubleTapLike?.();

    if (reduceMotion) {
      heartScale.value = 1;
      heartOpacity.value = withSequence(
        withTiming(1, { duration: 0 }),
        withDelay(350, withTiming(0, { duration: 100 }))
      );
      return;
    }

    heartScale.value = 0.5;
    heartOpacity.value = 1;
    heartScale.value = withSequence(
      withSpring(1.22, SPRING_ELASTIC),
      withSpring(1.0, SPRING_ELASTIC)
    );
    heartOpacity.value = withDelay(420, withTiming(0, TIMING_MICRO));
  }, [heartOpacity, heartScale, onDoubleTapLike, reduceMotion]);

  const heartAnimatedStyle = useAnimatedStyle(() => ({
    opacity: heartOpacity.value,
    transform: [{ scale: heartScale.value }],
  }));

  if (visibleItems.length === 0) return null;

  const renderTile = (item: PostMediaItem, index: number, tileStyle: object) => {
    const doubleTap = Gesture.Tap()
      .numberOfTaps(2)
      .maxDelay(260)
      .onEnd((_event, success) => {
        if (success && onDoubleTapLike) {
          scheduleOnRN(triggerHeartBurst);
        }
      });

    const singleTap = Gesture.Tap()
      .numberOfTaps(1)
      .onEnd((_event, success) => {
        if (success) {
          scheduleOnRN(setLightboxIndex, index);
        }
      });

    const gesture = onDoubleTapLike ? Gesture.Exclusive(doubleTap, singleTap) : singleTap;

    return (
      <GestureDetector key={item.id ?? `${item.url}-${index}`} gesture={gesture}>
        <View
          style={[
            styles.tile,
            tileStyle,
            {
              backgroundColor: palette.surfaceElevated,
              borderColor: palette.border,
            },
          ]}
          accessibilityRole="imagebutton"
          accessibilityLabel={item.alt ?? undefined}
        >
          <Image
            source={{ uri: item.url }}
            recyclingKey={`${recyclingKey ?? item.url}-${index}`}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={180}
          />
        </View>
      </GestureDetector>
    );
  };

  return (
    <View style={styles.wrap}>
      {visibleItems.length === 1 ? (
        <View style={styles.singleWrap}>
          {renderTile(visibleItems[0]!, 0, styles.singleTile)}
        </View>
      ) : visibleItems.length === 2 ? (
        <View style={styles.rowWrap}>
          {renderTile(visibleItems[0]!, 0, styles.halfTile)}
          {renderTile(visibleItems[1]!, 1, styles.halfTile)}
        </View>
      ) : visibleItems.length === 3 ? (
        <View style={styles.threeWrap}>
          <View style={styles.threeLeft}>{renderTile(visibleItems[0]!, 0, styles.fillTile)}</View>
          <View style={styles.threeRight}>
            {renderTile(visibleItems[1]!, 1, styles.fillTile)}
            {renderTile(visibleItems[2]!, 2, styles.fillTile)}
          </View>
        </View>
      ) : (
        <View style={styles.gridWrap}>
          <View style={styles.rowWrap}>
            {renderTile(visibleItems[0]!, 0, styles.quadTile)}
            {renderTile(visibleItems[1]!, 1, styles.quadTile)}
          </View>
          <View style={styles.rowWrap}>
            {renderTile(visibleItems[2]!, 2, styles.quadTile)}
            {renderTile(visibleItems[3]!, 3, styles.quadTile)}
          </View>
        </View>
      )}

      {/* Cœur central animé (double-tap) */}
      {onDoubleTapLike ? (
        <Animated.View pointerEvents="none" style={[styles.heartOverlay, heartAnimatedStyle]}>
          <View style={[styles.heartScrim, { backgroundColor: palette.mediaScrim }]}>
            <Heart
              size={44}
              color={palette.engagementLike}
              fill={palette.engagementLike}
              strokeWidth={2}
            />
          </View>
        </Animated.View>
      ) : null}

      <Lightbox
        visible={lightboxIndex !== null}
        images={lightboxImages}
        initialIndex={lightboxIndex ?? 0}
        onClose={() => setLightboxIndex(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'relative',
    marginTop: 8,
    borderRadius: NATIVE_RADII.md,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  tile: {
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  singleWrap: {
    width: '100%',
  },
  singleTile: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: NATIVE_RADII.md,
    borderCurve: 'continuous',
  },
  rowWrap: {
    flexDirection: 'row',
    gap: GAP,
  },
  halfTile: {
    flex: 1,
    aspectRatio: 4 / 3,
  },
  threeWrap: {
    flexDirection: 'row',
    gap: GAP,
    aspectRatio: 16 / 10,
  },
  threeLeft: {
    flex: 1,
  },
  threeRight: {
    flex: 1,
    gap: GAP,
  },
  gridWrap: {
    gap: GAP,
  },
  quadTile: {
    flex: 1,
    aspectRatio: 4 / 3,
  },
  fillTile: {
    flex: 1,
  },
  heartOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heartScrim: {
    width: 78,
    height: 78,
    borderRadius: 39,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

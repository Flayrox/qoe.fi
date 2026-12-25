// =====================================================================
// 🖼️ Lightbox — Visionneuse plein écran multi-images (Reanimated 4 + RNGH 2)
// =====================================================================
// Sans `react-native-zoom-toolkit` (incompatibilité Reanimated 4) :
// - Pager horizontal multi-images avec compteur `1/4` (`tabular-nums`).
// - `Gesture.Simultaneous(Pinch, Pan)` + double-tap 1× ↔ 2,5× au point
//   touché + swipe vertical vers le bas pour fermer avec fondu progressif
//   du backdrop noir.
// - Safe-area dynamique (`useSafeAreaInsets().top`), 100 % Lucide, 0 hex
//   brut, respect `useReduceMotion()`, fonctionne sur iOS, Android et Web.
// =====================================================================

import { Image } from 'expo-image';
import { ChevronLeft, ChevronRight, X } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
  type ListRenderItemInfo,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { nativeTokens } from '@qoe/theme/native';
import { NATIVE_RADII, NativeGlassSurface, NativeText, useNativeTheme } from '@qoe/ui/native';

import { useReduceMotion } from '@/hooks/use-user-settings';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';
import { resolveMotionDuration, SPRING_DISMISS, SPRING_FLUID, TIMING_MICRO } from '@/lib/motion';

export interface LightboxImageItem {
  uri: string;
  alt?: string | null;
}

export interface LightboxProps {
  visible: boolean;
  /** Image unique (rétro-compatibilité avec `post-content.tsx`, etc.). */
  uri?: string;
  alt?: string | null;
  /** Galerie multi-images (prioritaire sur `uri` lorsqu'elle n'est pas vide). */
  images?: readonly LightboxImageItem[];
  /** Index initial en mode multi-images (défaut : 0). */
  initialIndex?: number;
  onClose: () => void;
}

const MAX_ZOOM = 4;
const DOUBLE_TAP_ZOOM = 2.5;
const DISMISS_DISTANCE = 100;
const DISMISS_VELOCITY = 650;

function clampWorklet(value: number, min: number, max: number): number {
  'worklet';
  return Math.min(Math.max(value, min), max);
}

function ZoomableSlide({
  item,
  width,
  height,
  isActive,
  reduceMotion,
  backdropOpacity,
  onZoomChange,
  onToggleChrome,
  onDismiss,
}: {
  item: LightboxImageItem;
  width: number;
  height: number;
  isActive: boolean;
  reduceMotion: boolean;
  backdropOpacity: SharedValue<number>;
  onZoomChange: (zoomed: boolean) => void;
  onToggleChrome: () => void;
  onDismiss: () => void;
}) {
  const [zoomed, setZoomed] = useState(false);

  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const savedX = useSharedValue(0);
  const savedY = useSharedValue(0);
  const dismissY = useSharedValue(0);

  const reportZoom = useCallback(
    (nextZoomed: boolean) => {
      setZoomed(nextZoomed);
      onZoomChange(nextZoomed);
    },
    [onZoomChange]
  );

  // Réinitialise le zoom lorsqu'on change d'image dans la galerie.
  useEffect(() => {
    if (!isActive) {
      scale.value = 1;
      savedScale.value = 1;
      translateX.value = 0;
      translateY.value = 0;
      savedX.value = 0;
      savedY.value = 0;
      dismissY.value = 0;
      setZoomed(false);
    }
  }, [isActive, scale, savedScale, translateX, translateY, savedX, savedY, dismissY]);

  const pinchGesture = Gesture.Pinch()
    .onStart(() => {
      savedScale.value = scale.value;
      savedX.value = translateX.value;
      savedY.value = translateY.value;
    })
    .onUpdate((event) => {
      const nextScale = clampWorklet(savedScale.value * event.scale, 0.85, MAX_ZOOM + 0.5);
      scale.value = nextScale;
      const focalX = event.focalX - width / 2;
      const focalY = event.focalY - height / 2;
      const ratio = nextScale / savedScale.value;
      const maxX = Math.max(0, (width * (nextScale - 1)) / 2);
      const maxY = Math.max(0, (height * (nextScale - 1)) / 2);
      translateX.value = clampWorklet(savedX.value * ratio + focalX * (1 - ratio), -maxX, maxX);
      translateY.value = clampWorklet(savedY.value * ratio + focalY * (1 - ratio), -maxY, maxY);
    })
    .onEnd(() => {
      const clampedScale = clampWorklet(scale.value, 1, MAX_ZOOM);
      const isNowZoomed = clampedScale > 1.04;
      const targetScale = isNowZoomed ? clampedScale : 1;
      const maxX = Math.max(0, (width * (targetScale - 1)) / 2);
      const maxY = Math.max(0, (height * (targetScale - 1)) / 2);
      const targetX = isNowZoomed ? clampWorklet(translateX.value, -maxX, maxX) : 0;
      const targetY = isNowZoomed ? clampWorklet(translateY.value, -maxY, maxY) : 0;

      if (reduceMotion) {
        scale.value = targetScale;
        translateX.value = targetX;
        translateY.value = targetY;
      } else {
        scale.value = withSpring(targetScale, SPRING_FLUID);
        translateX.value = withSpring(targetX, SPRING_FLUID);
        translateY.value = withSpring(targetY, SPRING_FLUID);
      }
      savedScale.value = targetScale;
      savedX.value = targetX;
      savedY.value = targetY;
      scheduleOnRN(reportZoom, isNowZoomed);
    });

  // Pan en mode zoomé (désactivé à 1× pour laisser le pager horizontal libre).
  const zoomPanGesture = Gesture.Pan()
    .enabled(zoomed)
    .onStart(() => {
      savedX.value = translateX.value;
      savedY.value = translateY.value;
    })
    .onUpdate((event) => {
      const maxX = Math.max(0, (width * (scale.value - 1)) / 2);
      const maxY = Math.max(0, (height * (scale.value - 1)) / 2);
      translateX.value = clampWorklet(savedX.value + event.translationX, -maxX, maxX);
      translateY.value = clampWorklet(savedY.value + event.translationY, -maxY, maxY);
    })
    .onEnd(() => {
      savedX.value = translateX.value;
      savedY.value = translateY.value;
    });

  // Swipe vertical vers le bas à 1× pour fermer avec fondu progressif du backdrop.
  const dismissPanGesture = Gesture.Pan()
    .enabled(!zoomed)
    .activeOffsetY(14)
    .failOffsetX([-18, 18])
    .onUpdate((event) => {
      const dy = Math.max(0, event.translationY);
      dismissY.value = dy;
      backdropOpacity.value = interpolate(dy, [0, 280], [1, 0.12], Extrapolation.CLAMP);
    })
    .onEnd((event) => {
      if (event.translationY > DISMISS_DISTANCE || event.velocityY > DISMISS_VELOCITY) {
        const duration = resolveMotionDuration(160, reduceMotion, 0);
        backdropOpacity.value = withTiming(0, { ...TIMING_MICRO, duration });
        dismissY.value = withTiming(height * 0.65, { ...TIMING_MICRO, duration }, (finished) => {
          if (finished) scheduleOnRN(onDismiss);
        });
        return;
      }
      backdropOpacity.value = withTiming(1, {
        ...TIMING_MICRO,
        duration: resolveMotionDuration(160, reduceMotion, 0),
      });
      dismissY.value = reduceMotion
        ? withTiming(0, { duration: 0 })
        : withSpring(0, SPRING_DISMISS);
    });

  // Double-tap : zoom 1× ↔ 2,5× centré sur le point touché.
  const doubleTapGesture = Gesture.Tap()
    .numberOfTaps(2)
    .maxDuration(250)
    .onEnd((event, success) => {
      if (!success) return;
      if (scale.value > 1.05) {
        if (reduceMotion) {
          scale.value = 1;
          translateX.value = 0;
          translateY.value = 0;
        } else {
          scale.value = withSpring(1, SPRING_FLUID);
          translateX.value = withSpring(0, SPRING_FLUID);
          translateY.value = withSpring(0, SPRING_FLUID);
        }
        savedScale.value = 1;
        savedX.value = 0;
        savedY.value = 0;
        scheduleOnRN(reportZoom, false);
      } else {
        const tapOffsetX = event.x - width / 2;
        const tapOffsetY = event.y - height / 2;
        const maxX = (width * (DOUBLE_TAP_ZOOM - 1)) / 2;
        const maxY = (height * (DOUBLE_TAP_ZOOM - 1)) / 2;
        const targetX = clampWorklet(-tapOffsetX * (DOUBLE_TAP_ZOOM - 1), -maxX, maxX);
        const targetY = clampWorklet(-tapOffsetY * (DOUBLE_TAP_ZOOM - 1), -maxY, maxY);
        if (reduceMotion) {
          scale.value = DOUBLE_TAP_ZOOM;
          translateX.value = targetX;
          translateY.value = targetY;
        } else {
          scale.value = withSpring(DOUBLE_TAP_ZOOM, SPRING_FLUID);
          translateX.value = withSpring(targetX, SPRING_FLUID);
          translateY.value = withSpring(targetY, SPRING_FLUID);
        }
        savedScale.value = DOUBLE_TAP_ZOOM;
        savedX.value = targetX;
        savedY.value = targetY;
        scheduleOnRN(reportZoom, true);
      }
    });

  const singleTapGesture = Gesture.Tap()
    .numberOfTaps(1)
    .onEnd((_event, success) => {
      if (success) {
        scheduleOnRN(onToggleChrome);
      }
    });

  const composedGesture = Gesture.Simultaneous(
    pinchGesture,
    zoomPanGesture,
    dismissPanGesture,
    Gesture.Exclusive(doubleTapGesture, singleTapGesture)
  );

  const imageAnimatedStyle = useAnimatedStyle(() => {
    const dismissScale = interpolate(dismissY.value, [0, 300], [1, 0.88], Extrapolation.CLAMP);
    return {
      transform: [
        { translateX: translateX.value },
        { translateY: translateY.value + dismissY.value },
        { scale: scale.value * dismissScale },
      ],
    };
  });

  return (
    <GestureDetector gesture={composedGesture}>
      <Animated.View style={[styles.slide, { width, height }, imageAnimatedStyle]}>
        <Image
          source={{ uri: item.uri }}
          accessibilityLabel={item.alt ?? undefined}
          style={styles.image}
          contentFit="contain"
          transition={120}
        />
      </Animated.View>
    </GestureDetector>
  );
}

export function Lightbox({ visible, uri, alt, images, initialIndex = 0, onClose }: LightboxProps) {
  const { palette } = useNativeTheme();
  const reduceMotion = useReduceMotion();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();

  const items = useMemo<readonly LightboxImageItem[]>(() => {
    if (images && images.length > 0) return images;
    if (uri) return [{ uri, alt }];
    return [];
  }, [images, uri, alt]);

  const safeInitialIndex = Math.max(0, Math.min(initialIndex, Math.max(0, items.length - 1)));
  const [activeIndex, setActiveIndex] = useState(safeInitialIndex);
  const [isZoomed, setIsZoomed] = useState(false);
  const [chromeVisible, setChromeVisible] = useState(true);
  const [showAlt, setShowAlt] = useState(false);
  const listRef = useRef<FlatList<LightboxImageItem>>(null);
  const backdropOpacity = useSharedValue(1);

  useEffect(() => {
    if (!visible) return;
    setActiveIndex(safeInitialIndex);
    setIsZoomed(false);
    setChromeVisible(true);
    setShowAlt(false);
    backdropOpacity.value = 1;
  }, [visible, safeInitialIndex, backdropOpacity]);

  const handleClose = useCallback(() => {
    playHaptic('Light');
    onClose();
  }, [onClose]);

  const goToIndex = useCallback(
    (next: number) => {
      const clamped = Math.max(0, Math.min(next, items.length - 1));
      setActiveIndex(clamped);
      setIsZoomed(false);
      listRef.current?.scrollToIndex({ index: clamped, animated: !reduceMotion });
    },
    [items.length, reduceMotion]
  );

  // Raccourcis clavier sur Web (Échap, Flèche gauche/droite).
  useEffect(() => {
    if (!visible || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        handleClose();
      } else if (event.key === 'ArrowLeft' && activeIndex > 0) {
        goToIndex(activeIndex - 1);
      } else if (event.key === 'ArrowRight' && activeIndex < items.length - 1) {
        goToIndex(activeIndex + 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [visible, activeIndex, items.length, handleClose, goToIndex]);

  const handleMomentumEnd = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (width <= 0) return;
      const next = Math.round(event.nativeEvent.contentOffset.x / width);
      if (next !== activeIndex && next >= 0 && next < items.length) {
        setActiveIndex(next);
        setIsZoomed(false);
      }
    },
    [width, activeIndex, items.length]
  );

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.value,
  }));

  const currentItem = items[activeIndex];
  const currentAlt = currentItem?.alt;

  if (!visible || items.length === 0) return null;

  const renderSlide = ({ item, index }: ListRenderItemInfo<LightboxImageItem>) => (
    <ZoomableSlide
      item={item}
      width={width}
      height={height}
      isActive={index === activeIndex}
      reduceMotion={reduceMotion}
      backdropOpacity={backdropOpacity}
      onZoomChange={setIsZoomed}
      onToggleChrome={() => setChromeVisible((prev) => !prev)}
      onDismiss={handleClose}
    />
  );

  return (
    <Modal
      visible={visible}
      transparent
      animationType={reduceMotion ? 'none' : 'fade'}
      onRequestClose={handleClose}
      statusBarTranslucent
    >
      <GestureHandlerRootView style={styles.root}>
        {/* Fond noir OLED pur avec fondu progressif au swipe-down (zéro hex brut). */}
        <Animated.View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: nativeTokens.dark.background },
            backdropStyle,
          ]}
        />

        <FlatList
          ref={listRef}
          data={items}
          keyExtractor={(item, idx) => `${item.uri}-${idx}`}
          renderItem={renderSlide}
          horizontal
          pagingEnabled
          scrollEnabled={!isZoomed && items.length > 1}
          showsHorizontalScrollIndicator={false}
          initialScrollIndex={safeInitialIndex}
          getItemLayout={(_, index) => ({ length: width, offset: width * index, index })}
          onMomentumScrollEnd={handleMomentumEnd}
          windowSize={3}
          removeClippedSubviews={Platform.OS !== 'web'}
        />

        {chromeVisible ? (
          <>
            {/* Barre supérieure alignée sur `insets.top` */}
            <View pointerEvents="box-none" style={[styles.topBar, { top: insets.top + 8 }]}>
              <View style={styles.topLeft}>
                {currentAlt ? (
                  <Pressable
                    onPress={() => setShowAlt((v) => !v)}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={t('lightbox.alt_toggle', 'Afficher le texte alternatif')}
                  >
                    <NativeGlassSurface
                      tier="chrome"
                      colorScheme="dark"
                      borderRadius={NATIVE_RADII.pill}
                      style={styles.pillButton}
                    >
                      <NativeText variant="micro" tone="onMedia" scale={false}>
                        ALT
                      </NativeText>
                    </NativeGlassSurface>
                  </Pressable>
                ) : null}
              </View>

              {items.length > 1 ? (
                <NativeGlassSurface
                  tier="chrome"
                  colorScheme="dark"
                  borderRadius={NATIVE_RADII.pill}
                  style={styles.counterPill}
                >
                  <NativeText variant="counter" tone="onMedia" tabularNums>
                    {activeIndex + 1}/{items.length}
                  </NativeText>
                </NativeGlassSurface>
              ) : null}

              <View style={styles.topRight}>
                <Pressable
                  onPress={handleClose}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={t('common.close', 'Fermer')}
                >
                  <NativeGlassSurface
                    tier="chrome"
                    colorScheme="dark"
                    borderRadius={NATIVE_RADII.pill}
                    style={styles.closeButton}
                  >
                    <X size={20} color={palette.onMedia} strokeWidth={2.2} />
                  </NativeGlassSurface>
                </Pressable>
              </View>
            </View>

            {/* Chevrons discrets pour la navigation multi-images sur Web */}
            {Platform.OS === 'web' && items.length > 1 ? (
              <>
                {activeIndex > 0 ? (
                  <Pressable
                    onPress={() => goToIndex(activeIndex - 1)}
                    accessibilityRole="button"
                    accessibilityLabel={t('lightbox.previous', 'Image précédente')}
                    style={[styles.webNav, styles.webNavLeft]}
                  >
                    <NativeGlassSurface
                      tier="chrome"
                      colorScheme="dark"
                      borderRadius={NATIVE_RADII.pill}
                      style={styles.closeButton}
                    >
                      <ChevronLeft size={22} color={palette.onMedia} strokeWidth={2.2} />
                    </NativeGlassSurface>
                  </Pressable>
                ) : null}
                {activeIndex < items.length - 1 ? (
                  <Pressable
                    onPress={() => goToIndex(activeIndex + 1)}
                    accessibilityRole="button"
                    accessibilityLabel={t('lightbox.next', 'Image suivante')}
                    style={[styles.webNav, styles.webNavRight]}
                  >
                    <NativeGlassSurface
                      tier="chrome"
                      colorScheme="dark"
                      borderRadius={NATIVE_RADII.pill}
                      style={styles.closeButton}
                    >
                      <ChevronRight size={22} color={palette.onMedia} strokeWidth={2.2} />
                    </NativeGlassSurface>
                  </Pressable>
                ) : null}
              </>
            ) : null}

            {showAlt && currentAlt ? (
              <View style={[styles.altWrap, { bottom: Math.max(insets.bottom, 16) + 8 }]}>
                <NativeGlassSurface
                  tier="chrome"
                  colorScheme="dark"
                  borderRadius={NATIVE_RADII.md}
                  style={styles.altCard}
                >
                  <NativeText variant="footnote" tone="onMedia">
                    {currentAlt}
                  </NativeText>
                </NativeGlassSurface>
              </View>
            ) : null}
          </>
        ) : null}
      </GestureHandlerRootView>
    </Modal>
  );
}

export interface LightboxState {
  uri?: string;
  alt?: string | null;
  images?: readonly LightboxImageItem[];
  initialIndex?: number;
}

/** Hook util : état d'ouverture de la lightbox (mono ou multi-images). */
export function useLightbox() {
  const [state, setState] = useState<LightboxState | null>(null);
  return {
    open: (
      uriOrImages: string | readonly LightboxImageItem[],
      altOrIndex?: string | null | number
    ) => {
      if (typeof uriOrImages === 'string') {
        setState({ uri: uriOrImages, alt: typeof altOrIndex === 'string' ? altOrIndex : null });
      } else {
        setState({
          images: uriOrImages,
          initialIndex: typeof altOrIndex === 'number' ? altOrIndex : 0,
        });
      }
    },
    close: () => setState(null),
    props: state,
  };
}

export function LightboxHost({
  state,
  onClose,
}: {
  state: LightboxState | null;
  onClose: () => void;
}) {
  return state ? (
    <Lightbox
      visible={Boolean(state)}
      uri={state.uri}
      alt={state.alt}
      images={state.images}
      initialIndex={state.initialIndex}
      onClose={onClose}
    />
  ) : null;
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  slide: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  image: {
    width: '100%',
    height: '100%',
  },
  topBar: {
    position: 'absolute',
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 20,
  },
  topLeft: {
    minWidth: 44,
    alignItems: 'flex-start',
  },
  topRight: {
    minWidth: 44,
    alignItems: 'flex-end',
  },
  closeButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillButton: {
    minHeight: 32,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  counterPill: {
    minHeight: 32,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  webNav: {
    position: 'absolute',
    top: '50%',
    marginTop: -22,
    zIndex: 20,
  },
  webNavLeft: {
    left: 16,
  },
  webNavRight: {
    right: 16,
  },
  altWrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 20,
  },
  altCard: {
    padding: 14,
  },
});

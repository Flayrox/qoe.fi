import { useSegments } from 'expo-router';
import { useCallback, useEffect, useMemo, useState, type PropsWithChildren } from 'react';
import { Platform, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useNativeTheme } from '@/components/ui';
import { Sidebar } from '@/features/sidebar/sidebar';
import { useReduceMotion } from '@/hooks/use-user-settings';
import { SPRING_FLUID } from '@/lib/motion';

import { DrawerContext, drawerController } from './drawer-context';

// Drawer deck unique (façon X) : la sidebar vit en arrière-plan (zIndex 1) et
// l'écran principal se décale pour la révéler.
// - Rayons continus constants dès le repos (48pt sur iPhone Face ID, 28pt Android,
//   0 sur écrans à coins carrés) : zéro morphing carré → arrondi à l'ouverture.
// - Swipe droite ouvert sur toute la largeur des routes racine `(tabs)` (hors zone
//   basse de la LiquidTabBar) avec seuils souples façon X/Discord.
// - Désactivé sur tous les écrans poussés pour laisser swipe-back iOS et
//   Predictive Back Android 100 % libres.
const DECK_RADIUS_IOS_ROUNDED = 48;
const DECK_RADIUS_ANDROID = 28;
const OPEN_VELOCITY_THRESHOLD = 220;
const CLOSE_VELOCITY_THRESHOLD = 220;
const OPEN_PROGRESS_THRESHOLD = 0.22;
const CLOSE_PROGRESS_THRESHOLD = 0.78;
const SHADOW_OPEN = 0.16;
const SHADOW_RADIUS = 12;
const SHADOW_OFFSET_X = -4;
const SIDEBAR_REST_OPACITY = 0.45;
const SIDEBAR_REST_SCALE = 0.97;
const POP_END = 0.65;

function clamp(value: number, min: number, max: number) {
  'worklet';
  return Math.min(Math.max(value, min), max);
}

export function AppDrawer({ children }: PropsWithChildren) {
  const { palette } = useNativeTheme();
  const reduceMotion = useReduceMotion();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const segments = useSegments();

  const progress = useSharedValue(0);
  const startProgress = useSharedValue(0);
  const [isDrawerActive, setIsDrawerActive] = useState(false);

  const drawerOffset = Math.min(width * 0.78, 340);
  const isOnTabsRoot = segments[0] === '(tabs)';
  // Coins arrondis continus déjà présents au repos (invisibles sous la lunette physique
  // sur iPhone Face ID / Dynamic Island, immédiatement propres dès le premier pixel glissé).
  const deckRadius =
    Platform.OS === 'ios'
      ? insets.top > 30
        ? DECK_RADIUS_IOS_ROUNDED
        : 0
      : Platform.OS === 'android'
        ? DECK_RADIUS_ANDROID
        : 0;
  const tabBarGuardHeight = Math.max(96, insets.bottom + 72);

  useAnimatedReaction(
    () => progress.value > 0.01,
    (active, previous) => {
      if (active !== previous) {
        runOnJS(setIsDrawerActive)(active);
      }
    }
  );

  const openDrawer = useCallback(() => {
    progress.value = reduceMotion ? withTiming(1, { duration: 0 }) : withSpring(1, SPRING_FLUID);
  }, [progress, reduceMotion]);

  const closeDrawer = useCallback(() => {
    progress.value = reduceMotion ? withTiming(0, { duration: 0 }) : withSpring(0, SPRING_FLUID);
  }, [progress, reduceMotion]);

  useEffect(() => {
    drawerController.openDrawer = openDrawer;
    drawerController.closeDrawer = closeDrawer;
    return () => {
      drawerController.openDrawer = () => {};
      drawerController.closeDrawer = () => {};
    };
  }, [openDrawer, closeDrawer]);

  // Si l'utilisateur quitte `(tabs)` alors que le tiroir était ouvert, on referme proprement.
  useEffect(() => {
    if (!isOnTabsRoot && isDrawerActive) {
      closeDrawer();
    }
  }, [isOnTabsRoot, isDrawerActive, closeDrawer]);

  const value = useMemo(
    () => ({ openDrawer, closeDrawer, progress }),
    [openDrawer, closeDrawer, progress]
  );

  const canvasStyle = useAnimatedStyle(() => {
    const shadowOpacity = interpolate(
      progress.value,
      [0, 0.12, 1],
      [0, SHADOW_OPEN, SHADOW_OPEN],
      Extrapolation.CLAMP
    );
    return {
      borderRadius: deckRadius,
      shadowOpacity,
      elevation: progress.value > 0.01 ? 12 : 0,
      transform: [{ translateX: interpolate(progress.value, [0, 1], [0, drawerOffset]) }],
    };
  }, [deckRadius, drawerOffset]);

  const deckClipStyle = useMemo(
    () => ({
      borderRadius: deckRadius,
      overflow: (deckRadius > 0 ? 'hidden' : isDrawerActive ? 'hidden' : 'visible') as
        'hidden' | 'visible',
    }),
    [deckRadius, isDrawerActive]
  );

  const deckContentStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 1], [1, 0.45], Extrapolation.CLAMP),
  }));

  const sidebarStyle = useAnimatedStyle(() => ({
    opacity: interpolate(
      progress.value,
      [0, POP_END],
      [SIDEBAR_REST_OPACITY, 1],
      Extrapolation.CLAMP
    ),
    transform: [
      {
        scale: interpolate(
          progress.value,
          [0, POP_END],
          [SIDEBAR_REST_SCALE, 1],
          Extrapolation.CLAMP
        ),
      },
    ],
  }));

  const panGesture = useMemo(() => {
    const gesture = Gesture.Pan()
      .enabled(isOnTabsRoot || isDrawerActive)
      .failOffsetY([-10, 10])
      .onTouchesDown((event, manager) => {
        // Fermé : swipe droite actif sur toute la largeur des onglets racine,
        // sauf sur la zone basse réservée au scrub horizontal de la LiquidTabBar.
        const touchY = event.allTouches[0]?.y ?? 0;
        if (progress.value < 0.5 && touchY > height - tabBarGuardHeight) {
          manager.fail();
        }
      })
      .onStart(() => {
        'worklet';
        startProgress.value = progress.value;
      })
      .onUpdate((event) => {
        'worklet';
        if (drawerOffset <= 0) return;
        progress.value = clamp(startProgress.value + event.translationX / drawerOffset, 0, 1);
      })
      .onEnd((event) => {
        'worklet';
        const wasMostlyOpen = startProgress.value > 0.5;
        let shouldOpen: boolean;
        if (event.velocityX > OPEN_VELOCITY_THRESHOLD) {
          shouldOpen = true;
        } else if (event.velocityX < -CLOSE_VELOCITY_THRESHOLD) {
          shouldOpen = false;
        } else {
          shouldOpen =
            progress.value > (wasMostlyOpen ? CLOSE_PROGRESS_THRESHOLD : OPEN_PROGRESS_THRESHOLD);
        }
        if (reduceMotion) {
          progress.value = withTiming(shouldOpen ? 1 : 0, { duration: 0 });
        } else {
          progress.value = withSpring(shouldOpen ? 1 : 0, {
            ...SPRING_FLUID,
            velocity: drawerOffset > 0 ? event.velocityX / drawerOffset : 0,
          });
        }
      });

    // Fermé : activation uniquement vers la droite (18px) pour ne pas gêner
    // les gestes swipe-gauche (notifications / carrousels) ; ouvert : les deux sens.
    return isDrawerActive ? gesture.activeOffsetX([-14, 14]) : gesture.activeOffsetX(18);
  }, [
    isOnTabsRoot,
    isDrawerActive,
    drawerOffset,
    height,
    tabBarGuardHeight,
    progress,
    startProgress,
    reduceMotion,
  ]);

  return (
    <DrawerContext.Provider value={value}>
      <View style={[styles.container, { backgroundColor: palette.sidebar }]}>
        {/* 1. Sidecar en arrière-plan. Taper en dehors du deck ferme le drawer. */}
        <View style={styles.sidecarContainer}>
          <Pressable style={styles.sidecarPressable} onPress={closeDrawer}>
            <Animated.View style={[styles.sidecarInner, sidebarStyle]} pointerEvents="box-none">
              <Sidebar />
            </Animated.View>
          </Pressable>
        </View>

        {/* 2. Écran principal (deck) : coins continus déjà arrondis, ombre uniquement quand ouvert. */}
        <Animated.View style={[styles.deckShadow, { shadowColor: palette.shadow }, canvasStyle]}>
          <View style={[styles.deck, { backgroundColor: palette.background }, deckClipStyle]}>
            <GestureDetector gesture={panGesture}>
              <View style={styles.deckSurface}>
                <Animated.View style={[styles.deckContent, deckContentStyle]}>
                  {children}
                </Animated.View>

                {/* Bloqueur de clics géré par prop React (zéro pointerEvents dans useAnimatedStyle). */}
                <View
                  style={styles.deckBlockerOverlay}
                  pointerEvents={isDrawerActive ? 'auto' : 'none'}
                >
                  {isDrawerActive ? (
                    <Pressable style={StyleSheet.absoluteFill} onPress={closeDrawer} />
                  ) : null}
                </View>
              </View>
            </GestureDetector>
          </View>
        </Animated.View>
      </View>
    </DrawerContext.Provider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  deckBlockerOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 999,
    backgroundColor: 'transparent',
  },
  sidecarContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 1,
  },
  sidecarPressable: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  sidecarInner: {
    flex: 1,
  },
  deckShadow: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 2,
    borderCurve: 'continuous',
    shadowOffset: { width: SHADOW_OFFSET_X, height: 0 },
    shadowRadius: SHADOW_RADIUS,
  },
  deck: {
    flex: 1,
    borderCurve: 'continuous',
  },
  deckSurface: {
    flex: 1,
  },
  deckContent: {
    flex: 1,
  },
});

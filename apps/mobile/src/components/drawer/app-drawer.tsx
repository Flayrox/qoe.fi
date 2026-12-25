import { useSegments } from 'expo-router';
import { useCallback, useEffect, useMemo, useState, type PropsWithChildren } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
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

import { useNativeTheme } from '@/components/ui';
import { Sidebar } from '@/features/sidebar/sidebar';
import { useReduceMotion } from '@/hooks/use-user-settings';
import { SPRING_FLUID } from '@/lib/motion';

import { DrawerContext, drawerController } from './drawer-context';

// Drawer deck unique (façon X) : la sidebar vit en arrière-plan (zIndex 1) et
// l'écran principal se décale pour la révéler.
// - Au repos (progress === 0) : rayon 0, élévation 0, aucun clip ni ombre.
// - Ouvert (progress === 1) : rayon interpolé jusqu'à 36 + ombre douce.
// - Geste bord gauche limité aux routes racine `(tabs)` (EDGE_SWIPE_WIDTH = 28)
//   pour laisser le Predictive Back Android et le swipe-back iOS 100 % libres
//   sur tous les écrans poussés.
const EDGE_SWIPE_WIDTH = 28;
const DECK_RADIUS = 36;
const SHADOW_OPEN = 0.14;
const SHADOW_RADIUS = 10;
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
  const { width } = useWindowDimensions();
  const segments = useSegments();

  const progress = useSharedValue(0);
  const startProgress = useSharedValue(0);
  const [isDrawerActive, setIsDrawerActive] = useState(false);

  const drawerOffset = Math.min(width * 0.78, 340);
  const isOnTabsRoot = segments[0] === '(tabs)';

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
    const radius = interpolate(progress.value, [0, 1], [0, DECK_RADIUS], Extrapolation.CLAMP);
    const shadowOpacity = interpolate(
      progress.value,
      [0, 0.15, 1],
      [0, SHADOW_OPEN, SHADOW_OPEN],
      Extrapolation.CLAMP
    );
    return {
      borderRadius: radius,
      shadowOpacity,
      elevation: progress.value > 0.01 ? 12 : 0,
      transform: [{ translateX: interpolate(progress.value, [0, 1], [0, drawerOffset]) }],
    };
  });

  const deckClipStyle = useAnimatedStyle(() => ({
    borderRadius: interpolate(progress.value, [0, 1], [0, DECK_RADIUS], Extrapolation.CLAMP),
  }));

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
        // Fermé : seul un swipe depuis le bord gauche (28px) ouvre le drawer.
        // Ouvert : le geste est actif partout sur le canvas pour le refermer.
        const touchX = event.allTouches[0]?.x ?? 0;
        if (progress.value < 0.5 && touchX > EDGE_SWIPE_WIDTH) {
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
        const shouldOpen = event.velocityX > 500 || progress.value > 0.4;
        if (reduceMotion) {
          progress.value = withTiming(shouldOpen ? 1 : 0, { duration: 0 });
        } else {
          progress.value = withSpring(shouldOpen ? 1 : 0, {
            ...SPRING_FLUID,
            velocity: drawerOffset > 0 ? event.velocityX / drawerOffset : 0,
          });
        }
      });

    // Fermé : activation uniquement vers la droite (14px) pour ne pas bloquer
    // les gestes swipe-gauche des lignes ; ouvert : les deux sens.
    return isDrawerActive ? gesture.activeOffsetX([-14, 14]) : gesture.activeOffsetX(14);
  }, [isOnTabsRoot, isDrawerActive, drawerOffset, progress, startProgress, reduceMotion]);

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

        {/* 2. Écran principal (deck) : aucun clip ni ombre au repos (progress === 0). */}
        <Animated.View style={[styles.deckShadow, { shadowColor: palette.shadow }, canvasStyle]}>
          <Animated.View
            style={[
              styles.deck,
              {
                backgroundColor: palette.background,
                overflow: isDrawerActive ? 'hidden' : 'visible',
              },
              deckClipStyle,
            ]}
          >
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
          </Animated.View>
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

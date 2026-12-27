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
  type WithSpringConfig,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { isStudioRootRoute } from '@/components/navigation/bottom-chrome-policy';
import { useNativeTheme } from '@/components/ui';
import { Sidebar } from '@/features/sidebar/sidebar';
import { useReduceMotion } from '@/hooks/use-user-settings';
import { playHaptic } from '@/lib/haptics';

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
const RUBBER_BAND_MAX = 0.085;
const RUBBER_BAND_COEFF = 0.28;
const SHADOW_OPEN = 0.18;
const SHADOW_RADIUS = 14;
const SHADOW_OFFSET_X = -6;
const SCRIM_DARK = 0.46;
const SCRIM_LIGHT = 0.48;
const SIDEBAR_REST_OPACITY = 0.55;
const SIDEBAR_REST_SCALE = 0.975;
const SIDEBAR_REST_TRANSLATE_X = -38;
const POP_END = 0.85;

// Ressort dédié 120 Hz : ~30 % plus vif que SPRING_FLUID, arrêt net sans rebond.
const SPRING_DRAWER: WithSpringConfig = {
  damping: 32,
  stiffness: 320,
  mass: 0.85,
  overshootClamping: true,
};

function rubberBandProgress(raw: number): number {
  'worklet';
  if (raw > 1) {
    const excess = raw - 1;
    return 1 + RUBBER_BAND_MAX * (excess / (excess + RUBBER_BAND_COEFF));
  }
  if (raw < 0) {
    const excess = -raw;
    return -RUBBER_BAND_MAX * 0.4 * (excess / (excess + RUBBER_BAND_COEFF));
  }
  return raw;
}

export function AppDrawer({ children }: PropsWithChildren) {
  const { palette, scheme } = useNativeTheme();
  const reduceMotion = useReduceMotion();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const segments = useSegments();

  const progress = useSharedValue(0);
  const startProgress = useSharedValue(0);
  const horizontalLock = useSharedValue(0);
  const crossedThreshold = useSharedValue(false);
  const [isDrawerActive, setIsDrawerActive] = useState(false);

  const triggerThresholdHaptic = useCallback(() => {
    playHaptic('Light');
  }, []);

  const drawerOffset = Math.min(width * 0.78, 340);
  const isOnTabsRoot = segments[0] === '(tabs)';
  const isOnStudioRoot = isStudioRootRoute(segments);
  const isDrawerAllowedRoot = isOnTabsRoot || isOnStudioRoot;
  const isOnNotificationsTab = isOnTabsRoot && segments[1] === 'notifications';
  const isOnExploreTab = isOnTabsRoot && segments[1] === 'explore';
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
    playHaptic('Light');
    progress.value = reduceMotion ? withTiming(1, { duration: 0 }) : withSpring(1, SPRING_DRAWER);
  }, [progress, reduceMotion]);

  const closeDrawer = useCallback(() => {
    playHaptic('Light');
    progress.value = reduceMotion ? withTiming(0, { duration: 0 }) : withSpring(0, SPRING_DRAWER);
  }, [progress, reduceMotion]);

  useEffect(() => {
    drawerController.openDrawer = openDrawer;
    drawerController.closeDrawer = closeDrawer;
    return () => {
      drawerController.openDrawer = () => {};
      drawerController.closeDrawer = () => {};
    };
  }, [openDrawer, closeDrawer]);

  // Si l'utilisateur quitte les onglets racine (lecture ou Studio) alors que le tiroir était ouvert, on referme proprement.
  useEffect(() => {
    if (!isDrawerAllowedRoot && isDrawerActive) {
      closeDrawer();
    }
  }, [isDrawerAllowedRoot, isDrawerActive, closeDrawer]);

  const value = useMemo(
    () => ({ openDrawer, closeDrawer, progress, horizontalLock }),
    [openDrawer, closeDrawer, progress, horizontalLock]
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

  // Sombre : voile noir profond (OLED). Clair : voile blanc lumineux (jamais gris).
  const scrimColor = scheme === 'dark' ? palette.shadow : palette.background;
  const scrimMaxOpacity = scheme === 'dark' ? SCRIM_DARK : SCRIM_LIGHT;
  const dimScrimStyle = useAnimatedStyle(
    () => ({
      opacity: interpolate(progress.value, [0, 1], [0, scrimMaxOpacity], Extrapolation.CLAMP),
    }),
    [scrimMaxOpacity]
  );

  const sidebarStyle = useAnimatedStyle(() => ({
    opacity: interpolate(
      progress.value,
      [0, POP_END],
      [SIDEBAR_REST_OPACITY, 1],
      Extrapolation.CLAMP
    ),
    transform: [
      {
        translateX: interpolate(
          progress.value,
          [0, 1],
          [SIDEBAR_REST_TRANSLATE_X, 0],
          Extrapolation.CLAMP
        ),
      },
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
      .enabled(isDrawerAllowedRoot || isDrawerActive)
      .failOffsetY([-10, 10])
      .onTouchesDown((event, manager) => {
        // Fermé : swipe droite actif sur toute la largeur des onglets racine,
        // sauf sur la zone basse réservée au scrub horizontal de la LiquidTabBar
        // et sur les rangées de filtres horizontales d'Activité et Explorer.
        const touchY = event.allTouches[0]?.y ?? 0;
        if (progress.value < 0.5) {
          if (touchY > height - tabBarGuardHeight) {
            manager.fail();
            return;
          }
          if (isOnNotificationsTab && touchY >= insets.top + 52 && touchY <= insets.top + 108) {
            manager.fail();
            return;
          }
          if (isOnExploreTab && touchY >= insets.top + 88 && touchY <= insets.top + 178) {
            manager.fail();
            return;
          }
        }
      })
      .onStart(() => {
        'worklet';
        startProgress.value = progress.value;
        crossedThreshold.value = false;
      })
      .onUpdate((event) => {
        'worklet';
        if (drawerOffset <= 0) return;
        // Si un ScrollView horizontal (rail de tags, comptes récents, filtres)
        // possède le toucher, ne jamais ouvrir la sidebar.
        if (startProgress.value < 0.5 && horizontalLock.value > 0) {
          return;
        }
        const raw = startProgress.value + event.translationX / drawerOffset;
        progress.value = rubberBandProgress(raw);

        // Micro-tic haptique (front montant) au franchissement du seuil d'ouverture ou de fermeture.
        const wasMostlyOpen = startProgress.value > 0.5;
        const didCross = wasMostlyOpen
          ? raw < CLOSE_PROGRESS_THRESHOLD
          : raw > OPEN_PROGRESS_THRESHOLD;
        if (didCross && !crossedThreshold.value) {
          crossedThreshold.value = true;
          runOnJS(triggerThresholdHaptic)();
        } else if (!didCross && crossedThreshold.value) {
          crossedThreshold.value = false;
        }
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
        // Si un flick rapide ouvre ou referme avant le seuil de position, déclenche quand même le tic.
        if (shouldOpen !== wasMostlyOpen && !crossedThreshold.value) {
          runOnJS(triggerThresholdHaptic)();
        }
        if (reduceMotion) {
          progress.value = withTiming(shouldOpen ? 1 : 0, { duration: 0 });
        } else {
          progress.value = withSpring(shouldOpen ? 1 : 0, {
            ...SPRING_DRAWER,
            velocity: drawerOffset > 0 ? event.velocityX / drawerOffset : 0,
          });
        }
      });

    // Fermé : activation uniquement vers la droite (18px) pour ne pas gêner
    // les gestes swipe-gauche (notifications / carrousels) ; ouvert : les deux sens.
    return isDrawerActive ? gesture.activeOffsetX([-14, 14]) : gesture.activeOffsetX(18);
  }, [
    isDrawerAllowedRoot,
    isOnNotificationsTab,
    isOnExploreTab,
    isDrawerActive,
    drawerOffset,
    height,
    insets.top,
    tabBarGuardHeight,
    progress,
    startProgress,
    horizontalLock,
    crossedThreshold,
    triggerThresholdHaptic,
    reduceMotion,
  ]);

  return (
    <DrawerContext.Provider value={value}>
      {/* Un seul GestureDetector couvre la sidebar ET le deck : ouvert, on manipule
          le tiroir au doigt directement depuis la sidebar sans fermeture parasite au relâchement. */}
      <GestureDetector gesture={panGesture}>
        <View style={[styles.container, { backgroundColor: palette.sidebar }]}>
          {/* 1. Sidecar en arrière-plan (scroll vertical et clics libres ; le fond ne ferme plus). */}
          <View style={styles.sidecarContainer}>
            <Animated.View style={[styles.sidecarInner, sidebarStyle]} pointerEvents="box-none">
              <Sidebar />
            </Animated.View>
          </View>

          {/* 2. Écran principal (deck) : coins continus déjà arrondis, voile adaptatif, filet OLED. */}
          <Animated.View style={[styles.deckShadow, { shadowColor: palette.shadow }, canvasStyle]}>
            <View
              style={[
                styles.deck,
                {
                  backgroundColor: palette.background,
                  borderWidth: deckRadius > 0 ? StyleSheet.hairlineWidth : 0,
                  borderColor: palette.border,
                },
                deckClipStyle,
              ]}
            >
              <View style={styles.deckSurface}>
                <View style={styles.deckContent}>{children}</View>

                {/* Voile lumineux (clair) ou noir profond (sombre) : images 100 % nettes. */}
                <Animated.View
                  pointerEvents="none"
                  style={[styles.dimScrim, { backgroundColor: scrimColor }, dimScrimStyle]}
                />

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
            </View>
          </Animated.View>
        </View>
      </GestureDetector>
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
  dimScrim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 998,
  },
});

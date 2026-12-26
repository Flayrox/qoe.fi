// =====================================================================
// ✨ AnimatedSplashOverlay / AnimatedIcon — Splash Qoe OLED / Blanc
// =====================================================================
// Remplace totalement le branding Expo par défaut (`expo-logo.png`, bleu
// `#208AEF`) par l'emblème officiel `LogoSymbol` (`@qoe/brand/native`)
// vermillon sur toile OLED (`#000000` sombre / `#FFFFFF` clair).
// =====================================================================

import { LogoSymbol } from '@qoe/brand/native';
import * as SplashScreen from 'expo-splash-screen';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, Keyframe } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { useNativeTheme } from '@/components/ui';

const DURATION = 460;

export function AnimatedSplashOverlay() {
  const { palette } = useNativeTheme();
  const [animate, setAnimate] = useState(false);
  const [visible, setVisible] = useState(true);

  if (!visible) return null;

  const splashKeyframe = new Keyframe({
    0: {
      transform: [{ scale: 1 }],
      opacity: 1,
    },
    25: {
      transform: [{ scale: 1 }],
      opacity: 1,
    },
    100: {
      opacity: 0,
      transform: [{ scale: 1.08 }],
      easing: Easing.bezier(0.22, 1, 0.36, 1),
    },
  });

  const emblem = <LogoSymbol size={64} color={palette.primary} />;

  return animate ? (
    <Animated.View
      entering={splashKeyframe.duration(DURATION).withCallback((finished) => {
        'worklet';
        if (finished) {
          scheduleOnRN(setVisible, false);
        }
      })}
      style={[styles.splashOverlay, { backgroundColor: palette.background }]}
    >
      {emblem}
    </Animated.View>
  ) : (
    <View
      onLayout={() => {
        SplashScreen.hideAsync().finally(() => {
          setAnimate(true);
        });
      }}
      style={[styles.splashOverlay, { backgroundColor: palette.background }]}
    >
      {emblem}
    </View>
  );
}

export function AnimatedIcon() {
  const { palette } = useNativeTheme();
  return (
    <View style={[styles.iconContainer, { backgroundColor: palette.surfaceElevated }]}>
      <LogoSymbol size={64} color={palette.primary} />
    </View>
  );
}

const styles = StyleSheet.create({
  iconContainer: {
    justifyContent: 'center',
    alignItems: 'center',
    width: 120,
    height: 120,
    borderRadius: 34,
    borderCurve: 'continuous',
    zIndex: 100,
  },
  splashOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1000,
  },
});

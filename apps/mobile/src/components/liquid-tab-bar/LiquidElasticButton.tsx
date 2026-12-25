import React from 'react';
import { StyleProp, StyleSheet, ViewStyle } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';

import { NativeGlassSurface, useNativeTheme } from '@/components/ui';
import { useReduceMotion } from '@/hooks/use-user-settings';
import { playHaptic } from '@/lib/haptics';
import { SPRING_ELASTIC, SPRING_SNAPPY } from '@/lib/motion';

export interface LiquidElasticButtonProps {
  size?: number;
  borderRadius?: number;
  onPress?: () => void;
  onLongPress?: () => void;
  accessibilityLabel?: string;
  children?: React.ReactNode;
  icon?: React.ReactNode;
  intensity?: number;
  /** @deprecated Ignoré par NativeGlassSurface (conservé pour compatibilité appelants). */
  thickness?: number;
  /** @deprecated Ignoré par NativeGlassSurface (conservé pour compatibilité appelants). */
  refraction?: boolean;
  interactive?: boolean;
  tintColor?: string;
  style?: StyleProp<ViewStyle>;
}

export function LiquidElasticButton({
  size = 53,
  borderRadius = 26.5,
  onPress,
  onLongPress,
  accessibilityLabel,
  children,
  icon,
  intensity = 35,
  thickness: _thickness,
  refraction: _refraction,
  interactive = true,
  tintColor,
  style,
}: LiquidElasticButtonProps) {
  void _thickness;
  void _refraction;

  const { scheme } = useNativeTheme();
  const reduceMotion = useReduceMotion();

  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const scale = useSharedValue(1);
  const didLongPress = useSharedValue(false);

  const triggerLight = () => {
    playHaptic('Light');
  };

  const triggerPress = () => {
    playHaptic('Medium');
    onPress?.();
  };

  const triggerLongPress = () => {
    playHaptic('Rigid');
    onLongPress?.();
  };

  const longPressGesture = Gesture.LongPress()
    .enabled(Boolean(onLongPress))
    .minDuration(380)
    .maxDistance(16)
    .onStart(() => {
      didLongPress.value = true;
      runOnJS(triggerLongPress)();
    });

  const panGesture = Gesture.Pan()
    .minDistance(0)
    .onBegin(() => {
      didLongPress.value = false;
      scale.value = reduceMotion ? 1.04 : withSpring(1.06, SPRING_SNAPPY);
      runOnJS(triggerLight)();
    })
    .onUpdate((e) => {
      if (reduceMotion) return;
      const dist = Math.sqrt(e.translationX * e.translationX + e.translationY * e.translationY);
      const rubberBand = 1 / (1 + dist / 40);

      translateX.value = withSpring(e.translationX * rubberBand * 0.65, SPRING_SNAPPY);
      translateY.value = withSpring(e.translationY * rubberBand * 0.65, SPRING_SNAPPY);
    })
    .onFinalize((e) => {
      const dist = Math.sqrt(e.translationX * e.translationX + e.translationY * e.translationY);

      translateX.value = reduceMotion ? 0 : withSpring(0, SPRING_ELASTIC);
      translateY.value = reduceMotion ? 0 : withSpring(0, SPRING_ELASTIC);
      scale.value = reduceMotion ? 1.0 : withSpring(1.0, SPRING_ELASTIC);

      if (!didLongPress.value && dist < 38 && onPress) {
        runOnJS(triggerPress)();
      }
    });

  const composedGesture = Gesture.Simultaneous(longPressGesture, panGesture);

  const animatedContainerStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: translateX.value },
      { translateY: translateY.value },
      { scale: scale.value },
    ],
  }));

  return (
    <GestureDetector gesture={composedGesture}>
      <Animated.View
        style={[
          styles.pressableContainer,
          { width: size, height: size, borderRadius },
          style,
          animatedContainerStyle,
        ]}
        accessible
        accessibilityLabel={accessibilityLabel}
        accessibilityRole="button"
      >
        <NativeGlassSurface
          tier="chrome"
          variant="regular"
          colorScheme={scheme}
          interactive={interactive}
          intensity={intensity}
          borderRadius={borderRadius}
          tintColor={tintColor}
          containerStyle={{ width: size, height: size, borderRadius }}
          style={[styles.circleGlass, { width: size, height: size, borderRadius }]}
        >
          {icon ?? children}
        </NativeGlassSurface>
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  pressableContainer: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  circleGlass: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});

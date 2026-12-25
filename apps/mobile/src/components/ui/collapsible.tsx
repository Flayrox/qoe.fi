// =====================================================================
// 🗂️ Collapsible — Accordéon 100 % Lucide + @qoe/ui/native
// =====================================================================

import { ChevronRight } from 'lucide-react-native';
import { type PropsWithChildren, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { NATIVE_RADII, NATIVE_SPACING, NativeText, useNativeTheme } from '@qoe/ui/native';

import { useReduceMotion } from '@/hooks/use-user-settings';

export function Collapsible({ children, title }: PropsWithChildren & { title: string }) {
  const [isOpen, setIsOpen] = useState(false);
  const { palette } = useNativeTheme();
  const reduceMotion = useReduceMotion();

  return (
    <View style={{ backgroundColor: palette.background }}>
      <Pressable
        style={({ pressed }) => [styles.heading, pressed && styles.pressedHeading]}
        onPress={() => setIsOpen((value) => !value)}
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityState={{ expanded: isOpen }}
      >
        <View style={[styles.button, { backgroundColor: palette.surfaceElevated }]}>
          <ChevronRight
            size={14}
            strokeWidth={2.2}
            color={palette.text}
            style={{ transform: [{ rotate: isOpen ? '90deg' : '0deg' }] }}
          />
        </View>

        <NativeText variant="footnoteStrong">{title}</NativeText>
      </Pressable>
      {isOpen ? (
        <Animated.View entering={reduceMotion ? undefined : FadeIn.duration(180)}>
          <View style={[styles.content, { backgroundColor: palette.surfaceElevated }]}>
            {children}
          </View>
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  heading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: NATIVE_SPACING.sm,
  },
  pressedHeading: {
    opacity: 0.7,
  },
  button: {
    width: 24,
    height: 24,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  content: {
    marginTop: NATIVE_SPACING.gutter,
    borderRadius: NATIVE_RADII.md,
    borderCurve: 'continuous',
    marginLeft: NATIVE_SPACING.lg,
    padding: NATIVE_SPACING.md,
  },
});

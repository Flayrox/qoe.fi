// ═══════════════════════════════════════════════════════════════════
// 🃏 NativeCard / NativeDivider
// ═══════════════════════════════════════════════════════════════════

import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useNativeTheme } from './theme';
import { NATIVE_MOTION, NATIVE_RADII, NATIVE_SHADOWS, NATIVE_SPACING } from './tokens';

export type NativeCardVariant = 'outlined' | 'filled' | 'elevated' | 'plain';
export type NativeCardPadding = 'none' | 'sm' | 'md' | 'lg';

export interface NativeCardProps {
  children?: ReactNode;
  variant?: NativeCardVariant;
  padding?: NativeCardPadding;
  onPress?: () => void;
  disabled?: boolean;
  /** Force l'état pressé (labo UI uniquement). */
  pressed?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  testID?: string;
}

const PADDING: Record<NativeCardPadding, number> = {
  none: 0,
  sm: 12,
  md: NATIVE_SPACING.md,
  lg: NATIVE_SPACING.lg,
};

export function NativeCard({
  children,
  variant = 'outlined',
  padding = 'md',
  onPress,
  disabled = false,
  pressed = false,
  style,
  accessibilityLabel,
  testID,
}: NativeCardProps) {
  const { palette } = useNativeTheme();

  const base = [
    styles.card,
    {
      padding: PADDING[padding],
      borderRadius: NATIVE_RADII.lg,
      backgroundColor:
        variant === 'filled'
          ? palette.backgroundElement
          : variant === 'plain'
            ? 'transparent'
            : palette.card,
      borderWidth: variant === 'outlined' || variant === 'elevated' ? StyleSheet.hairlineWidth : 0,
      borderColor: variant === 'outlined' ? palette.border : 'transparent',
    },
    variant === 'elevated'
      ? {
          shadowColor: palette.shadow,
          shadowOpacity: NATIVE_SHADOWS.soft.shadowOpacity,
          shadowRadius: NATIVE_SHADOWS.soft.shadowRadius,
          shadowOffset: NATIVE_SHADOWS.soft.shadowOffset,
          elevation: NATIVE_SHADOWS.soft.elevation,
        }
      : null,
    style,
  ];

  if (!onPress) {
    return (
      <View style={base} testID={testID}>
        {children}
      </View>
    );
  }

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      testID={testID}
      style={({ pressed: nativePressed }) => [
        base,
        pressed || nativePressed
          ? {
              opacity: NATIVE_MOTION.pressedOpacity,
              transform: [{ scale: NATIVE_MOTION.pressedScale }],
            }
          : null,
        disabled ? { opacity: 0.45 } : null,
      ]}
    >
      {children}
    </Pressable>
  );
}

export function NativeDivider({
  inset = 0,
  vertical = false,
  style,
}: {
  inset?: number | 'icon';
  vertical?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { palette } = useNativeTheme();
  const margin = inset === 'icon' ? 66 : inset;
  return (
    <View
      style={[
        {
          backgroundColor: palette.border,
          height: vertical ? undefined : StyleSheet.hairlineWidth,
          width: vertical ? StyleSheet.hairlineWidth : undefined,
          marginLeft: vertical ? 0 : margin,
          marginVertical: vertical ? 0 : 0,
        },
        style,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  card: {
    overflow: 'hidden',
  },
});

// ═══════════════════════════════════════════════════════════════════
// 🔘 NativeButton / NativeIconButton / NativeFAB
// ═══════════════════════════════════════════════════════════════════
// Trois formes d'action mobiles, mêmes jetons et mêmes états
// (normal, pressé, désactivé, chargement). `pressed` force l'état visuel
// pour le labo UI.
// ═══════════════════════════════════════════════════════════════════

import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';

import { NativeText } from './Text';
import { NATIVE_GLASS_RECIPE, NativeGlassSurface, resolveGlassTone } from './Glass';
import { useNativeTheme, type NativePalette } from './theme';
import { NATIVE_MOTION, NATIVE_RADII, NATIVE_SHADOWS, NATIVE_TOUCH } from './tokens';

export type NativeButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'destructive';
export type NativeButtonSize = 'sm' | 'md' | 'lg';
export type NativeButtonShape = 'pill' | 'rounded';
export type NativeButtonState = 'default' | 'pressed' | 'disabled' | 'loading';

export interface ButtonAppearance {
  backgroundColor: string;
  borderColor: string;
  textColor: string;
  borderWidth: number;
  opacity: number;
}

/** Apparence pure d'un bouton selon variante + état (testée sans rendu). */
export function getButtonAppearance(
  variant: NativeButtonVariant,
  state: NativeButtonState,
  palette: NativePalette
): ButtonAppearance {
  const disabled = state === 'disabled' || state === 'loading';
  const pressed = state === 'pressed';

  let backgroundColor = palette.primary;
  let borderColor = 'transparent';
  let textColor = palette.onPrimary;
  const borderWidth = 1;

  switch (variant) {
    case 'secondary':
      backgroundColor = pressed ? palette.backgroundSelected : palette.backgroundElement;
      textColor = palette.text;
      break;
    case 'outline':
      backgroundColor = pressed ? palette.backgroundSelected : 'transparent';
      borderColor = palette.borderStrong;
      textColor = palette.text;
      break;
    case 'ghost':
      backgroundColor = pressed ? palette.scrim : 'transparent';
      textColor = palette.primary;
      break;
    case 'destructive':
      backgroundColor = pressed ? palette.destructivePressed : palette.destructive;
      textColor = palette.onDestructive;
      break;
    default:
      backgroundColor = pressed ? palette.primaryPressed : palette.primary;
      textColor = palette.onPrimary;
      break;
  }

  return {
    backgroundColor,
    borderColor,
    textColor,
    borderWidth,
    opacity: disabled ? 0.45 : 1,
  };
}

const BUTTON_SIZES: Record<
  NativeButtonSize,
  { minHeight: number; paddingHorizontal: number; gap: number }
> = {
  sm: { minHeight: 34, paddingHorizontal: 14, gap: 6 },
  md: { minHeight: NATIVE_TOUCH.md, paddingHorizontal: 20, gap: 8 },
  lg: { minHeight: NATIVE_TOUCH.lg, paddingHorizontal: 26, gap: 10 },
};

export interface NativeButtonProps {
  label: string;
  onPress?: () => void;
  variant?: NativeButtonVariant;
  size?: NativeButtonSize;
  shape?: NativeButtonShape;
  loading?: boolean;
  disabled?: boolean;
  /** Force l'état pressé (labo UI uniquement). */
  pressed?: boolean;
  icon?: ReactNode;
  iconRight?: ReactNode;
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  testID?: string;
}

export function NativeButton({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  shape = 'pill',
  loading = false,
  disabled = false,
  pressed = false,
  icon,
  iconRight,
  fullWidth = false,
  style,
  textStyle,
  accessibilityLabel,
  accessibilityHint,
  testID,
}: NativeButtonProps) {
  const { palette } = useNativeTheme();
  const blocked = disabled || loading;
  const state: NativeButtonState = loading
    ? 'loading'
    : disabled
      ? 'disabled'
      : pressed
        ? 'pressed'
        : 'default';
  const appearance = getButtonAppearance(variant, state, palette);
  const metrics = BUTTON_SIZES[size];

  return (
    <Pressable
      onPress={onPress}
      disabled={blocked}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: blocked, busy: loading }}
      testID={testID}
      style={({ pressed: nativePressed }) => [
        styles.button,
        {
          minHeight: metrics.minHeight,
          paddingHorizontal: metrics.paddingHorizontal,
          gap: metrics.gap,
          borderRadius: shape === 'pill' ? NATIVE_RADII.pill : NATIVE_RADII.md,
          backgroundColor: getButtonAppearance(
            variant,
            loading
              ? 'loading'
              : disabled
                ? 'disabled'
                : pressed || nativePressed
                  ? 'pressed'
                  : 'default',
            palette
          ).backgroundColor,
          borderColor: appearance.borderColor,
          borderWidth: appearance.borderWidth,
          opacity: appearance.opacity,
        },
        variant === 'primary' && !blocked
          ? [styles.primaryShadow, { shadowColor: palette.shadow }]
          : null,
        pressed || nativePressed ? { transform: [{ scale: NATIVE_MOTION.pressedScale }] } : null,
        fullWidth ? styles.fullWidth : null,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={appearance.textColor} />
      ) : icon ? (
        icon
      ) : null}
      <NativeText
        variant={size === 'sm' ? 'footnoteStrong' : size === 'lg' ? 'bodyStrong' : 'callout'}
        style={[{ color: appearance.textColor }, textStyle]}
        numberOfLines={1}
      >
        {label}
      </NativeText>
      {!loading && iconRight ? iconRight : null}
    </Pressable>
  );
}

export type NativeIconButtonVariant =
  'plain' | 'glass' | 'filled' | 'outline' | 'primary' | 'destructive';
export type NativeIconButtonSize = 'sm' | 'md' | 'lg';

export interface NativeIconButtonProps {
  icon: ReactNode;
  accessibilityLabel: string;
  onPress?: () => void;
  variant?: NativeIconButtonVariant;
  size?: NativeIconButtonSize;
  loading?: boolean;
  disabled?: boolean;
  /** Force l'état pressé (labo UI uniquement). */
  pressed?: boolean;
  hitSlop?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

const ICON_SIZES: Record<NativeIconButtonSize, number> = {
  sm: 36,
  md: 42,
  lg: NATIVE_TOUCH.lg,
};

export function getIconButtonAppearance(
  variant: NativeIconButtonVariant,
  state: NativeButtonState,
  palette: NativePalette
): {
  backgroundColor: string;
  borderColor: string;
  borderWidth: number;
  iconColor: string;
  opacity: number;
} {
  const disabled = state === 'disabled' || state === 'loading';
  const pressed = state === 'pressed';
  let backgroundColor = 'transparent';
  let borderColor = 'transparent';
  let borderWidth = 0;
  let iconColor = palette.text;

  switch (variant) {
    case 'glass':
      backgroundColor = pressed ? palette.backgroundSelected : palette.glass;
      borderColor = palette.glassBorder;
      borderWidth = StyleSheet.hairlineWidth;
      break;
    case 'filled':
      backgroundColor = pressed ? palette.backgroundSelected : palette.backgroundElement;
      break;
    case 'outline':
      backgroundColor = pressed ? palette.backgroundSelected : 'transparent';
      borderColor = palette.borderStrong;
      borderWidth = 1;
      break;
    case 'primary':
      backgroundColor = pressed ? palette.primaryPressed : palette.primary;
      iconColor = palette.onPrimary;
      break;
    case 'destructive':
      backgroundColor = pressed ? palette.destructivePressed : palette.destructive;
      iconColor = palette.onDestructive;
      break;
    default:
      backgroundColor = pressed ? palette.scrim : 'transparent';
      iconColor = palette.text;
      break;
  }

  return { backgroundColor, borderColor, borderWidth, iconColor, opacity: disabled ? 0.4 : 1 };
}

export function NativeIconButton({
  icon,
  accessibilityLabel,
  onPress,
  variant = 'glass',
  size = 'md',
  loading = false,
  disabled = false,
  pressed = false,
  hitSlop = 8,
  style,
  testID,
}: NativeIconButtonProps) {
  const { palette, scheme } = useNativeTheme();
  const px = ICON_SIZES[size];
  const blocked = disabled || loading;
  const glass = variant === 'glass';
  const tone = resolveGlassTone(scheme === 'dark');

  return (
    <Pressable
      onPress={onPress}
      disabled={blocked}
      hitSlop={hitSlop}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: blocked, busy: loading }}
      testID={testID}
      style={({ pressed: nativePressed }) => {
        const appearance = getIconButtonAppearance(
          variant,
          loading
            ? 'loading'
            : disabled
              ? 'disabled'
              : pressed || nativePressed
                ? 'pressed'
                : 'default',
          palette
        );
        return [
          styles.iconButton,
          {
            width: px,
            height: px,
            borderRadius: px / 2,
            backgroundColor: glass ? 'transparent' : appearance.backgroundColor,
            borderColor: glass ? 'transparent' : appearance.borderColor,
            borderWidth: glass ? 0 : appearance.borderWidth,
            opacity: appearance.opacity,
          },
          pressed || nativePressed ? { transform: [{ scale: NATIVE_MOTION.pressedScale }] } : null,
          style,
        ];
      }}
    >
      {loading ? (
        <ActivityIndicator size="small" color={palette.text} />
      ) : glass ? (
        <NativeGlassSurface
          borderRadius={px / 2}
          intensity={NATIVE_GLASS_RECIPE.button.intensity}
          interactive={false}
          colorScheme={scheme}
          tintColor={tone.tintColor}
          glassProps={{
            thickness: NATIVE_GLASS_RECIPE.button.thickness,
            edgeReflectionStrength: NATIVE_GLASS_RECIPE.button.edgeReflectionStrength,
            tilt: false,
          }}
          style={styles.iconGlass}
        >
          {icon}
        </NativeGlassSurface>
      ) : (
        icon
      )}
    </Pressable>
  );
}

export interface NativeFABProps {
  onPress?: () => void;
  icon: ReactNode;
  accessibilityLabel: string;
  loading?: boolean;
  disabled?: boolean;
  pressed?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function NativeFAB({
  onPress,
  icon,
  accessibilityLabel,
  loading = false,
  disabled = false,
  pressed = false,
  style,
  testID,
}: NativeFABProps) {
  const { palette } = useNativeTheme();
  const blocked = disabled || loading;
  return (
    <Pressable
      onPress={onPress}
      disabled={blocked}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: blocked, busy: loading }}
      testID={testID}
      style={({ pressed: nativePressed }) => [
        styles.fab,
        {
          backgroundColor: pressed || nativePressed ? palette.primaryPressed : palette.primary,
          opacity: blocked ? 0.45 : 1,
          shadowColor: palette.shadow,
          transform: [{ scale: pressed || nativePressed ? 0.96 : 1 }],
        },
        style,
      ]}
    >
      {loading ? <ActivityIndicator size="small" color={palette.onPrimary} /> : icon}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'flex-start',
  },
  fullWidth: {
    alignSelf: 'stretch',
    width: '100%',
  },
  primaryShadow: {
    shadowOpacity: NATIVE_SHADOWS.soft.shadowOpacity + 0.06,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 5 },
    elevation: 3,
  },
  iconButton: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconGlass: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fab: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOpacity: NATIVE_SHADOWS.raised.shadowOpacity,
    shadowRadius: NATIVE_SHADOWS.raised.shadowRadius,
    shadowOffset: NATIVE_SHADOWS.raised.shadowOffset,
    elevation: NATIVE_SHADOWS.raised.elevation,
  },
});

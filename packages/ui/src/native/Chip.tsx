// ═══════════════════════════════════════════════════════════════════
// 🏷️ NativeFilterChip — puce de filtre 1-ligne (Explorer, Activité, Créateur)
// ═══════════════════════════════════════════════════════════════════
// Hauteur fixe 32px, padding horizontal 12px, rayon pilule (`999`), 1 ligne
// stricte. Deux modes de sélection :
// - `monochrome` (défaut) : fond `palette.text`, texte `palette.background`.
// - `brand` (défaut dès qu'un compteur `count` est présent) : `palette.primarySoft`
//   + bordure et texte `palette.primary`.
// ═══════════════════════════════════════════════════════════════════

import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { NativeGlassSurface } from './Glass';
import { NativeText } from './Text';
import { useNativeTheme } from './theme';
import { NATIVE_MOTION, NATIVE_RADII } from './tokens';

export type NativeFilterChipVariant = 'subtle' | 'outline' | 'glass';
export type NativeFilterChipTone = 'monochrome' | 'brand';

export interface NativeFilterChipProps {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  /** Icône optionnelle (14px recommandés, Lucide). */
  icon?: ReactNode;
  /** Compteur compact affiché en `tabular-nums`. */
  count?: number | string;
  variant?: NativeFilterChipVariant;
  /** Style de l'état actif (`monochrome` X/Instagram ou `brand` vermillon doux). */
  tone?: NativeFilterChipTone;
  disabled?: boolean;
  /** Force l'état pressé (labo UI uniquement). */
  pressed?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function NativeFilterChip({
  label,
  selected = false,
  onPress,
  icon,
  count,
  variant = 'subtle',
  tone,
  disabled = false,
  pressed = false,
  accessibilityLabel,
  style,
  testID,
}: NativeFilterChipProps) {
  const { palette, scheme } = useNativeTheme();
  const resolvedTone: NativeFilterChipTone = tone ?? (count !== undefined ? 'brand' : 'monochrome');
  const useGlass = variant === 'glass' && !selected;

  const activeBg = resolvedTone === 'brand' ? palette.primarySoft : palette.text;
  const activeBorder = resolvedTone === 'brand' ? palette.primary : palette.text;
  const activeText = resolvedTone === 'brand' ? palette.primary : palette.background;

  const idleBg = variant === 'outline' ? 'transparent' : palette.surfaceElevated;
  const idleBorder = variant === 'outline' ? palette.borderStrong : palette.border;
  const idleText = palette.text;

  const backgroundColor = selected ? activeBg : idleBg;
  const borderColor = selected ? activeBorder : idleBorder;
  const textColor = selected ? activeText : idleText;

  const innerContent = (
    <View style={styles.inner}>
      {icon ? <View style={styles.iconSlot}>{icon}</View> : null}
      <NativeText variant="footnoteStrong" color={textColor} numberOfLines={1} style={styles.label}>
        {label}
      </NativeText>
      {count !== undefined && count !== null && count !== '' ? (
        <NativeText
          variant="micro"
          color={selected ? textColor : palette.textSecondary}
          tabularNums
          scale={false}
          numberOfLines={1}
        >
          {count}
        </NativeText>
      ) : null}
    </View>
  );

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      android_ripple={{ color: palette.scrim, borderless: false }}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected, disabled }}
      testID={testID}
      style={({ pressed: nativePressed }) => [
        styles.base,
        useGlass
          ? styles.glassWrapper
          : {
              backgroundColor:
                (pressed || nativePressed) && !selected ? palette.surfaceSelected : backgroundColor,
              borderColor,
              borderWidth: selected || variant === 'outline' ? 1 : StyleSheet.hairlineWidth,
            },
        (pressed || nativePressed) && !disabled
          ? {
              opacity: NATIVE_MOTION.pressedOpacity,
              transform: [{ scale: NATIVE_MOTION.pressedScale }],
            }
          : null,
        disabled ? styles.disabled : null,
        style,
      ]}
    >
      {useGlass ? (
        <NativeGlassSurface
          tier="chrome"
          borderRadius={NATIVE_RADII.pill}
          interactive={!disabled}
          colorScheme={scheme}
          style={styles.glassInner}
        >
          {innerContent}
        </NativeGlassSurface>
      ) : (
        innerContent
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    height: 32,
    borderRadius: NATIVE_RADII.pill,
    borderCurve: 'continuous',
    alignSelf: 'flex-start',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  glassWrapper: {
    backgroundColor: 'transparent',
    borderWidth: 0,
  },
  glassInner: {
    height: 32,
    justifyContent: 'center',
  },
  inner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    gap: 6,
  },
  iconSlot: {
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: 13.5,
    lineHeight: 17,
    flexShrink: 1,
  },
  disabled: {
    opacity: 0.45,
  },
});

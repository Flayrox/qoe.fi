// ═══════════════════════════════════════════════════════════════════
// 🔍 NativeSearchPill — pilule de recherche 38px (Explorer, Messages, Réglages)
// ═══════════════════════════════════════════════════════════════════
// Hauteur fixe `38px`, `borderRadius: 999`, fond `surfaceElevated` (ou
// `variant="glass"`), icône Lucide `Search` `16px`, bouton effacer `X` dans
// un cercle `18px`, bouton `Annuler` animé au focus (respecte `reduceMotion`).
// ═══════════════════════════════════════════════════════════════════

import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Search, X } from 'lucide-react-native';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';

import { NativeGlassSurface } from './Glass';
import { NativeText } from './Text';
import { useNativeTheme } from './theme';
import { NATIVE_MOTION, NATIVE_RADII } from './tokens';

export type NativeSearchPillVariant = 'filled' | 'glass';

export interface NativeSearchPillProps extends Omit<
  TextInputProps,
  'style' | 'value' | 'onChangeText'
> {
  value: string;
  onChangeText: (value: string) => void;
  variant?: NativeSearchPillVariant;
  loading?: boolean;
  /** Affiche le bouton « Annuler » lorsque le champ est actif (défaut : `Boolean(onCancel)`). */
  showCancelOnFocus?: boolean;
  cancelLabel?: string;
  clearAccessibilityLabel?: string;
  onCancel?: () => void;
  /** Force l'état actif (labo UI uniquement). */
  focused?: boolean;
  style?: StyleProp<ViewStyle>;
  inputStyle?: StyleProp<TextStyle>;
  testID?: string;
}

export function NativeSearchPill({
  value,
  onChangeText,
  variant = 'filled',
  loading = false,
  showCancelOnFocus,
  cancelLabel = 'Annuler',
  clearAccessibilityLabel = 'Effacer',
  onCancel,
  focused,
  placeholder,
  editable = true,
  onFocus,
  onBlur,
  style,
  inputStyle,
  accessibilityLabel,
  testID,
  ...rest
}: NativeSearchPillProps) {
  const { palette, scheme, reduceMotion } = useNativeTheme();
  const [internalFocus, setInternalFocus] = useState(false);
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const isFocused = focused ?? internalFocus;
  const shouldShowCancel = (showCancelOnFocus ?? Boolean(onCancel)) && isFocused;

  const cancelAnim = useRef(new Animated.Value(shouldShowCancel ? 1 : 0)).current;

  useEffect(() => {
    Animated.timing(cancelAnim, {
      toValue: shouldShowCancel ? 1 : 0,
      duration: reduceMotion ? 0 : NATIVE_MOTION.normal,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [shouldShowCancel, cancelAnim, reduceMotion]);

  const handleCancel = () => {
    inputRef.current?.blur();
    setInternalFocus(false);
    if (value.length > 0) onChangeText('');
    onCancel?.();
  };

  const pillContent = (
    <View style={styles.pillInner}>
      <Search size={16} color={palette.textTertiary} strokeWidth={2} />
      <TextInput
        ref={inputRef}
        {...rest}
        value={value}
        onChangeText={onChangeText}
        editable={editable}
        placeholder={placeholder}
        placeholderTextColor={palette.textTertiary}
        selectionColor={palette.primary}
        returnKeyType="search"
        autoCorrect={false}
        autoCapitalize="none"
        accessibilityLabel={accessibilityLabel ?? placeholder}
        onFocus={(event) => {
          setInternalFocus(true);
          onFocus?.(event);
        }}
        onBlur={(event) => {
          setInternalFocus(false);
          onBlur?.(event);
        }}
        style={[styles.input, { color: palette.text }, inputStyle]}
      />
      {loading ? (
        <ActivityIndicator size="small" color={palette.textSecondary} />
      ) : value.length > 0 ? (
        <Pressable
          onPress={() => onChangeText('')}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={clearAccessibilityLabel}
          style={({ pressed }) => [
            styles.clearButton,
            { backgroundColor: palette.surfaceSelected },
            pressed ? { opacity: 0.7 } : null,
          ]}
        >
          <X size={11} color={palette.textSecondary} strokeWidth={2.5} />
        </Pressable>
      ) : null}
    </View>
  );

  return (
    <View style={[styles.row, style]} testID={testID}>
      <View style={styles.pillFlex}>
        {variant === 'glass' ? (
          <NativeGlassSurface
            tier="chrome"
            borderRadius={NATIVE_RADII.pill}
            colorScheme={scheme}
            style={styles.pillHeight}
          >
            {pillContent}
          </NativeGlassSurface>
        ) : (
          <View
            style={[
              styles.pillFilled,
              styles.pillHeight,
              {
                backgroundColor: palette.surfaceElevated,
                borderColor: isFocused ? palette.borderStrong : palette.border,
              },
            ]}
          >
            {pillContent}
          </View>
        )}
      </View>

      {shouldShowCancel ? (
        <Animated.View
          style={{
            opacity: cancelAnim,
            transform: [
              {
                translateX: cancelAnim.interpolate({
                  inputRange: [0, 1],
                  outputRange: [8, 0],
                }),
              },
            ],
          }}
        >
          <Pressable
            onPress={handleCancel}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={cancelLabel}
            style={({ pressed }) => [styles.cancelButton, pressed ? { opacity: 0.65 } : null]}
          >
            <NativeText variant="footnoteStrong" tone="secondary">
              {cancelLabel}
            </NativeText>
          </Pressable>
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  pillFlex: {
    flex: 1,
    minWidth: 0,
  },
  pillHeight: {
    height: 38,
    justifyContent: 'center',
  },
  pillFilled: {
    borderRadius: NATIVE_RADII.pill,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
  },
  pillInner: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    gap: 8,
  },
  input: {
    flex: 1,
    minWidth: 0,
    fontSize: 15,
    lineHeight: 19,
    paddingVertical: 0,
  },
  clearButton: {
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  cancelButton: {
    paddingVertical: 6,
    paddingHorizontal: 2,
  },
});

// ═══════════════════════════════════════════════════════════════════
// ⌨️ NativeTextField / NativeSearchField
// ═══════════════════════════════════════════════════════════════════
// Un seul champ pour tous les formulaires mobiles : libellé, aide,
// erreur, chargement, focus, désactivé, multiligne, icône à gauche/droite.
// ═══════════════════════════════════════════════════════════════════

import { useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { X } from 'lucide-react-native';

import { NativeText } from './Text';
import { useNativeTheme } from './theme';
import { NATIVE_RADII, NATIVE_SPACING, NATIVE_TOUCH } from './tokens';

export interface NativeTextFieldProps extends Omit<TextInputProps, 'style'> {
  label?: string;
  description?: string;
  error?: string | null;
  loading?: boolean;
  leftSlot?: ReactNode;
  rightSlot?: ReactNode;
  /** `'boxed'` (formulaire par défaut) ou `'bare'` (toile d'écriture nue sans cadre). */
  variant?: 'boxed' | 'bare';
  containerStyle?: StyleProp<ViewStyle>;
  inputStyle?: StyleProp<TextStyle>;
  labelStyle?: StyleProp<TextStyle>;
  /** Force le contour « focus » (labo UI uniquement). */
  focused?: boolean;
  testID?: string;
}

export function NativeTextField({
  label,
  description,
  error,
  loading = false,
  leftSlot,
  rightSlot,
  variant = 'boxed',
  containerStyle,
  inputStyle,
  labelStyle,
  focused,
  editable = true,
  multiline,
  onFocus,
  onBlur,
  placeholder,
  testID,
  ...rest
}: NativeTextFieldProps) {
  const { palette } = useNativeTheme();
  const [isFocused, setIsFocused] = useState(false);
  const active = focused ?? isFocused;
  const blocked = !editable || loading;
  const hasError = Boolean(error);

  if (variant === 'bare') {
    return (
      <TextInput
        {...rest}
        testID={testID}
        editable={!blocked}
        multiline={multiline}
        placeholder={placeholder}
        placeholderTextColor={palette.textTertiary}
        selectionColor={palette.primary}
        onFocus={(event) => {
          setIsFocused(true);
          onFocus?.(event);
        }}
        onBlur={(event) => {
          setIsFocused(false);
          onBlur?.(event);
        }}
        style={[styles.bareInput, { color: palette.text, opacity: blocked ? 0.55 : 1 }, inputStyle]}
      />
    );
  }

  return (
    <View style={[styles.container, containerStyle]}>
      {label ? (
        <NativeText variant="footnote" tone="secondary" style={labelStyle}>
          {label}
        </NativeText>
      ) : null}
      <View
        style={[
          styles.inputWrap,
          {
            minHeight: NATIVE_TOUCH.md,
            backgroundColor: palette.backgroundElement,
            borderColor: hasError ? palette.destructive : active ? palette.primary : palette.border,
            borderWidth: active || hasError ? 1.5 : StyleSheet.hairlineWidth,
            opacity: blocked ? 0.55 : 1,
          },
          multiline ? styles.multilineWrap : null,
        ]}
      >
        {leftSlot ? <View style={styles.slot}>{leftSlot}</View> : null}
        <TextInput
          {...rest}
          testID={testID}
          editable={!blocked}
          multiline={multiline}
          placeholder={placeholder}
          placeholderTextColor={palette.textTertiary}
          selectionColor={palette.primary}
          onFocus={(event) => {
            setIsFocused(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setIsFocused(false);
            onBlur?.(event);
          }}
          style={[
            styles.input,
            {
              color: palette.text,
              fontSize: 15,
              lineHeight: 20,
            },
            multiline ? styles.multilineInput : null,
            inputStyle,
          ]}
        />
        {loading ? (
          <View style={styles.slot}>
            <ActivityIndicator size="small" color={palette.textSecondary} />
          </View>
        ) : rightSlot ? (
          <View style={styles.slot}>{rightSlot}</View>
        ) : null}
      </View>
      {error ? (
        <NativeText variant="caption" tone="danger" accessibilityLiveRegion="polite">
          {error}
        </NativeText>
      ) : description ? (
        <NativeText variant="caption" tone="secondary">
          {description}
        </NativeText>
      ) : null}
    </View>
  );
}

export interface NativeSearchFieldProps {
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  icon?: ReactNode;
  loading?: boolean;
  editable?: boolean;
  onSubmitEditing?: TextInputProps['onSubmitEditing'];
  accessibilityLabel?: string;
  clearAccessibilityLabel?: string;
  containerStyle?: StyleProp<ViewStyle>;
  testID?: string;
}

export function NativeSearchField({
  value,
  onChangeText,
  placeholder,
  icon,
  loading = false,
  editable = true,
  onSubmitEditing,
  accessibilityLabel,
  clearAccessibilityLabel = 'Effacer',
  containerStyle,
  testID,
}: NativeSearchFieldProps) {
  const { palette } = useNativeTheme();
  return (
    <NativeTextField
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      editable={editable}
      loading={loading}
      onSubmitEditing={onSubmitEditing}
      returnKeyType="search"
      autoCorrect={false}
      autoCapitalize="none"
      accessibilityLabel={accessibilityLabel ?? placeholder}
      leftSlot={icon}
      containerStyle={containerStyle}
      inputStyle={styles.searchInput}
      testID={testID}
      rightSlot={
        value.length > 0 && !loading ? (
          <Pressable
            onPress={() => onChangeText('')}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={clearAccessibilityLabel}
            style={({ pressed }) => (pressed ? { opacity: 0.6 } : null)}
          >
            <X size={16} color={palette.textTertiary} strokeWidth={2.2} />
          </Pressable>
        ) : undefined
      }
    />
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 6,
    alignSelf: 'stretch',
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: NATIVE_RADII.md,
    paddingHorizontal: NATIVE_SPACING.sm + 6,
  },
  multilineWrap: {
    alignItems: 'flex-start',
    paddingVertical: NATIVE_SPACING.sm,
  },
  slot: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  input: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 0,
  },
  multilineInput: {
    minHeight: 88,
    textAlignVertical: 'top',
    paddingTop: 2,
  },
  searchInput: {
    paddingVertical: 8,
  },
  bareInput: {
    paddingTop: 0,
    paddingBottom: 0,
    paddingHorizontal: 0,
    textAlignVertical: 'top',
  },
});

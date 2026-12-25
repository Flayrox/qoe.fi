// ═══════════════════════════════════════════════════════════════════
// 🗂️ NativeSegmentedControl — onglets segmentés mobiles
// ═══════════════════════════════════════════════════════════════════

import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { NativeText } from './Text';
import { useNativeTheme } from './theme';
import { NATIVE_RADII, NATIVE_SHADOWS } from './tokens';

export interface NativeSegmentedOption<K extends string = string> {
  key: K;
  label: string;
  disabled?: boolean;
}

export interface NativeSegmentedControlProps<K extends string = string> {
  options: readonly NativeSegmentedOption<K>[];
  value: K;
  onChange: (next: K) => void;
  variant?: 'pill' | 'underline';
  disabled?: boolean;
  /** Force l'état pressé d'une option (labo UI uniquement). */
  pressedKey?: K;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function NativeSegmentedControl<K extends string = string>({
  options,
  value,
  onChange,
  variant = 'pill',
  disabled = false,
  pressedKey,
  style,
  testID,
}: NativeSegmentedControlProps<K>) {
  const { palette } = useNativeTheme();
  const underline = variant === 'underline';

  return (
    <View
      accessibilityRole="tablist"
      testID={testID}
      style={[
        underline ? styles.underlineTrack : styles.pillTrack,
        underline
          ? { borderBottomColor: palette.border }
          : { backgroundColor: palette.backgroundElement },
        style,
      ]}
    >
      {options.map((option) => {
        const active = option.key === value;
        const blocked = disabled || option.disabled;
        const pressed = pressedKey === option.key;
        return (
          <Pressable
            key={option.key}
            onPress={() => onChange(option.key)}
            disabled={blocked}
            accessibilityRole="tab"
            accessibilityState={{ selected: active, disabled: blocked }}
            style={({ pressed: nativePressed }) => [
              underline ? styles.underlineItem : styles.pillItem,
              active && !underline
                ? [
                    styles.pillActive,
                    { backgroundColor: palette.primary, shadowColor: palette.shadow },
                  ]
                : pressed || nativePressed
                  ? { backgroundColor: palette.scrim }
                  : null,
              underline && active ? { borderBottomColor: palette.primary } : null,
              underline && pressed ? { opacity: 0.6 } : null,
              blocked ? { opacity: 0.45 } : null,
            ]}
          >
            <NativeText
              variant="footnoteStrong"
              tone={active && !underline ? 'onPrimary' : active ? 'default' : 'secondary'}
              numberOfLines={1}
            >
              {option.label}
            </NativeText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  pillTrack: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    padding: 4,
    borderRadius: NATIVE_RADII.pill,
    gap: 4,
  },
  pillItem: {
    borderRadius: NATIVE_RADII.pill,
    paddingHorizontal: 15,
    paddingVertical: 7,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 34,
  },
  pillActive: {
    shadowOpacity: NATIVE_SHADOWS.soft.shadowOpacity + 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
    transform: [{ scale: 1 }],
  },
  underlineTrack: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  underlineItem: {
    flex: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
});

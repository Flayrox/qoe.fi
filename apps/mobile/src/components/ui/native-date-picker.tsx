// =====================================================================
// 📅 native-date-picker.tsx — Sélecteur date/heure natif (iOS / Android)
// =====================================================================
// Délègue à `@expo/ui/community/datetime-picker` (SwiftUI DatePicker sur
// iOS, Jetpack Compose Material 3 DatePicker/TimePicker sur Android) avec
// garde runtime sûr si le module natif `ExpoUI` est indisponible.
// Jumeau Web : `native-date-picker.web.tsx` (input date/heure Web propre).
// =====================================================================

import { requireOptionalNativeModule } from 'expo';
import { Calendar, Clock, Minus, Plus } from 'lucide-react-native';
import type { ComponentType } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import type {
  DateTimePickerChangeEvent,
  DateTimePickerProps,
} from '@expo/ui/community/datetime-picker';
import {
  NATIVE_RADII,
  NATIVE_SPACING,
  NativeIconButton,
  NativeText,
  useNativeTheme,
} from '@qoe/ui/native';

import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

export type NativeDateTimePickerMode = 'date' | 'time' | 'datetime';

export interface NativeDateTimePickerProps {
  value: Date;
  onChange: (date: Date) => void;
  onDismiss?: () => void;
  mode?: NativeDateTimePickerMode;
  minimumDate?: Date;
  maximumDate?: Date;
  disabled?: boolean;
  locale?: string;
  is24Hour?: boolean;
  /** Présentation Android (`'dialog'` ou `'inline'`). */
  presentation?: 'inline' | 'dialog';
  /** Style d'affichage iOS/Android. */
  display?: 'default' | 'compact' | 'inline' | 'spinner';
  confirmLabel?: string;
  cancelLabel?: string;
  label?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

type ExpoDateTimePickerComponent = ComponentType<DateTimePickerProps>;

function loadNativeDateTimePicker(): ExpoDateTimePickerComponent | null {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') {
    return null;
  }
  try {
    if (!requireOptionalNativeModule('ExpoUI')) {
      return null;
    }
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('@expo/ui/community/datetime-picker') as {
      DateTimePicker?: ExpoDateTimePickerComponent;
    };
    return mod.DateTimePicker ?? null;
  } catch {
    return null;
  }
}

const NativePicker = loadNativeDateTimePicker();

function clampDate(next: Date, min?: Date, max?: Date): Date {
  const ts = next.getTime();
  if (min && ts < min.getTime()) return new Date(min.getTime());
  if (max && ts > max.getTime()) return new Date(max.getTime());
  return next;
}

function formatFallbackValue(date: Date, mode: NativeDateTimePickerMode, locale?: string): string {
  try {
    const options: Intl.DateTimeFormatOptions =
      mode === 'time'
        ? { hour: '2-digit', minute: '2-digit' }
        : mode === 'datetime'
          ? { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }
          : { day: 'numeric', month: 'long', year: 'numeric' };
    return new Intl.DateTimeFormat(locale, options).format(date);
  } catch {
    return date.toISOString();
  }
}

export function NativeDateTimePicker({
  value,
  onChange,
  onDismiss,
  mode = 'date',
  minimumDate,
  maximumDate,
  disabled = false,
  locale,
  is24Hour = true,
  presentation = 'inline',
  display = 'default',
  confirmLabel,
  cancelLabel,
  label,
  style,
  testID,
}: NativeDateTimePickerProps) {
  const { palette, scheme } = useNativeTheme();

  if (NativePicker) {
    const handleValueChange = (_event: DateTimePickerChangeEvent, nextDate: Date) => {
      playHaptic('Selection');
      onChange(clampDate(nextDate, minimumDate, maximumDate));
    };

    return (
      <View style={[styles.wrap, style]} testID={testID}>
        {label ? (
          <NativeText variant="footnoteStrong" tone="secondary">
            {label}
          </NativeText>
        ) : null}
        <NativePicker
          value={value}
          mode={mode}
          minimumDate={minimumDate}
          maximumDate={maximumDate}
          disabled={disabled}
          locale={locale}
          is24Hour={is24Hour}
          display={display}
          presentation={presentation}
          accentColor={palette.primary}
          themeVariant={scheme}
          positiveButton={{ label: confirmLabel ?? t('common.confirm', 'Confirmer') }}
          negativeButton={{ label: cancelLabel ?? t('common.cancel', 'Annuler') }}
          onValueChange={handleValueChange}
          onDismiss={onDismiss}
        />
      </View>
    );
  }

  // Repli sûr (Expo Go / tests) : pas d'erreur native, ajustement par pas.
  const stepMs = mode === 'time' ? 15 * 60 * 1000 : 24 * 60 * 60 * 1000;
  const shift = (direction: -1 | 1) => {
    if (disabled) return;
    playHaptic('Selection');
    onChange(clampDate(new Date(value.getTime() + direction * stepMs), minimumDate, maximumDate));
  };

  return (
    <View style={[styles.wrap, style]} testID={testID}>
      {label ? (
        <NativeText variant="footnoteStrong" tone="secondary">
          {label}
        </NativeText>
      ) : null}
      <View
        style={[
          styles.fallbackRow,
          {
            backgroundColor: palette.surfaceElevated,
            borderColor: palette.border,
          },
          disabled ? styles.disabled : null,
        ]}
      >
        {mode === 'time' ? (
          <Clock size={18} color={palette.textSecondary} strokeWidth={1.9} />
        ) : (
          <Calendar size={18} color={palette.textSecondary} strokeWidth={1.9} />
        )}
        <NativeText variant="callout" tabularNums style={styles.fallbackValue} numberOfLines={1}>
          {formatFallbackValue(value, mode, locale)}
        </NativeText>
        <NativeIconButton
          icon={<Minus size={16} color={palette.text} strokeWidth={2} />}
          accessibilityLabel={t('datepicker.previous', 'Précédent')}
          variant="filled"
          size="sm"
          disabled={disabled}
          onPress={() => shift(-1)}
        />
        <NativeIconButton
          icon={<Plus size={16} color={palette.text} strokeWidth={2} />}
          accessibilityLabel={t('datepicker.next', 'Suivant')}
          variant="filled"
          size="sm"
          disabled={disabled}
          onPress={() => shift(1)}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: NATIVE_SPACING.xs,
  },
  fallbackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: NATIVE_SPACING.sm,
    paddingHorizontal: NATIVE_SPACING.gutter,
    paddingVertical: NATIVE_SPACING.sm,
    borderRadius: NATIVE_RADII.md,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
  },
  fallbackValue: {
    flex: 1,
    minWidth: 0,
  },
  disabled: {
    opacity: 0.45,
  },
});

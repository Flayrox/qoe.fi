// =====================================================================
// 📅 native-date-picker.web.tsx — Input date/heure natif navigateur Web
// =====================================================================
// Remplace `@expo/ui/community/datetime-picker` (qui renvoie `null` sur
// Web) par un véritable champ `<input type="date|time|datetime-local">`
// habillé aux jetons `useNativeTheme().palette` (zéro hex brut).
// =====================================================================

import { Calendar, Clock } from 'lucide-react-native';
import { createElement, type ChangeEvent, type CSSProperties } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { NATIVE_RADII, NATIVE_SPACING, NativeText, useNativeTheme } from '@qoe/ui/native';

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
  presentation?: 'inline' | 'dialog';
  display?: 'default' | 'compact' | 'inline' | 'spinner';
  confirmLabel?: string;
  cancelLabel?: string;
  label?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatInputValue(date: Date, mode: NativeDateTimePickerMode): string {
  if (!date || Number.isNaN(date.getTime())) return '';
  const yyyy = date.getFullYear();
  const mm = pad2(date.getMonth() + 1);
  const dd = pad2(date.getDate());
  const hh = pad2(date.getHours());
  const min = pad2(date.getMinutes());
  if (mode === 'time') return `${hh}:${min}`;
  if (mode === 'datetime') return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
  return `${yyyy}-${mm}-${dd}`;
}

function parseInputValue(raw: string, base: Date, mode: NativeDateTimePickerMode): Date | null {
  if (!raw) return null;
  if (mode === 'time') {
    const [hStr, mStr] = raw.split(':');
    const hours = Number(hStr);
    const minutes = Number(mStr);
    if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null;
    const next = new Date(base.getTime());
    next.setHours(hours, minutes, 0, 0);
    return next;
  }
  if (mode === 'date') {
    const [yStr, mStr, dStr] = raw.split('-');
    const year = Number(yStr);
    const month = Number(mStr);
    const day = Number(dStr);
    if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) return null;
    const next = new Date(base.getTime());
    next.setFullYear(year, month - 1, day);
    return next;
  }
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function NativeDateTimePicker({
  value,
  onChange,
  mode = 'date',
  minimumDate,
  maximumDate,
  disabled = false,
  label,
  style,
  testID,
}: NativeDateTimePickerProps) {
  const { palette, scheme } = useNativeTheme();
  const inputType = mode === 'datetime' ? 'datetime-local' : mode;

  const inputStyle: CSSProperties = {
    flex: 1,
    minWidth: 0,
    border: 'none',
    outline: 'none',
    backgroundColor: 'transparent',
    color: palette.text,
    fontSize: 15,
    fontFamily: 'inherit',
    fontVariantNumeric: 'tabular-nums',
    colorScheme: scheme,
    cursor: disabled ? 'not-allowed' : 'pointer',
  };

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const parsed = parseInputValue(event.target.value, value, mode);
    if (parsed) onChange(parsed);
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
          styles.field,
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
        {createElement('input', {
          type: inputType,
          value: formatInputValue(value, mode),
          min: minimumDate ? formatInputValue(minimumDate, mode) : undefined,
          max: maximumDate ? formatInputValue(maximumDate, mode) : undefined,
          disabled,
          'aria-label': label ?? t('datepicker.select', 'Choisir une date'),
          onChange: handleChange,
          style: inputStyle,
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: NATIVE_SPACING.xs,
  },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: NATIVE_SPACING.sm,
    minHeight: 44,
    paddingHorizontal: NATIVE_SPACING.gutter,
    borderRadius: NATIVE_RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  disabled: {
    opacity: 0.45,
  },
});

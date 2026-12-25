// ═══════════════════════════════════════════════════════════════════
// 📋 NativeListSection / NativeListRow / NativeToggleRow /
//    NativeSelectRow / NativeActionRow / NativeListSeparator
// ═══════════════════════════════════════════════════════════════════
// Les listes réglages, résultats et conversations partagent la même
// rangée : icône ou avatar, libellé + description, action à droite.
// ═══════════════════════════════════════════════════════════════════

import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Switch,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';

import { NativeCard, NativeDivider } from './Card';
import { NativeText } from './Text';
import { useNativeTheme } from './theme';
import { NATIVE_RADII, NATIVE_SPACING } from './tokens';

export interface NativeListSectionProps {
  title?: string;
  footnote?: ReactNode;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}

export function NativeListSection({ title, footnote, children, style }: NativeListSectionProps) {
  const { palette } = useNativeTheme();
  return (
    <View style={[styles.section, style]}>
      {title ? (
        <NativeText
          variant="micro"
          tone="secondary"
          style={[styles.sectionTitle, { color: palette.textSecondary }]}
        >
          {title.toLocaleUpperCase()}
        </NativeText>
      ) : null}
      <NativeCard variant="outlined" padding="none" style={styles.sectionCard}>
        {children}
      </NativeCard>
      {footnote ? (
        typeof footnote === 'string' ? (
          <NativeText variant="caption" tone="secondary" style={styles.footnote}>
            {footnote}
          </NativeText>
        ) : (
          footnote
        )
      ) : null}
    </View>
  );
}

export function NativeListSeparator({
  inset = 0,
  style,
}: {
  inset?: number | 'icon';
  style?: StyleProp<ViewStyle>;
}) {
  return <NativeDivider inset={inset} style={style} />;
}

export interface NativeListRowProps {
  label: string;
  description?: string;
  leading?: ReactNode;
  icon?: ReactNode;
  right?: ReactNode;
  showChevron?: boolean;
  onPress?: () => void;
  disabled?: boolean;
  loading?: boolean;
  destructive?: boolean;
  selected?: boolean;
  /** Force l'état pressé (labo UI uniquement). */
  pressed?: boolean;
  style?: StyleProp<ViewStyle>;
  labelStyle?: StyleProp<TextStyle>;
  descriptionStyle?: StyleProp<TextStyle>;
  accessibilityLabel?: string;
  testID?: string;
}

export function NativeListRow({
  label,
  description,
  leading,
  icon,
  right,
  showChevron: showChevronProp,
  onPress,
  disabled = false,
  loading = false,
  destructive = false,
  selected = false,
  pressed = false,
  style,
  labelStyle,
  descriptionStyle,
  accessibilityLabel,
  testID,
}: NativeListRowProps) {
  const { palette } = useNativeTheme();
  const blocked = disabled || loading;
  const showChevron = showChevronProp ?? Boolean(onPress);

  const content = (
    <>
      {leading ? (
        <View style={styles.leading}>{leading}</View>
      ) : icon ? (
        <View style={[styles.iconWrap, { backgroundColor: palette.backgroundElement }]}>
          {icon}
        </View>
      ) : null}
      <View style={styles.body}>
        <NativeText
          variant="callout"
          tone={destructive ? 'danger' : 'default'}
          numberOfLines={2}
          style={labelStyle}
        >
          {label}
        </NativeText>
        {description ? (
          <NativeText variant="caption" tone="secondary" numberOfLines={3} style={descriptionStyle}>
            {description}
          </NativeText>
        ) : null}
      </View>
      {loading ? (
        <ActivityIndicator size="small" color={palette.textSecondary} />
      ) : right !== undefined ? (
        right
      ) : showChevron && onPress ? (
        <NativeText variant="subheading" tone="tertiary" style={styles.chevron}>
          ›
        </NativeText>
      ) : selected ? (
        <NativeText variant="bodyStrong" tone="brand">
          ✓
        </NativeText>
      ) : null}
    </>
  );

  const rowStyle = [
    styles.row,
    { backgroundColor: pressed ? palette.backgroundSelected : 'transparent' },
    blocked ? { opacity: 0.45 } : null,
    style,
  ];

  if (!onPress) {
    return (
      <View style={rowStyle} testID={testID}>
        {content}
      </View>
    );
  }

  return (
    <Pressable
      onPress={onPress}
      disabled={blocked}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: blocked, selected }}
      testID={testID}
      style={({ pressed: nativePressed }) => [
        styles.row,
        {
          backgroundColor: pressed || nativePressed ? palette.backgroundSelected : 'transparent',
        },
        blocked ? { opacity: 0.45 } : null,
        style,
      ]}
    >
      {content}
    </Pressable>
  );
}

export function NativeToggleRow({
  label,
  description,
  value,
  onValueChange,
  disabled = false,
  pressed = false,
  style,
  testID,
}: {
  label: string;
  description?: string;
  value: boolean;
  onValueChange: (next: boolean) => void;
  disabled?: boolean;
  pressed?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const { palette } = useNativeTheme();
  return (
    <View
      style={[
        styles.row,
        pressed ? { backgroundColor: palette.backgroundSelected } : null,
        disabled ? { opacity: 0.45 } : null,
        style,
      ]}
      testID={testID}
    >
      <View style={styles.body}>
        <NativeText variant="callout">{label}</NativeText>
        {description ? (
          <NativeText variant="caption" tone="secondary">
            {description}
          </NativeText>
        ) : null}
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        disabled={disabled}
        trackColor={{ false: palette.borderStrong, true: palette.primary }}
        thumbColor={palette.card}
        ios_backgroundColor={palette.borderStrong}
      />
    </View>
  );
}

export function NativeSelectRow({
  label,
  description,
  valueLabel,
  onPress,
  disabled = false,
  loading = false,
  pressed = false,
  style,
  testID,
}: {
  label: string;
  description?: string;
  valueLabel: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  pressed?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const { palette } = useNativeTheme();
  return (
    <NativeListRow
      label={label}
      description={description}
      onPress={onPress}
      disabled={disabled}
      loading={loading}
      pressed={pressed}
      showChevron={false}
      style={style}
      testID={testID}
      right={
        <View style={styles.selectRight}>
          <NativeText variant="caption" tone="secondary" numberOfLines={1}>
            {valueLabel}
          </NativeText>
          <NativeText variant="caption" tone="tertiary" style={{ color: palette.textTertiary }}>
            ⌄
          </NativeText>
        </View>
      }
    />
  );
}

export function NativeActionRow({
  label,
  onPress,
  destructive = false,
  disabled = false,
  busy = false,
  busyLabel,
  pressed = false,
  style,
  testID,
}: {
  label: string;
  onPress: () => void;
  destructive?: boolean;
  disabled?: boolean;
  busy?: boolean;
  busyLabel?: string;
  pressed?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const { palette } = useNativeTheme();
  const blocked = disabled || busy;
  return (
    <Pressable
      onPress={onPress}
      disabled={blocked}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: blocked, busy }}
      testID={testID}
      style={({ pressed: nativePressed }) => [
        styles.actionRow,
        {
          backgroundColor: pressed || nativePressed ? palette.backgroundSelected : 'transparent',
          opacity: disabled ? 0.45 : 1,
        },
        style,
      ]}
    >
      {busy ? <ActivityIndicator size="small" color={palette.primary} /> : null}
      <NativeText variant="callout" tone={destructive ? 'danger' : 'brand'} align="center">
        {busy ? (busyLabel ?? label) : label}
      </NativeText>
    </Pressable>
  );
}

export function NativeFootnote({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<TextStyle>;
}) {
  return (
    <NativeText variant="caption" tone="secondary" style={[styles.footnote, style]}>
      {children}
    </NativeText>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: NATIVE_SPACING.sm,
  },
  sectionTitle: {
    marginLeft: NATIVE_SPACING.sm,
    letterSpacing: 0.6,
  },
  sectionCard: {
    overflow: 'hidden',
  },
  footnote: {
    marginHorizontal: NATIVE_SPACING.sm,
    lineHeight: 17,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: NATIVE_SPACING.md,
    paddingHorizontal: NATIVE_SPACING.md,
    paddingVertical: 12,
    minHeight: 52,
  },
  leading: {
    flexShrink: 0,
  },
  iconWrap: {
    width: 34,
    height: 34,
    borderRadius: NATIVE_RADII.sm + 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  chevron: {
    lineHeight: 22,
  },
  selectRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    maxWidth: 160,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: NATIVE_SPACING.sm,
    minHeight: 52,
    paddingHorizontal: NATIVE_SPACING.md,
    paddingVertical: 12,
  },
});

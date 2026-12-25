// =====================================================================
// ⭕ CharProgress — Compteur circulaire de caractères (Design System v2)
// =====================================================================
// Pastille compacte en `tabular-nums` sans SVG ni hex brut : bordure
// vermillon (`palette.primary`), ambre (`palette.warning`) à <= 20 car.,
// rouge (`palette.destructive`) en dépassement.
// =====================================================================

import { StyleSheet, View } from 'react-native';

import { PENSEE_CHAR_LIMIT } from '@qoe/schemas';
import { NativeText, useNativeTheme } from '@/components/ui';
import { t } from '@/lib/i18n';

const SIZE = 30;

export function CharProgress({ count, max = PENSEE_CHAR_LIMIT }: { count: number; max?: number }) {
  const { palette } = useNativeTheme();
  const remaining = max - count;
  const overLimit = remaining < 0;
  const nearLimit = remaining <= 20;

  const ringColor = overLimit ? palette.destructive : nearLimit ? palette.warning : palette.primary;
  const bgColor = overLimit || nearLimit ? palette.primarySoft : palette.surfaceElevated;
  const textColor = overLimit
    ? palette.destructive
    : nearLimit
      ? palette.warning
      : palette.textSecondary;

  return (
    <View
      style={[
        styles.wrap,
        {
          backgroundColor: bgColor,
          borderColor: ringColor,
        },
      ]}
      accessibilityLabel={t('compose.chars_remaining', '{count} caractères restants', {
        count: remaining,
      })}
    >
      <NativeText variant="micro" color={textColor} tabularNums scale={false} style={styles.count}>
        {remaining}
      </NativeText>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    minWidth: SIZE,
    height: SIZE,
    paddingHorizontal: 5,
    borderRadius: SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
  },
  count: {
    fontSize: 10.5,
    lineHeight: 12,
    fontWeight: '700',
  },
});

// =====================================================================
// ⭕ CharProgress — Anneau SVG progressif façon X / Bluesky
// =====================================================================
// - Au repos : fin anneau discret (aucun chiffre bruitant).
// - En frappe : se remplit progressivement en vermillon (`palette.primary`).
// - <= 40 car. restants : passe en ambre (`palette.warning`).
// - <= 20 car. restants (ou dépassement) : affiche le décompte `tabular-nums`.
// =====================================================================

import { StyleSheet, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { PENSEE_CHAR_LIMIT } from '@qoe/schemas';
import { NativeText, useNativeTheme } from '@/components/ui';
import { t } from '@/lib/i18n';

const BASE_SIZE = 22;
const ACTIVE_SIZE = 28;
const STROKE_WIDTH = 2.2;

export function CharProgress({ count, max = PENSEE_CHAR_LIMIT }: { count: number; max?: number }) {
  const { palette } = useNativeTheme();
  const remaining = max - count;
  const overLimit = remaining < 0;
  const showNumber = remaining <= 20;
  const nearLimit = remaining <= 40;
  const progress = Math.min(1, Math.max(0, count / Math.max(1, max)));

  const size = showNumber ? ACTIVE_SIZE : BASE_SIZE;
  const radius = (size - STROKE_WIDTH) / 2;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - progress);

  const ringColor = overLimit ? palette.destructive : nearLimit ? palette.warning : palette.primary;
  const textColor = overLimit ? palette.destructive : palette.warning;

  return (
    <View
      style={[styles.wrap, { width: size, height: size }]}
      accessibilityLabel={t('compose.chars_remaining', '{count} caractères restants', {
        count: remaining,
      })}
    >
      <Svg width={size} height={size} style={styles.svg}>
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={palette.border}
          strokeWidth={STROKE_WIDTH}
          fill="none"
          opacity={count === 0 ? 0.55 : 0.9}
        />
        {count > 0 ? (
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke={ringColor}
            strokeWidth={STROKE_WIDTH}
            strokeLinecap="round"
            fill="none"
            strokeDasharray={`${circumference} ${circumference}`}
            strokeDashoffset={strokeDashoffset}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        ) : null}
      </Svg>

      {showNumber ? (
        <NativeText
          variant="micro"
          color={textColor}
          tabularNums
          scale={false}
          style={styles.count}
        >
          {remaining}
        </NativeText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  svg: {
    position: 'absolute',
  },
  count: {
    fontSize: 10,
    lineHeight: 12,
    fontWeight: '700',
  },
});

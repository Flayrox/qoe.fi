// ═══════════════════════════════════════════════════════════════════
// 🔤 NativeText — texte mobile unifié (variantes + tons + échelle)
// ═══════════════════════════════════════════════════════════════════

import type { ReactNode } from 'react';
import { Text as RNText, type StyleProp, type TextProps, type TextStyle } from 'react-native';

import { NATIVE_TEXT_VARIANTS, type NativeTextVariant } from './tokens';
import { useNativeTheme, type NativePalette } from './theme';

export type NativeTextTone =
  | 'default'
  | 'secondary'
  | 'tertiary'
  | 'brand'
  | 'danger'
  | 'success'
  | 'onPrimary'
  | 'onDestructive'
  | 'inherit';

export interface NativeTextProps extends Omit<TextProps, 'style' | 'children'> {
  variant?: NativeTextVariant;
  tone?: NativeTextTone;
  /** Couleur explicite (jeton du thème, jamais un hex dans un écran). */
  color?: string;
  align?: 'left' | 'center' | 'right';
  italic?: boolean;
  /** Désactive l'échelle de texte du labo/app (ex. badges). */
  scale?: boolean;
  style?: StyleProp<TextStyle>;
  children?: ReactNode;
}

export function toneColor(tone: NativeTextTone, palette: NativePalette): string | undefined {
  switch (tone) {
    case 'secondary':
      return palette.textSecondary;
    case 'tertiary':
      return palette.textTertiary;
    case 'brand':
      return palette.primary;
    case 'danger':
      return palette.destructive;
    case 'success':
      return palette.success;
    case 'onPrimary':
      return palette.onPrimary;
    case 'onDestructive':
      return palette.onDestructive;
    case 'inherit':
      return undefined;
    default:
      return palette.text;
  }
}

export function NativeText({
  variant = 'body',
  tone = 'default',
  color,
  align,
  italic,
  scale = true,
  style,
  children,
  ...rest
}: NativeTextProps) {
  const { palette, fontScale } = useNativeTheme();
  const metrics = NATIVE_TEXT_VARIANTS[variant];
  const factor = scale ? fontScale : 1;

  return (
    <RNText
      style={[
        {
          color: color ?? toneColor(tone, palette),
          fontSize: Math.round(metrics.fontSize * factor * 10) / 10,
          lineHeight: Math.round(metrics.lineHeight * factor * 10) / 10,
          fontWeight: metrics.fontWeight,
          letterSpacing: metrics.letterSpacing,
        },
        align ? { textAlign: align } : null,
        italic ? { fontStyle: 'italic' } : null,
        style,
      ]}
      {...rest}
    >
      {children}
    </RNText>
  );
}

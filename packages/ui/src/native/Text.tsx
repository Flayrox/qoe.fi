// ═══════════════════════════════════════════════════════════════════
// 🔤 NativeText — texte mobile unifié (Stream sans-serif + Éditorial Newsreader)
// ═══════════════════════════════════════════════════════════════════

import type { ReactNode } from 'react';
import {
  Platform,
  Text as RNText,
  type StyleProp,
  type TextProps,
  type TextStyle,
} from 'react-native';

import { NATIVE_TEXT_VARIANTS, type NativeTextVariant, type NativeTextVariantSpec } from './tokens';
import { useNativeTheme, type NativePalette } from './theme';

export type NativeTextTone =
  | 'default'
  | 'secondary'
  | 'tertiary'
  | 'brand'
  | 'link'
  | 'danger'
  | 'success'
  | 'onPrimary'
  | 'onDestructive'
  | 'onMedia'
  | 'onMediaMuted'
  | 'inherit';

export interface NativeTextProps extends Omit<TextProps, 'style' | 'children'> {
  variant?: NativeTextVariant;
  tone?: NativeTextTone;
  /** Couleur explicite (jeton du thème, jamais un hex dans un écran). */
  color?: string;
  align?: 'left' | 'center' | 'right';
  italic?: boolean;
  /** Force les chiffres à chasse fixe (`tabular-nums`, actif par défaut sur `counter`). */
  tabularNums?: boolean;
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
    case 'link':
      return palette.link;
    case 'danger':
      return palette.destructive;
    case 'success':
      return palette.success;
    case 'onPrimary':
      return palette.onPrimary;
    case 'onDestructive':
      return palette.onDestructive;
    case 'onMedia':
      return palette.onMedia;
    case 'onMediaMuted':
      return palette.onMediaMuted;
    case 'inherit':
      return undefined;
    default:
      return palette.text;
  }
}

function resolveEditorialFontStyle(
  metrics: NativeTextVariantSpec,
  italic?: boolean
): Pick<TextStyle, 'fontFamily' | 'fontWeight' | 'fontStyle'> {
  const isItalic = italic ?? metrics.fontStyle === 'italic';

  if (!metrics.fontFamily) {
    return {
      fontWeight: metrics.fontWeight,
      ...(isItalic ? { fontStyle: 'italic' as const } : null),
    };
  }

  // Sur Web, pile CSS avec repli serif propre.
  if (Platform.OS === 'web') {
    return {
      fontFamily: `"${metrics.fontFamily}", "Newsreader", ui-serif, Georgia, serif`,
      fontWeight: metrics.fontWeight,
      ...(isItalic ? { fontStyle: 'italic' as const } : null),
    };
  }

  // Sur iOS/Android, chaque graisse Newsreader est un nom de fonte statique
  // (`@expo-google-fonts/newsreader`). Ne pas imposer `fontWeight` sur Android
  // pour éviter le repli vers Roboto Bold.
  const resolvedFamily =
    isItalic && metrics.fontFamily === 'Newsreader_400Regular'
      ? 'Newsreader_400Regular_Italic'
      : metrics.fontFamily;

  if (Platform.OS === 'android') {
    return {
      fontFamily: resolvedFamily,
      ...(isItalic && !resolvedFamily.endsWith('_Italic')
        ? { fontStyle: 'italic' as const }
        : null),
    };
  }

  return {
    fontFamily: resolvedFamily,
    ...(isItalic && !resolvedFamily.endsWith('_Italic') ? { fontStyle: 'italic' as const } : null),
  };
}

export function NativeText({
  variant = 'body',
  tone = 'default',
  color,
  align,
  italic,
  tabularNums,
  scale = true,
  style,
  children,
  ...rest
}: NativeTextProps) {
  const { palette, fontScale } = useNativeTheme();
  const metrics: NativeTextVariantSpec = NATIVE_TEXT_VARIANTS[variant];
  const factor = scale ? fontScale : 1;
  const useTabular = tabularNums ?? Boolean(metrics.tabularNums);
  const fontStyle = resolveEditorialFontStyle(metrics, italic);

  return (
    <RNText
      style={[
        {
          color: color ?? toneColor(tone, palette),
          fontSize: Math.round(metrics.fontSize * factor * 10) / 10,
          lineHeight: Math.round(metrics.lineHeight * factor * 10) / 10,
          letterSpacing: metrics.letterSpacing,
          ...fontStyle,
        },
        useTabular ? styles.tabularNums : null,
        align ? { textAlign: align } : null,
        style,
      ]}
      {...rest}
    >
      {children}
    </RNText>
  );
}

const styles = {
  tabularNums: { fontVariant: ['tabular-nums'] as TextStyle['fontVariant'] },
};

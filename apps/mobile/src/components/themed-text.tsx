import type { ComponentProps } from 'react';
import { Platform, type StyleProp, type TextStyle } from 'react-native';

import { NativeText, type NativeTextVariant } from '@qoe/ui/native';
import { Fonts, ThemeColor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export type ThemedTextProps = ComponentProps<typeof NativeText> & {
  type?: 'default' | 'title' | 'small' | 'smallBold' | 'subtitle' | 'link' | 'linkPrimary' | 'code';
  themeColor?: ThemeColor;
  style?: StyleProp<TextStyle>;
};

const LEGACY_VARIANTS: Record<NonNullable<ThemedTextProps['type']>, NativeTextVariant> = {
  default: 'body',
  title: 'hero',
  small: 'footnote',
  smallBold: 'footnoteStrong',
  subtitle: 'display',
  link: 'link',
  linkPrimary: 'link',
  code: 'code',
};

/**
 * Adaptateur historique de `NativeText` (@qoe/ui/native). Les nouveaux
 * écrans importent directement `NativeText` et ses variantes.
 */
export function ThemedText({
  style,
  type = 'default',
  themeColor,
  variant,
  color,
  ...rest
}: ThemedTextProps) {
  const theme = useTheme();

  return (
    <NativeText
      {...rest}
      variant={variant ?? LEGACY_VARIANTS[type]}
      color={color ?? theme[themeColor ?? 'text']}
      style={[
        type === 'linkPrimary' ? { color: theme.primary } : null,
        type === 'code'
          ? { fontFamily: Fonts.mono, fontWeight: Platform.select({ android: 700 }) ?? 500 }
          : null,
        style,
      ]}
    />
  );
}

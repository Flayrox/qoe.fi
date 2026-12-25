/**
 * Thème mobile — lit la palette unifiée de `@qoe/ui/native`, elle-même
 * construite depuis `@qoe/theme/native` (source de vérité des couleurs).
 * Le contraste renforcé et le thème clair/sombre sont fournis par le
 * provider natif monté dans les providers de l'app.
 */

import { useMemo } from 'react';

import { useNativeTheme } from '@qoe/ui/native';
import type { ThemeColor } from '@/constants/theme';

type ThemePalette = { [K in ThemeColor]: string };

export function useTheme(): ThemePalette {
  const { palette } = useNativeTheme();

  return useMemo(
    () => ({
      text: palette.text,
      background: palette.background,
      card: palette.card,
      backgroundElement: palette.backgroundElement,
      backgroundSelected: palette.backgroundSelected,
      textSecondary: palette.textSecondary,
      sidebar: palette.sidebar,
      primary: palette.primary,
      link: palette.link,
      border: palette.border,
      destructive: palette.destructive,
      success: palette.success,
    }),
    [palette]
  );
}

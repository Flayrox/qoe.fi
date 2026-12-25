// ═══════════════════════════════════════════════════════════════════
// 🎨 @qoe/ui/native — thème des composants mobiles
// ═══════════════════════════════════════════════════════════════════
// S'appuie uniquement sur `@qoe/theme/native` (mêmes jetons que le web).
// Le provider mobile transmet le thème effectif, le contraste renforcé,
// l'échelle de texte et « réduire les animations ». Un provider imbriqué
// (labo UI) peut forcer clair/sombre et une taille de texte sans toucher
// aux réglages de l'app.
// ═══════════════════════════════════════════════════════════════════

import { createContext, useContext, useMemo, type PropsWithChildren } from 'react';
import { useColorScheme as useRNColorScheme } from 'react-native';

import { nativeTokens } from '@qoe/theme/native';

export type NativeScheme = 'light' | 'dark';
export type NativeThemeMode = NativeScheme | 'system';

export interface NativePalette {
  text: string;
  textSecondary: string;
  textTertiary: string;
  background: string;
  card: string;
  backgroundElement: string;
  backgroundSelected: string;
  sidebar: string;
  primary: string;
  primaryPressed: string;
  onPrimary: string;
  link: string;
  border: string;
  borderStrong: string;
  destructive: string;
  destructivePressed: string;
  onDestructive: string;
  success: string;
  onSuccess: string;
  warning: string;
  onWarning: string;
  info: string;
  onInfo: string;
  input: string;
  overlay: string;
  shadow: string;
  skeleton: string;
  scrim: string;
}

export interface NativeThemeValue {
  scheme: NativeScheme;
  palette: NativePalette;
  highContrast: boolean;
  fontScale: number;
  reduceMotion: boolean;
  /** Applique l'échelle de texte à une taille de référence. */
  font: (size: number) => number;
}

const MIN_SCALE = 0.8;
const MAX_SCALE = 1.6;

/** Convertit le pourcentage serveur (ou une valeur absente) en facteur sûr. */
export function normalizeFontScale(percent: number | null | undefined): number {
  if (typeof percent !== 'number' || !Number.isFinite(percent) || percent <= 0) {
    return 1;
  }
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, percent / 100));
}

/** Applique l'échelle à une taille en points/pixels (arrondi 0,1). */
export function scaleFontSize(size: number, scale: number): number {
  return Math.round(size * scale * 10) / 10;
}

export function buildNativePalette(scheme: NativeScheme, highContrast = false): NativePalette {
  const t = nativeTokens[scheme];
  const palette: NativePalette = {
    text: t.foreground,
    textSecondary: t.textSecondary,
    textTertiary: t.textTertiary,
    // La page mobile (deck/feed) garde la surface `card` : blanc pur en
    // clair, #121215 en sombre, comme les pensées et articles.
    background: t.card,
    card: t.card,
    backgroundElement: t.surface2,
    backgroundSelected: t.surface3,
    sidebar: t.background,
    primary: t.primary,
    primaryPressed: t.vermillion['600'],
    onPrimary: t.primaryForeground,
    link: t.primary,
    border: t.border,
    borderStrong: t.borderStrong,
    destructive: t.destructive,
    destructivePressed: t.vermillion['600'],
    onDestructive: '#ffffff',
    success: t.success,
    onSuccess: '#052e16',
    warning: t.neural.amber,
    onWarning: '#451a03',
    info: t.neural.blue,
    onInfo: '#ffffff',
    input: t.input,
    overlay: scheme === 'dark' ? 'rgba(0, 0, 0, 0.6)' : 'rgba(0, 0, 0, 0.38)',
    shadow: '#000000',
    skeleton: t.surface3,
    scrim: scheme === 'dark' ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.06)',
  };

  if (!highContrast) return palette;

  return scheme === 'light'
    ? {
        ...palette,
        text: '#000000',
        textSecondary: '#1f1f24',
        border: '#000000',
        borderStrong: '#000000',
        backgroundElement: '#d4d4da',
        backgroundSelected: '#b8b8c0',
        input: '#c8c8d0',
      }
    : {
        ...palette,
        text: '#ffffff',
        textSecondary: '#e0e0e6',
        border: '#ffffff',
        borderStrong: '#ffffff',
        backgroundElement: '#26262b',
        backgroundSelected: '#3a3a42',
        input: '#26262b',
      };
}

export interface ResolveNativeThemeOptions {
  mode?: NativeThemeMode;
  systemScheme?: NativeScheme;
  highContrast?: boolean;
  fontScale?: number;
  reduceMotion?: boolean;
}

export function resolveNativeTheme({
  mode = 'system',
  systemScheme = 'light',
  highContrast = false,
  fontScale = 1,
  reduceMotion = false,
}: ResolveNativeThemeOptions = {}): NativeThemeValue {
  const scheme: NativeScheme = mode === 'system' ? systemScheme : mode;
  const safeScale = Number.isFinite(fontScale) && fontScale > 0 ? fontScale : 1;
  return {
    scheme,
    palette: buildNativePalette(scheme, highContrast),
    highContrast,
    fontScale: safeScale,
    reduceMotion,
    font: (size: number) => scaleFontSize(size, safeScale),
  };
}

const NativeThemeContext = createContext<NativeThemeValue | null>(null);
NativeThemeContext.displayName = 'NativeThemeContext';

export interface NativeUIProviderProps {
  mode?: NativeThemeMode;
  highContrast?: boolean;
  /** Pourcentage (90, 100, 110, 125) ou facteur déjà normalisé ? Non : facteur sûr. */
  fontScale?: number;
  reduceMotion?: boolean;
}

export function NativeUIProvider({
  mode = 'system',
  highContrast = false,
  fontScale = 1,
  reduceMotion = false,
  children,
}: PropsWithChildren<NativeUIProviderProps>) {
  const system = useRNColorScheme();
  const systemScheme: NativeScheme = system === 'dark' ? 'dark' : 'light';
  const value = useMemo(
    () =>
      resolveNativeTheme({
        mode,
        systemScheme,
        highContrast,
        fontScale,
        reduceMotion,
      }),
    [mode, systemScheme, highContrast, fontScale, reduceMotion]
  );

  return <NativeThemeContext.Provider value={value}>{children}</NativeThemeContext.Provider>;
}

export function useNativeTheme(): NativeThemeValue {
  const context = useContext(NativeThemeContext);
  const system = useRNColorScheme();
  const fallback = useMemo(
    () => resolveNativeTheme({ systemScheme: system === 'dark' ? 'dark' : 'light' }),
    [system]
  );
  return context ?? fallback;
}

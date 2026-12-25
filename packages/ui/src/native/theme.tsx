// ═══════════════════════════════════════════════════════════════════
// 🎨 @qoe/ui/native — thème des composants mobiles
// ═══════════════════════════════════════════════════════════════════
// S'appuie uniquement sur `@qoe/theme/native` (mêmes jetons que le web).
// Le provider mobile transmet le thème effectif, le contraste renforcé,
// l'échelle de texte, « réduire les animations » et le contexte d'accent :
//   - `reader` : vermillon de marque (fil, profil, lecture) ;
//   - `studio` : indigo dédié (mode studio, comme une autre app).
// Un provider imbriqué (`NativeAccentProvider`) change l'accent d'un
// sous-arbre entier sans toucher aux réglages de l'app.
// ═══════════════════════════════════════════════════════════════════

import { createContext, useContext, useMemo, type PropsWithChildren } from 'react';
import { useColorScheme as useRNColorScheme } from 'react-native';

import { nativeTokens } from '@qoe/theme/native';

export type NativeScheme = 'light' | 'dark';
export type NativeThemeMode = NativeScheme | 'system';
export type NativeAccentContext = 'reader' | 'studio';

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
  /** Fond teinté de l'accent courant (pastilles, badges, états vides). */
  primarySoft: string;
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
  /** Fond translucide des barres flottantes en verre. */
  glass: string;
  /** Filet fin des surfaces en verre. */
  glassBorder: string;
}

export interface NativeThemeValue {
  scheme: NativeScheme;
  palette: NativePalette;
  /** Contexte d'accent actif (lecture ou studio). */
  accent: NativeAccentContext;
  highContrast: boolean;
  fontScale: number;
  reduceMotion: boolean;
  /** Applique l'échelle de texte à une taille de référence. */
  font: (size: number) => number;
}

const MIN_SCALE = 0.8;
const MAX_SCALE = 1.6;

const STUDIO_ACCENT = {
  light: {
    primary: '#4f46e5',
    pressed: '#4338ca',
    soft: 'rgba(79, 70, 229, 0.10)',
    onPrimary: '#ffffff',
  },
  dark: {
    primary: '#818cf8',
    pressed: '#6366f1',
    soft: 'rgba(129, 140, 248, 0.18)',
    onPrimary: '#0b0b12',
  },
} as const;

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

export function buildNativePalette(
  scheme: NativeScheme,
  highContrast = false,
  accent: NativeAccentContext = 'reader'
): NativePalette {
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
    primarySoft: scheme === 'dark' ? 'rgba(238, 75, 43, 0.18)' : 'rgba(238, 75, 43, 0.10)',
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
    glass: scheme === 'dark' ? 'rgba(18, 18, 22, 0.68)' : 'rgba(255, 255, 255, 0.72)',
    glassBorder: scheme === 'dark' ? 'rgba(255, 255, 255, 0.10)' : 'rgba(0, 0, 0, 0.08)',
  };

  // Accent studio : l'app de gestion a sa propre couleur, indépendante de la
  // marque vermillon de la lecture.
  if (accent === 'studio') {
    const studio = STUDIO_ACCENT[scheme];
    palette.primary = studio.primary;
    palette.primaryPressed = studio.pressed;
    palette.primarySoft = studio.soft;
    palette.onPrimary = studio.onPrimary;
    palette.link = studio.primary;
  }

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
  accent?: NativeAccentContext;
}

export function resolveNativeTheme({
  mode = 'system',
  systemScheme = 'light',
  highContrast = false,
  fontScale = 1,
  reduceMotion = false,
  accent = 'reader',
}: ResolveNativeThemeOptions = {}): NativeThemeValue {
  const scheme: NativeScheme = mode === 'system' ? systemScheme : mode;
  const safeScale = Number.isFinite(fontScale) && fontScale > 0 ? fontScale : 1;
  return {
    scheme,
    palette: buildNativePalette(scheme, highContrast, accent),
    accent,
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
  accent?: NativeAccentContext;
}

export function NativeUIProvider({
  mode = 'system',
  highContrast = false,
  fontScale = 1,
  reduceMotion = false,
  accent = 'reader',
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
        accent,
      }),
    [mode, systemScheme, highContrast, fontScale, reduceMotion, accent]
  );

  return <NativeThemeContext.Provider value={value}>{children}</NativeThemeContext.Provider>;
}

/**
 * Change le contexte d'accent d'un sous-arbre (ex. tout le studio passe en
 * indigo) en conservant le schéma, l'échelle de texte et le contraste.
 */
export function NativeAccentProvider({
  accent,
  children,
}: PropsWithChildren<{ accent: NativeAccentContext }>) {
  const parent = useNativeTheme();
  const value = useMemo<NativeThemeValue>(
    () => ({
      ...parent,
      accent,
      palette: buildNativePalette(parent.scheme, parent.highContrast, accent),
    }),
    [parent, accent]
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

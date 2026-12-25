// ═══════════════════════════════════════════════════════════════════
// 🎨 @qoe/ui/native — thème des composants mobiles (Design System v2)
// ═══════════════════════════════════════════════════════════════════
// Source unique : `@qoe/theme/native`. Zéro hex brut dans ce fichier.
// - Contenu : blanc pur (#ffffff) en clair, noir OLED (#000000) en sombre.
// - Accent de marque unique : vermillon (#ee4b2b clair / #f25a3c OLED),
//   identique en lecture et dans la facette Créateur (fin du Studio indigo).
// - Facette Créateur : identifiée par `creatorSurface` / `creatorBorder`
//   et `surfaceContext: 'creator'` (exposé via `NativeAccentProvider`).
// ═══════════════════════════════════════════════════════════════════

import { createContext, useContext, useMemo, type PropsWithChildren } from 'react';
import { useColorScheme as useRNColorScheme } from 'react-native';

import { nativeHighContrastTokens, nativeTokens } from '@qoe/theme/native';

export type NativeScheme = 'light' | 'dark';
export type NativeThemeMode = NativeScheme | 'system';
export type NativeSurfaceContext = 'reader' | 'creator';
/**
 * Alias rétro-compatible : `'studio'` est mappé vers `surfaceContext: 'creator'`
 * sans jamais modifier l'accent primaire vermillon.
 */
export type NativeAccentContext = 'reader' | 'creator' | 'studio';

export interface NativePalette {
  text: string;
  textSecondary: string;
  textTertiary: string;
  /** Canevas principal (#ffffff clair / #000000 OLED sombre). */
  background: string;
  /** Cartes éditoriales & sections groupées (#ffffff / #111114). */
  card: string;
  /** Surfaces élevées (inputs, search pill, chips inactives, citations). */
  surfaceElevated: string;
  /** États pressés et sélections actives. */
  surfaceSelected: string;
  /** Alias rétro-compatible de `surfaceElevated`. */
  backgroundElement: string;
  /** Alias rétro-compatible de `surfaceSelected`. */
  backgroundSelected: string;
  /** Surface papier chaud / carbone chaud de la facette Créateur. */
  creatorSurface: string;
  /** Bordure des cartes et métriques créateur. */
  creatorBorder: string;
  sidebar: string;
  primary: string;
  primaryPressed: string;
  /** Fond teinté de l'accent courant (pastilles, badges, états non-lus). */
  primarySoft: string;
  onPrimary: string;
  link: string;
  /** Couleurs d'engagement social (cœur vermillon, repost vert, signet ambre). */
  engagementLike: string;
  engagementRepost: string;
  engagementBookmark: string;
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
  /** Texte blanc invariant posé sur photo ou couverture. */
  onMedia: string;
  /** Texte atténué invariant posé sur photo ou couverture. */
  onMediaMuted: string;
  /** Voile lisible sur photo/couverture (badge Premium, hero). */
  mediaScrim: string;
  input: string;
  overlay: string;
  shadow: string;
  skeleton: string;
  scrim: string;
  /** Fond translucide du chrome flottant (opaque si highContrast). */
  glass: string;
  /** Filet fin 0,5pt du chrome flottant. */
  glassBorder: string;
  /** Liseré spéculaire supérieur discret (iOS < 26 / matériaux). */
  glassHighlight: string;
}

export interface NativeThemeValue {
  scheme: NativeScheme;
  palette: NativePalette;
  /** Contexte d'accent historique (conservé pour compatibilité). */
  accent: NativeAccentContext;
  /** Contexte de surface actif (`reader` ou `creator`). */
  surfaceContext: NativeSurfaceContext;
  highContrast: boolean;
  fontScale: number;
  reduceMotion: boolean;
  /** Applique l'échelle de texte à une taille de référence. */
  font: (size: number) => number;
}

const MIN_SCALE = 0.8;
const MAX_SCALE = 1.6;

function normalizeSurfaceContext(
  surfaceContext?: NativeSurfaceContext,
  accent?: NativeAccentContext
): NativeSurfaceContext {
  if (surfaceContext) return surfaceContext;
  return accent === 'studio' || accent === 'creator' ? 'creator' : 'reader';
}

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
  _accent: NativeAccentContext = 'reader'
): NativePalette {
  void _accent;
  const t = nativeTokens[scheme];
  const palette: NativePalette = {
    text: t.textPrimary,
    textSecondary: t.textSecondary,
    textTertiary: t.textTertiary,
    background: t.background,
    card: t.card,
    surfaceElevated: t.surfaceElevated,
    surfaceSelected: t.surfaceSelected,
    backgroundElement: t.surfaceElevated,
    backgroundSelected: t.surfaceSelected,
    creatorSurface: t.creatorSurface,
    creatorBorder: t.creatorBorder,
    sidebar: t.sidebar,
    primary: t.primary,
    primaryPressed: t.primaryPressed,
    primarySoft: t.primarySoft,
    onPrimary: t.primaryForeground,
    link: t.link,
    engagementLike: t.engagementLike,
    engagementRepost: t.engagementRepost,
    engagementBookmark: t.engagementBookmark,
    border: t.border,
    borderStrong: t.borderStrong,
    destructive: t.destructive,
    destructivePressed: t.destructivePressed,
    onDestructive: t.onDestructive,
    success: t.success,
    onSuccess: t.onSuccess,
    warning: t.warning,
    onWarning: t.onWarning,
    info: t.info,
    onInfo: t.onInfo,
    onMedia: t.onMedia,
    onMediaMuted: t.onMediaMuted,
    mediaScrim: t.mediaScrim,
    input: t.input,
    overlay: t.overlay,
    shadow: t.shadow,
    skeleton: t.skeleton,
    scrim: t.scrim,
    glass: t.glass,
    glassBorder: t.glassBorder,
    glassHighlight: t.glassHighlight,
  };

  if (!highContrast) return palette;

  const hc = nativeHighContrastTokens[scheme];
  return {
    ...palette,
    background: hc.background,
    card: hc.card,
    surfaceElevated: hc.surfaceElevated,
    surfaceSelected: hc.surfaceSelected,
    backgroundElement: hc.surfaceElevated,
    backgroundSelected: hc.surfaceSelected,
    creatorSurface: hc.creatorSurface,
    creatorBorder: hc.creatorBorder,
    sidebar: hc.sidebar,
    text: hc.text,
    textSecondary: hc.textSecondary,
    textTertiary: hc.textTertiary,
    border: hc.border,
    borderStrong: hc.borderStrong,
    input: hc.input,
    primary: hc.primary,
    primaryPressed: hc.primaryPressed,
    primarySoft: hc.primarySoft,
    onPrimary: hc.onPrimary,
    link: hc.link,
    engagementLike: hc.engagementLike,
    engagementRepost: hc.engagementRepost,
    engagementBookmark: hc.engagementBookmark,
    destructive: hc.destructive,
    destructivePressed: hc.destructivePressed,
    onDestructive: hc.onDestructive,
    success: hc.success,
    onSuccess: hc.onSuccess,
    warning: hc.warning,
    onWarning: hc.onWarning,
    info: hc.info,
    onInfo: hc.onInfo,
    mediaScrim: hc.mediaScrim,
    glass: hc.glass,
    glassBorder: hc.glassBorder,
    glassHighlight: hc.glassHighlight,
    skeleton: hc.skeleton,
  };
}

export interface ResolveNativeThemeOptions {
  mode?: NativeThemeMode;
  systemScheme?: NativeScheme;
  highContrast?: boolean;
  fontScale?: number;
  reduceMotion?: boolean;
  accent?: NativeAccentContext;
  surfaceContext?: NativeSurfaceContext;
}

export function resolveNativeTheme({
  mode = 'system',
  systemScheme = 'light',
  highContrast = false,
  fontScale = 1,
  reduceMotion = false,
  accent = 'reader',
  surfaceContext,
}: ResolveNativeThemeOptions = {}): NativeThemeValue {
  const scheme: NativeScheme = mode === 'system' ? systemScheme : mode;
  const safeScale = Number.isFinite(fontScale) && fontScale > 0 ? fontScale : 1;
  const resolvedContext = normalizeSurfaceContext(surfaceContext, accent);
  return {
    scheme,
    palette: buildNativePalette(scheme, highContrast),
    accent,
    surfaceContext: resolvedContext,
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
  /** Facteur d'échelle normalisé (ex. 0.9, 1, 1.1, 1.25). */
  fontScale?: number;
  reduceMotion?: boolean;
  accent?: NativeAccentContext;
  surfaceContext?: NativeSurfaceContext;
}

export function NativeUIProvider({
  mode = 'system',
  highContrast = false,
  fontScale = 1,
  reduceMotion = false,
  accent = 'reader',
  surfaceContext,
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
        surfaceContext,
      }),
    [mode, systemScheme, highContrast, fontScale, reduceMotion, accent, surfaceContext]
  );

  return <NativeThemeContext.Provider value={value}>{children}</NativeThemeContext.Provider>;
}

export interface NativeAccentProviderProps {
  /** Prop historique conservée pour rétro-compatibilité ; ne change plus `primary`. */
  accent?: NativeAccentContext;
  /** Contexte de surface (`reader` ou `creator`). */
  surfaceContext?: NativeSurfaceContext;
}

/**
 * Wrapper rétro-compatible : expose uniquement `surfaceContext` (`reader` ou
 * `creator`) sans altérer la couleur primaire vermillon de Qoe.
 */
export function NativeAccentProvider({
  accent,
  surfaceContext,
  children,
}: PropsWithChildren<NativeAccentProviderProps>) {
  const parent = useNativeTheme();
  const resolvedContext = normalizeSurfaceContext(surfaceContext, accent);
  const resolvedAccent: NativeAccentContext =
    accent ?? (resolvedContext === 'creator' ? 'creator' : 'reader');

  const value = useMemo<NativeThemeValue>(
    () => ({
      ...parent,
      accent: resolvedAccent,
      surfaceContext: resolvedContext,
    }),
    [parent, resolvedAccent, resolvedContext]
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

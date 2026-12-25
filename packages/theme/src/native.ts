// ═══════════════════════════════════════════════════════════════════
// 🎨 @qoe/theme — native.ts
// Tokens de thème pour React Native (et toute cible sans DOM/CSS).
//
// Design System Mobile v2 :
// - Contenu : surfaces opaques ultra-nettes (#ffffff clair, #000000 OLED sombre).
// - Facette Créateur : papier chaud (#f7f6f3) / carbone chaud (#0e0e11) +
//   accent vermillon unique (#ee4b2b / #f25a3c OLED), fin du Studio indigo.
// - Chrome flottant : jetons dédiés `glass`, `glassBorder`, `glassHighlight`.
// - Contraste élevé : `nativeHighContrastTokens` (clair / sombre).
//
// Import : import { nativeTokens, nativeHighContrastTokens } from '@qoe/theme/native';
// ═══════════════════════════════════════════════════════════════════

export const nativeTokens = {
  light: {
    // ── Layer 1 — Primitives (zinc / vermillon)
    zinc: {
      '0': '#ffffff',
      '50': '#fafafa',
      '100': '#f4f4f5',
      '200': '#e4e4e7',
      '300': '#d4d4d8',
      '400': '#a1a1aa',
      '500': '#71717a',
      '600': '#52525b',
      '700': '#3f3f46',
      '800': '#27272a',
      '900': '#18181b',
      '950': '#09090b',
    },
    vermillion: {
      '400': '#f25a3c',
      '500': '#ee4b2b',
      '600': '#c7331a',
    },
    // Accents fonctionnels
    highlight: '#fbbf24',
    success: '#16a34a',
    warning: '#d97706',
    info: '#2563eb',
    neural: {
      emerald: '#10b981',
      rose: '#ee4b2b',
      amber: '#d97706',
      blue: '#2563eb',
    },

    // ── Layer 2 — Sémantiques résolues (clair pur)
    background: '#ffffff',
    foreground: '#09090b',
    card: '#ffffff',
    cardForeground: '#09090b',
    popover: '#ffffff',
    popoverForeground: '#09090b',
    primary: '#ee4b2b',
    primaryPressed: '#c7331a',
    primarySoft: 'rgba(238, 75, 43, 0.10)',
    primaryForeground: '#ffffff',
    secondary: '#f4f4f6',
    secondaryForeground: '#09090b',
    muted: '#eaeaef',
    mutedForeground: '#52525b',
    accent: '#f4f4f6',
    accentForeground: '#09090b',
    link: '#d93d1e',
    destructive: '#dc2626',
    destructivePressed: '#b91c1c',
    onDestructive: '#ffffff',
    onSuccess: '#ffffff',
    onWarning: '#ffffff',
    onInfo: '#ffffff',
    border: 'rgba(9, 9, 11, 0.09)',
    input: '#f4f4f6',
    ring: '#09090b',

    // Facette Créateur (papier chaud, zéro indigo)
    creatorSurface: '#f7f6f3',
    creatorBorder: 'rgba(24, 24, 27, 0.09)',

    // Engagements sociaux (alignés web Qoe)
    engagementLike: '#ee4b2b',
    engagementRepost: '#16a34a',
    engagementBookmark: '#d97706',

    // Sidebar / drawer latéral
    sidebar: '#f8f8fa',
    sidebarForeground: '#18181b',
    sidebarPrimary: '#ee4b2b',
    sidebarPrimaryForeground: '#ffffff',
    sidebarAccent: 'rgba(0, 0, 0, 0.05)',
    sidebarAccentForeground: '#09090b',
    sidebarBorder: 'rgba(9, 9, 11, 0.09)',
    sidebarRing: '#ee4b2b',

    // Surfaces superposées (Layered Paper)
    surface0: '#ffffff',
    surface1: '#ffffff',
    surface2: '#f4f4f6',
    surface3: '#eaeaef',
    surfaceElevated: '#f4f4f6',
    surfaceSelected: '#eaeaef',

    // Hiérarchie de texte
    textPrimary: '#09090b',
    textSecondary: '#52525b',
    textTertiary: '#8e8e98',
    textQuaternary: '#d4d4d8',

    // Bordures
    borderSubtle: 'rgba(9, 9, 11, 0.05)',
    borderDefault: 'rgba(9, 9, 11, 0.09)',
    borderStrong: 'rgba(9, 9, 11, 0.18)',

    // Superpositions média (invariantes au thème)
    onMedia: '#ffffff',
    onMediaMuted: 'rgba(255, 255, 255, 0.82)',
    mediaScrim: 'rgba(0, 0, 0, 0.56)',

    // Chrome flottant (Liquid Glass / matériaux)
    glass: 'rgba(255, 255, 255, 0.58)',
    glassBorder: 'rgba(0, 0, 0, 0.08)',
    glassHighlight: 'rgba(255, 255, 255, 0.75)',
    glassStrongHighlight: 'rgba(255, 255, 255, 0.85)',
    glassAndroidHero: 'rgba(255, 255, 255, 0.92)',
    glassAndroidChrome: 'rgba(255, 255, 255, 0.88)',
    glassAndroidLegacy: 'rgba(255, 255, 255, 0.96)',

    // États utilitaires
    skeleton: '#efeff2',
    overlay: 'rgba(0, 0, 0, 0.40)',
    shadow: '#000000',
    scrim: 'rgba(0, 0, 0, 0.06)',
  },
  dark: {
    zinc: {
      '0': '#ffffff',
      '50': '#fafafa',
      '100': '#f4f4f5',
      '200': '#e4e4e7',
      '300': '#d4d4d8',
      '400': '#a1a1aa',
      '500': '#71717a',
      '600': '#52525b',
      '700': '#3f3f46',
      '800': '#27272a',
      '900': '#18181b',
      '950': '#09090b',
    },
    vermillion: {
      '400': '#f25a3c',
      '500': '#ee4b2b',
      '600': '#c7331a',
    },
    highlight: '#fbbf24',
    success: '#34d399',
    warning: '#fbbf24',
    info: '#60a5fa',
    neural: {
      emerald: '#34d399',
      rose: '#f25a3c',
      amber: '#fbbf24',
      blue: '#60a5fa',
    },

    // ── Layer 2 — Sémantiques résolues (OLED pur #000000)
    background: '#000000',
    foreground: '#f7f7f9',
    card: '#111114',
    cardForeground: '#f7f7f9',
    popover: '#111114',
    popoverForeground: '#f7f7f9',
    primary: '#f25a3c',
    primaryPressed: '#d94426',
    primarySoft: 'rgba(242, 90, 60, 0.16)',
    primaryForeground: '#ffffff',
    secondary: '#1b1b1f',
    secondaryForeground: '#f7f7f9',
    muted: '#26262c',
    mutedForeground: '#9a9aa3',
    accent: '#1b1b1f',
    accentForeground: '#f7f7f9',
    link: '#ff7457',
    destructive: '#f87171',
    destructivePressed: '#ef4444',
    onDestructive: '#09090b',
    onSuccess: '#052e16',
    onWarning: '#451a03',
    onInfo: '#09090b',
    border: 'rgba(255, 255, 255, 0.11)',
    input: '#1b1b1f',
    ring: '#f7f7f9',

    // Facette Créateur (carbone chaud, zéro indigo)
    creatorSurface: '#0e0e11',
    creatorBorder: 'rgba(255, 255, 255, 0.10)',

    // Engagements sociaux (contrastés sur OLED)
    engagementLike: '#ff5a45',
    engagementRepost: '#22c55e',
    engagementBookmark: '#fbbf24',

    // Sidebar / drawer latéral
    sidebar: '#09090b',
    sidebarForeground: '#f7f7f9',
    sidebarPrimary: '#f25a3c',
    sidebarPrimaryForeground: '#ffffff',
    sidebarAccent: 'rgba(255, 255, 255, 0.05)',
    sidebarAccentForeground: '#f7f7f9',
    sidebarBorder: 'rgba(255, 255, 255, 0.11)',
    sidebarRing: '#f25a3c',

    // Surfaces superposées OLED
    surface0: '#000000',
    surface1: '#111114',
    surface2: '#1b1b1f',
    surface3: '#26262c',
    surfaceElevated: '#1b1b1f',
    surfaceSelected: '#26262c',

    // Hiérarchie de texte
    textPrimary: '#f7f7f9',
    textSecondary: '#9a9aa3',
    textTertiary: '#63636d',
    textQuaternary: '#52525b',

    // Bordures
    borderSubtle: 'rgba(255, 255, 255, 0.06)',
    borderDefault: 'rgba(255, 255, 255, 0.11)',
    borderStrong: 'rgba(255, 255, 255, 0.20)',

    // Superpositions média (invariantes au thème)
    onMedia: '#ffffff',
    onMediaMuted: 'rgba(255, 255, 255, 0.82)',
    mediaScrim: 'rgba(0, 0, 0, 0.62)',

    // Chrome flottant (Liquid Glass / matériaux)
    glass: 'rgba(22, 22, 26, 0.56)',
    glassBorder: 'rgba(255, 255, 255, 0.13)',
    glassHighlight: 'rgba(255, 255, 255, 0.18)',
    glassStrongHighlight: 'rgba(255, 255, 255, 0.24)',
    glassAndroidHero: 'rgba(22, 22, 26, 0.92)',
    glassAndroidChrome: 'rgba(22, 22, 26, 0.88)',
    glassAndroidLegacy: 'rgba(22, 22, 26, 0.96)',

    // États utilitaires
    skeleton: '#1b1b20',
    overlay: 'rgba(0, 0, 0, 0.66)',
    shadow: '#000000',
    scrim: 'rgba(255, 255, 255, 0.08)',
  },
} as const;

/** Surcharges de contraste renforcé (WCAG AAA / Increase Contrast L & D). */
export const nativeHighContrastTokens = {
  light: {
    background: '#ffffff',
    card: '#ffffff',
    surfaceElevated: '#e4e4e8',
    surfaceSelected: '#cfcfd6',
    creatorSurface: '#f0efea',
    creatorBorder: '#000000',
    sidebar: '#ffffff',
    text: '#000000',
    textSecondary: '#18181b',
    textTertiary: '#3f3f46',
    border: '#000000',
    borderStrong: '#000000',
    input: '#e4e4e8',
    primary: '#c7331a',
    primaryPressed: '#9e2511',
    primarySoft: 'rgba(199, 51, 26, 0.14)',
    onPrimary: '#ffffff',
    link: '#b52b10',
    engagementLike: '#c7331a',
    engagementRepost: '#15803d',
    engagementBookmark: '#b45309',
    destructive: '#b91c1c',
    destructivePressed: '#991b1b',
    onDestructive: '#ffffff',
    success: '#15803d',
    onSuccess: '#ffffff',
    warning: '#b45309',
    onWarning: '#ffffff',
    info: '#1d4ed8',
    onInfo: '#ffffff',
    mediaScrim: 'rgba(0, 0, 0, 0.72)',
    glass: '#ffffff',
    glassBorder: '#000000',
    glassHighlight: 'transparent',
    skeleton: '#dcdce2',
  },
  dark: {
    background: '#000000',
    card: '#0d0d10',
    surfaceElevated: '#242429',
    surfaceSelected: '#34343c',
    creatorSurface: '#141418',
    creatorBorder: '#ffffff',
    sidebar: '#000000',
    text: '#ffffff',
    textSecondary: '#e4e4e8',
    textTertiary: '#b4b4be',
    border: '#ffffff',
    borderStrong: '#ffffff',
    input: '#242429',
    primary: '#ff6e52',
    primaryPressed: '#ee4b2b',
    primarySoft: 'rgba(255, 110, 82, 0.22)',
    onPrimary: '#000000',
    link: '#ff8f78',
    engagementLike: '#ff7457',
    engagementRepost: '#4ade80',
    engagementBookmark: '#fcd34d',
    destructive: '#fca5a5',
    destructivePressed: '#f87171',
    onDestructive: '#000000',
    success: '#4ade80',
    onSuccess: '#000000',
    warning: '#fcd34d',
    onWarning: '#000000',
    info: '#93c5fd',
    onInfo: '#000000',
    mediaScrim: 'rgba(0, 0, 0, 0.72)',
    glass: '#141418',
    glassBorder: '#ffffff',
    glassHighlight: 'transparent',
    skeleton: '#2a2a32',
  },
} as const;

export type NativeThemeMode = keyof typeof nativeTokens;
export type NativeTokens = (typeof nativeTokens)[NativeThemeMode];
export type NativeHighContrastTokens = (typeof nativeHighContrastTokens)[NativeThemeMode];

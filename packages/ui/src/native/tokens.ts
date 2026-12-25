// ═══════════════════════════════════════════════════════════════════
// 🎨 @qoe/ui/native — jetons propres au mobile
// ═══════════════════════════════════════════════════════════════════
// Source unique des espacements, rayons, tailles tactiles, ombres, mouvements
// et de l'échelle typographique des composants natifs. Les couleurs viennent
// de `@qoe/theme/native` via `theme.tsx` : aucun hex n'est écrit dans un écran.
// ═══════════════════════════════════════════════════════════════════

export const NATIVE_SPACING = {
  none: 0,
  half: 2,
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
  huge: 64,
} as const;

export type NativeSpacing = typeof NATIVE_SPACING;

export const NATIVE_RADII = {
  xs: 8,
  sm: 10,
  md: 14,
  lg: 20,
  xl: 26,
  pill: 999,
} as const;

export const NATIVE_TOUCH = {
  sm: 36,
  md: 44,
  lg: 52,
} as const;

export const NATIVE_MAX_CONTENT_WIDTH = 800;

/** Ombres douces (iOS) — `elevation` Android associée dans les composants. */
export const NATIVE_SHADOWS = {
  none: { shadowOpacity: 0, shadowRadius: 0, shadowOffset: { width: 0, height: 0 }, elevation: 0 },
  soft: {
    shadowOpacity: 0.06,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  raised: {
    shadowOpacity: 0.12,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
  floating: {
    shadowOpacity: 0.18,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
    elevation: 10,
  },
} as const;

/** Durées et échelle d'appui : mêmes états pressés partout. */
export const NATIVE_MOTION = {
  fast: 120,
  normal: 180,
  slow: 260,
  pressedScale: 0.98,
  pressedOpacity: 0.82,
} as const;

/**
 * Échelle typographique mobile (valeurs avant application de `fontScale`).
 * Titres serrés et expressifs, corps lisible, méta discrète.
 */
export const NATIVE_TEXT_VARIANTS = {
  hero: { fontSize: 44, lineHeight: 48, fontWeight: '700', letterSpacing: -1.2 },
  display: { fontSize: 32, lineHeight: 36, fontWeight: '800', letterSpacing: -0.8 },
  title: { fontSize: 27, lineHeight: 33, fontWeight: '800', letterSpacing: -0.5 },
  heading: { fontSize: 20, lineHeight: 26, fontWeight: '700', letterSpacing: -0.3 },
  subheading: { fontSize: 17, lineHeight: 22, fontWeight: '600', letterSpacing: -0.1 },
  body: { fontSize: 16, lineHeight: 24, fontWeight: '400', letterSpacing: 0 },
  bodyStrong: { fontSize: 16, lineHeight: 24, fontWeight: '700', letterSpacing: -0.1 },
  callout: { fontSize: 15, lineHeight: 20, fontWeight: '600', letterSpacing: -0.1 },
  footnote: { fontSize: 14, lineHeight: 20, fontWeight: '500', letterSpacing: 0 },
  footnoteStrong: { fontSize: 14, lineHeight: 20, fontWeight: '700', letterSpacing: -0.05 },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: '400', letterSpacing: 0 },
  micro: { fontSize: 11, lineHeight: 14, fontWeight: '600', letterSpacing: 0.3 },
  overline: { fontSize: 11, lineHeight: 14, fontWeight: '700', letterSpacing: 0.9 },
  link: { fontSize: 14, lineHeight: 20, fontWeight: '600', letterSpacing: 0 },
  code: { fontSize: 12, lineHeight: 18, fontWeight: '500', letterSpacing: 0 },
} as const;

export type NativeTextVariant = keyof typeof NATIVE_TEXT_VARIANTS;

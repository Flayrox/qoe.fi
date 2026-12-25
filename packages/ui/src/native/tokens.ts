// ═══════════════════════════════════════════════════════════════════
// 🎨 @qoe/ui/native — jetons propres au mobile
// ═══════════════════════════════════════════════════════════════════
// Source unique des espacements, rayons, tailles tactiles et de l'échelle
// typographique des composants natifs. Les couleurs viennent de
// `@qoe/theme/native` via `theme.tsx` : aucun hex n'est écrit dans un écran.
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
  xs: 6,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  pill: 999,
} as const;

export const NATIVE_TOUCH = {
  sm: 36,
  md: 44,
  lg: 52,
} as const;

export const NATIVE_MAX_CONTENT_WIDTH = 800;

/** Échelle typographique mobile (valeurs avant application de `fontScale`). */
export const NATIVE_TEXT_VARIANTS = {
  hero: { fontSize: 48, lineHeight: 52, fontWeight: '600', letterSpacing: -1 },
  display: { fontSize: 32, lineHeight: 38, fontWeight: '700', letterSpacing: -0.6 },
  title: { fontSize: 26, lineHeight: 32, fontWeight: '700', letterSpacing: -0.4 },
  heading: { fontSize: 20, lineHeight: 26, fontWeight: '700', letterSpacing: -0.2 },
  subheading: { fontSize: 18, lineHeight: 24, fontWeight: '600', letterSpacing: 0 },
  body: { fontSize: 16, lineHeight: 24, fontWeight: '500', letterSpacing: 0 },
  bodyStrong: { fontSize: 16, lineHeight: 24, fontWeight: '700', letterSpacing: 0 },
  callout: { fontSize: 15, lineHeight: 20, fontWeight: '600', letterSpacing: 0 },
  footnote: { fontSize: 14, lineHeight: 20, fontWeight: '500', letterSpacing: 0 },
  footnoteStrong: { fontSize: 14, lineHeight: 20, fontWeight: '700', letterSpacing: 0 },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: '400', letterSpacing: 0 },
  micro: { fontSize: 11, lineHeight: 14, fontWeight: '600', letterSpacing: 0.4 },
  link: { fontSize: 14, lineHeight: 20, fontWeight: '600', letterSpacing: 0 },
  code: { fontSize: 12, lineHeight: 18, fontWeight: '500', letterSpacing: 0 },
} as const;

export type NativeTextVariant = keyof typeof NATIVE_TEXT_VARIANTS;

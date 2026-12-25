// ═══════════════════════════════════════════════════════════════════
// 🎨 @qoe/ui/native — jetons propres au mobile (Design System v2)
// ═══════════════════════════════════════════════════════════════════
// Source unique des espacements, rayons concentriques, tailles d'avatars,
// tailles tactiles, ombres, mouvements et de la double échelle typographique
// (Stream sans-serif + Éditorial Newsreader serif). Les couleurs viennent de
// `@qoe/theme/native` via `theme.tsx` : aucun hex n'est écrit dans un écran.
// ═══════════════════════════════════════════════════════════════════

export const NATIVE_SPACING = {
  none: 0,
  half: 2,
  xs: 4,
  sm: 8,
  gutter: 12,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
  huge: 64,
} as const;

export type NativeSpacing = typeof NATIVE_SPACING;

/** Rayons concentriques (à combiner avec `borderCurve: 'continuous'` sur iOS). */
export const NATIVE_RADII = {
  xs: 6,
  sm: 10,
  md: 14,
  lg: 18,
  xl: 28,
  pill: 999,
} as const;

/** Calcule le rayon interne concentrique d'un enfant dans un parent arrondi. */
export function concentricRadius(outer: number, padding: number): number {
  return Math.max(NATIVE_RADII.xs, outer - padding);
}

/** Échelle unifiée des 9 tailles d'avatars mobiles (px). */
export const NATIVE_AVATAR_SIZES = {
  '2xs': 20,
  tab: 26,
  xs: 28,
  sm: 32,
  feed: 40,
  md: 44,
  lg: 48,
  xl: 56,
  profile: 80,
} as const;

export type NativeAvatarSize = keyof typeof NATIVE_AVATAR_SIZES;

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

export interface NativeTextVariantSpec {
  readonly fontSize: number;
  readonly lineHeight: number;
  readonly fontWeight: '400' | '500' | '600' | '700' | '800';
  readonly letterSpacing: number;
  /** Famille Newsreader pour la lecture éditoriale (repli `ui-serif`/`serif`). */
  readonly fontFamily?: string;
  readonly fontStyle?: 'normal' | 'italic';
  /** Active `fontVariant: ['tabular-nums']` par défaut (compteurs, KPIs). */
  readonly tabularNums?: boolean;
}

/**
 * Double échelle typographique mobile (valeurs avant application de `fontScale`) :
 * - Éditorial (`editorial*`) : Newsreader serif (articles longs & hero).
 * - Stream & UI (`postBody*`, `display`…`overline`, `counter`) : police système native.
 */
export const NATIVE_TEXT_VARIANTS = {
  // ── Échelle Éditoriale (Newsreader serif)
  editorialHero: {
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '700',
    letterSpacing: -0.4,
    fontFamily: 'Newsreader_700Bold',
  },
  editorialTitle: {
    fontSize: 20,
    lineHeight: 26,
    fontWeight: '600',
    letterSpacing: -0.25,
    fontFamily: 'Newsreader_600SemiBold',
  },
  editorialSubtitle: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '500',
    letterSpacing: -0.1,
    fontFamily: 'Newsreader_500Medium',
  },
  editorialBody: {
    fontSize: 17.5,
    lineHeight: 28.5,
    fontWeight: '400',
    letterSpacing: 0,
    fontFamily: 'Newsreader_400Regular',
  },
  editorialQuote: {
    fontSize: 17,
    lineHeight: 26,
    fontWeight: '400',
    letterSpacing: 0,
    fontFamily: 'Newsreader_400Regular_Italic',
    fontStyle: 'italic',
  },

  // ── Échelle Stream & UI (SF Pro / Roboto)
  hero: { fontSize: 44, lineHeight: 48, fontWeight: '700', letterSpacing: -1.2 },
  display: { fontSize: 28, lineHeight: 33, fontWeight: '800', letterSpacing: -0.7 },
  title: { fontSize: 22, lineHeight: 27, fontWeight: '800', letterSpacing: -0.5 },
  heading: { fontSize: 18, lineHeight: 23, fontWeight: '700', letterSpacing: -0.3 },
  subheading: { fontSize: 16, lineHeight: 21, fontWeight: '600', letterSpacing: -0.2 },
  postBodyFocus: { fontSize: 17, lineHeight: 24, fontWeight: '400', letterSpacing: -0.1 },
  postBody: { fontSize: 15.5, lineHeight: 22, fontWeight: '400', letterSpacing: -0.05 },
  body: { fontSize: 15, lineHeight: 21, fontWeight: '400', letterSpacing: -0.1 },
  bodyStrong: { fontSize: 15, lineHeight: 21, fontWeight: '700', letterSpacing: -0.1 },
  callout: { fontSize: 15, lineHeight: 20, fontWeight: '600', letterSpacing: -0.1 },
  footnote: { fontSize: 14, lineHeight: 19, fontWeight: '400', letterSpacing: 0 },
  footnoteStrong: { fontSize: 14, lineHeight: 19, fontWeight: '600', letterSpacing: 0 },
  caption: { fontSize: 13, lineHeight: 17, fontWeight: '400', letterSpacing: 0 },
  counter: {
    fontSize: 13,
    lineHeight: 16,
    fontWeight: '500',
    letterSpacing: -0.1,
    tabularNums: true,
  },
  micro: { fontSize: 11.5, lineHeight: 14, fontWeight: '600', letterSpacing: 0.1 },
  overline: { fontSize: 11, lineHeight: 14, fontWeight: '700', letterSpacing: 0.8 },
  link: { fontSize: 14, lineHeight: 20, fontWeight: '600', letterSpacing: 0 },
  code: { fontSize: 12, lineHeight: 18, fontWeight: '500', letterSpacing: 0 },
} as const satisfies Record<string, NativeTextVariantSpec>;

export type NativeTextVariant = keyof typeof NATIVE_TEXT_VARIANTS;

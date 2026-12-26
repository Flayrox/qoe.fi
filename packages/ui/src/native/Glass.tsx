// ═══════════════════════════════════════════════════════════════════
// 🫧 @qoe/ui/native — verre liquide cross-plateforme (5 paliers, v2)
// ═══════════════════════════════════════════════════════════════════
// Réservé strictement au chrome flottant (tab bar, headers, pills,
// toolbars, toasts, sheets/popovers) — jamais sur du contenu ni en
// verre sur verre.
//
// 5 paliers :
//   1. iOS 26+ natif    : `expo-glass-effect` (`GlassView` + `GlassContainer`),
//                         `colorScheme={scheme}`, zéro double liseré/bordure/ombre.
//   2. iOS < 26         : `expo-blur` (`systemThinMaterialDark/Light`) +
//                         teinte/bordure/liseré discret.
//   3. Android 13+ (33+): Material 3 Expressive tonal (`hero`/`chrome`/`tonal`)
//                         ou `expo-blur` (`dimezisBlurViewSdk31Plus`) si `blurTarget`.
//   4. Android < 13     : API 31–32 `blurTarget` optionnel sinon surface tonale M3.
//   5. Web & Accessib.  : CSS `backdropFilter: blur(20px) saturate(180%)` sur Web ;
//                         surface opaque `surfaceElevated` + `borderStrong` dès
//                         que `reduceTransparency` ou `highContrast` est actif.
// ═══════════════════════════════════════════════════════════════════

import { useEffect, useState, type ComponentRef, type ReactNode, type RefObject } from 'react';
import {
  AccessibilityInfo,
  Platform,
  StyleSheet,
  View,
  type ColorValue,
  type StyleProp,
  type ViewProps,
  type ViewStyle,
} from 'react-native';
import { BlurView } from 'expo-blur';
import {
  GlassContainer,
  GlassView,
  isGlassEffectAPIAvailable,
  isLiquidGlassAvailable,
  type GlassStyle,
} from 'expo-glass-effect';

import { nativeTokens } from '@qoe/theme/native';

import { useNativeTheme, type NativeScheme } from './theme';

export type GlassTier = 'hero' | 'chrome' | 'tonal';
export type GlassRenderMode =
  'opaque' | 'ios-liquid' | 'ios-blur' | 'android-blur' | 'android-tonal' | 'web-backdrop';

/** Paramètres partagés du chrome flottant (barre d'onglets + boutons ronds). */
export const NATIVE_GLASS_RECIPE = {
  bar: {
    intensity: 30,
    borderRadius: 36,
    refraction: true,
    interactive: false,
    thickness: 1.35,
    edgeReflectionStrength: 1.0,
    tilt: false,
  },
  button: {
    intensity: 35,
    borderRadius: 26.5,
    refraction: true,
    interactive: true,
    thickness: 1.4,
    edgeReflectionStrength: 1.0,
    tilt: false,
  },
} as const;

export interface NativeGlassTone {
  /** Teinte translucide posée sur le flou (iOS < 26 / Web). */
  tintColor: string;
  /** Bordure externe discrète. */
  borderColor: string;
  /** Liseré supérieur doux (barres). */
  highlightColor: string;
  /** Liseré supérieur plus marqué (boutons ronds). */
  strongHighlightColor: string;
  /** Fond du repli web / `forceBlurFallback`. */
  fallbackBackgroundColor: string;
}

/** Teintes exactes du verre liquide (clair / sombre) issues de `@qoe/theme/native`. */
export function resolveGlassTone(isDark: boolean): NativeGlassTone {
  const t = isDark ? nativeTokens.dark : nativeTokens.light;
  return {
    tintColor: t.glass,
    borderColor: t.glassBorder,
    highlightColor: t.glassHighlight,
    strongHighlightColor: t.glassStrongHighlight,
    fallbackBackgroundColor: t.glass,
  };
}

function getAndroidApiLevel(version: string | number = Platform.Version): number {
  if (typeof version === 'number') return version;
  const parsed = Number.parseInt(version, 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

function checkIosLiquidGlassRuntime(): boolean {
  try {
    return Boolean(isLiquidGlassAvailable()) && Boolean(isGlassEffectAPIAvailable());
  } catch {
    return false;
  }
}

export interface ResolveGlassModeInput {
  os?: string;
  androidApiLevel?: number;
  liquidGlassAvailable?: boolean;
  glassApiAvailable?: boolean;
  reduceTransparency?: boolean;
  highContrast?: boolean;
  forceBlurFallback?: boolean;
  tier?: GlassTier;
  hasBlurTarget?: boolean;
}

/**
 * Résout le palier de rendu effectif selon l'OS, l'API iOS 26, le niveau
 * Android, `tier`, `blurTarget` et les réglages d'accessibilité.
 */
export function resolveGlassRenderMode({
  os = Platform.OS,
  androidApiLevel = getAndroidApiLevel(),
  liquidGlassAvailable,
  glassApiAvailable,
  reduceTransparency = false,
  highContrast = false,
  forceBlurFallback = false,
  tier = 'chrome',
  hasBlurTarget = false,
}: ResolveGlassModeInput = {}): GlassRenderMode {
  if (reduceTransparency || highContrast) {
    return 'opaque';
  }

  if (os === 'ios') {
    const canUseLiquid =
      liquidGlassAvailable !== undefined && glassApiAvailable !== undefined
        ? liquidGlassAvailable && glassApiAvailable
        : checkIosLiquidGlassRuntime();
    if (!forceBlurFallback && canUseLiquid) {
      return 'ios-liquid';
    }
    return 'ios-blur';
  }

  if (os === 'android') {
    if (hasBlurTarget && androidApiLevel >= 31 && tier !== 'tonal') {
      return 'android-blur';
    }
    return 'android-tonal';
  }

  return 'web-backdrop';
}

/**
 * Écoute le réglage système « Réduire la transparence » (`AccessibilityInfo`)
 * pour basculer automatiquement le chrome verre en surface opaque lisible.
 */
export function useReduceTransparency(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    let active = true;

    const query = AccessibilityInfo?.isReduceTransparencyEnabled;
    if (typeof query === 'function') {
      Promise.resolve(query.call(AccessibilityInfo))
        .then((enabled) => {
          if (active) setReduced(Boolean(enabled));
        })
        .catch(() => {
          // Plateformes sans API ReduceTransparency (ex. web/tests).
        });
    }

    if (typeof AccessibilityInfo?.addEventListener !== 'function') {
      return () => {
        active = false;
      };
    }

    const subscription = AccessibilityInfo.addEventListener(
      'reduceTransparencyChanged',
      (enabled: boolean) => {
        if (active) setReduced(Boolean(enabled));
      }
    );

    return () => {
      active = false;
      subscription?.remove?.();
    };
  }, []);

  return reduced;
}

function resolveAndroidTonalBackground(
  scheme: NativeScheme,
  tier: GlassTier,
  apiLevel: number
): string {
  const t = nativeTokens[scheme];
  if (tier === 'tonal') return t.surfaceElevated;
  if (apiLevel < 31) return t.glassAndroidLegacy;
  return tier === 'hero' ? t.glassAndroidHero : t.glassAndroidChrome;
}

function resolveAndroidElevation(tier: GlassTier, apiLevel: number): number {
  if (tier === 'tonal') return 1;
  if (apiLevel < 31) return tier === 'hero' ? 4 : 2;
  return tier === 'hero' ? 6 : 3;
}

export interface NativeGlassGroupProps extends ViewProps {
  /** Distance (pt) de fusion optique Liquid Glass entre enfants (iOS 26+). */
  spacing?: number;
  children?: ReactNode;
}

/**
 * Groupe de fusion optique : `GlassContainer` (`UIGlassContainerEffect`) sur
 * iOS 26+ quand le verre liquide est actif et autorisé ; simple `View` sinon.
 */
export function NativeGlassGroup({
  spacing = 12,
  style,
  children,
  ...rest
}: NativeGlassGroupProps) {
  const { highContrast } = useNativeTheme();
  const reduceTransparency = useReduceTransparency();
  const mode = resolveGlassRenderMode({ reduceTransparency, highContrast });

  if (mode === 'ios-liquid') {
    return (
      <GlassContainer spacing={spacing} style={style} {...rest}>
        {children}
      </GlassContainer>
    );
  }

  return (
    <View style={style} {...rest}>
      {children}
    </View>
  );
}

export interface NativeGlassViewProps extends ViewProps {
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Style d'effet verre (`regular` | `clear` | `none`). */
  variant?: GlassStyle;
  /** Palier visuel Android Material 3 Expressive (`hero` | `chrome` | `tonal`). */
  tier?: GlassTier;
  /** Cible Android `BlurTargetView` pour `expo-blur` (`dimezisBlurViewSdk31Plus`). */
  blurTarget?: RefObject<ComponentRef<typeof View> | null>;
  colorScheme?: 'auto' | 'light' | 'dark';
  interactive?: boolean;
  intensity?: number;
  borderRadius?: number;
  tintColor?: ColorValue;
  forceBlurFallback?: boolean;
  /** @deprecated Conservés pour compatibilité avant migration Vague 1 (ignorés par expo-glass-effect). */
  refraction?: boolean;
  /** @deprecated Conservés pour compatibilité avant migration Vague 1. */
  thickness?: number;
  /** @deprecated Conservés pour compatibilité avant migration Vague 1. */
  edgeReflectionStrength?: number;
  /** @deprecated Conservés pour compatibilité avant migration Vague 1. */
  tilt?: boolean;
}

/**
 * Primitif verre adaptatif 5 paliers :
 * `expo-glass-effect` (iOS 26+), `expo-blur` (iOS < 26 / Android `blurTarget`),
 * Material 3 Expressive tonal (Android), CSS `backdropFilter` (Web), et
 * surface opaque sous `reduceTransparency` / `highContrast`.
 */
export function NativeGlassView({
  children,
  style,
  variant = 'regular',
  tier = 'chrome',
  blurTarget,
  colorScheme = 'auto',
  interactive = false,
  intensity = 45,
  borderRadius = 999,
  tintColor,
  forceBlurFallback = false,
  refraction: _refraction,
  thickness: _thickness,
  edgeReflectionStrength: _edgeReflectionStrength,
  tilt: _tilt,
  ...restProps
}: NativeGlassViewProps) {
  void _refraction;
  void _thickness;
  void _edgeReflectionStrength;
  void _tilt;

  const { scheme, palette, highContrast } = useNativeTheme();
  const reduceTransparency = useReduceTransparency();
  const effectiveScheme: NativeScheme = colorScheme === 'auto' ? scheme : colorScheme;
  const isDark = effectiveScheme === 'dark';
  const apiLevel = getAndroidApiLevel();
  const mode = resolveGlassRenderMode({
    reduceTransparency,
    highContrast,
    forceBlurFallback,
    tier,
    hasBlurTarget: Boolean(blurTarget),
  });

  if (mode === 'opaque') {
    return (
      <View
        style={[
          styles.clipBase,
          {
            borderRadius,
            backgroundColor: palette.surfaceElevated,
            borderWidth: 1,
            borderColor: palette.borderStrong,
          },
          style,
        ]}
        {...restProps}
      >
        {children}
      </View>
    );
  }

  if (mode === 'ios-liquid') {
    return (
      <GlassView
        glassEffectStyle={variant}
        isInteractive={interactive}
        colorScheme={effectiveScheme}
        tintColor={tintColor}
        style={[styles.iosLiquidBase, { borderRadius }, style]}
        {...restProps}
      >
        {children}
      </GlassView>
    );
  }

  if (mode === 'ios-blur') {
    return (
      <BlurView
        intensity={intensity}
        tint={isDark ? 'systemThinMaterialDark' : 'systemThinMaterialLight'}
        style={[
          styles.clipBase,
          {
            borderRadius,
            backgroundColor: tintColor ?? palette.glass,
          },
          style,
        ]}
        {...restProps}
      >
        {children}
      </BlurView>
    );
  }

  if (mode === 'android-blur' && blurTarget) {
    return (
      <BlurView
        blurTarget={blurTarget}
        blurMethod="dimezisBlurViewSdk31Plus"
        intensity={Math.min(intensity, 40)}
        tint={isDark ? 'dark' : 'light'}
        style={[
          styles.clipBase,
          {
            borderRadius,
            backgroundColor:
              tintColor ?? resolveAndroidTonalBackground(effectiveScheme, tier, apiLevel),
            borderWidth: 1,
            borderColor: palette.glassBorder,
            elevation: resolveAndroidElevation(tier, apiLevel),
          },
          style,
        ]}
        {...restProps}
      >
        {children}
      </BlurView>
    );
  }

  if (mode === 'android-tonal') {
    return (
      <View
        style={[
          styles.clipBase,
          {
            borderRadius,
            backgroundColor:
              tintColor ?? resolveAndroidTonalBackground(effectiveScheme, tier, apiLevel),
            borderWidth: 1,
            borderColor: tier === 'tonal' ? palette.border : palette.glassBorder,
            elevation: resolveAndroidElevation(tier, apiLevel),
          },
          style,
        ]}
        {...restProps}
      >
        {children}
      </View>
    );
  }

  // Palier 5 — Web : CSS backdrop-filter + bordure 1px
  const webBackdropStyle = {
    backdropFilter: 'blur(20px) saturate(180%)',
    WebkitBackdropFilter: 'blur(20px) saturate(180%)',
  } as unknown as ViewStyle;

  return (
    <View
      style={[
        styles.clipBase,
        webBackdropStyle,
        {
          borderRadius,
          backgroundColor: tintColor ?? palette.glass,
          borderWidth: 1,
          borderColor: palette.glassBorder,
        },
        style,
      ]}
      {...restProps}
    >
      {children}
    </View>
  );
}

export interface NativeGlassSurfaceProps {
  children?: ReactNode;
  /** Style du contenu interne en verre (padding, disposition, largeur). */
  style?: StyleProp<ViewStyle>;
  /** Style du conteneur externe (position, marge, taille). */
  containerStyle?: StyleProp<ViewStyle>;
  borderRadius?: number;
  intensity?: number;
  interactive?: boolean;
  variant?: GlassStyle;
  tier?: GlassTier;
  blurTarget?: RefObject<ComponentRef<typeof View> | null>;
  tintColor?: ColorValue;
  colorScheme?: 'auto' | 'light' | 'dark';
  forceBlurFallback?: boolean;
  glassProps?: Partial<NativeGlassViewProps>;
  /** Affiche la bordure externe sur iOS < 26 (ignorée sur iOS 26+ natif). */
  border?: boolean;
  /** Affiche le liseré supérieur sur iOS < 26 (ignoré sur iOS 26+ natif). */
  highlight?: boolean;
  /** Ombre douce sous la surface (ignorée sur iOS 26+ natif qui gère la sienne). */
  shadow?: boolean;
  testID?: string;
}

/**
 * Surface chrome flottante complète (tab bar, headers flottants, pills temps
 * réel, toolbar lecture, toasts, sheets/popovers).
 *
 * Sur iOS 26+, délègue intégralement à `GlassView` (`UIGlassEffect`) sans
 * ajouter de double liseré, bordure ni ombre par-dessus le verre Apple.
 */
export function NativeGlassSurface({
  children,
  style,
  containerStyle,
  borderRadius = NATIVE_GLASS_RECIPE.bar.borderRadius,
  intensity = NATIVE_GLASS_RECIPE.bar.intensity,
  interactive = NATIVE_GLASS_RECIPE.bar.interactive,
  variant = 'regular',
  tier = 'chrome',
  blurTarget,
  tintColor,
  colorScheme = 'auto',
  forceBlurFallback = false,
  glassProps,
  border = true,
  highlight = true,
  shadow = true,
  testID,
}: NativeGlassSurfaceProps) {
  const { scheme, palette, highContrast } = useNativeTheme();
  const reduceTransparency = useReduceTransparency();
  const effectiveScheme: NativeScheme = colorScheme === 'auto' ? scheme : colorScheme;
  const isDark = effectiveScheme === 'dark';
  const tone = resolveGlassTone(isDark);
  const mode = resolveGlassRenderMode({
    reduceTransparency,
    highContrast,
    forceBlurFallback,
    tier,
    hasBlurTarget: Boolean(blurTarget),
  });

  // iOS 26+ : zéro double liseré, zéro bordure ajoutée, zéro ombre lourde.
  if (mode === 'ios-liquid') {
    return (
      <View style={[styles.surfaceContainer, { borderRadius }, containerStyle]} testID={testID}>
        <NativeGlassView
          variant={variant}
          tier={tier}
          interactive={interactive}
          borderRadius={borderRadius}
          tintColor={tintColor}
          colorScheme={effectiveScheme}
          style={[styles.glassInner, { borderRadius }, style]}
          {...glassProps}
        >
          {children}
        </NativeGlassView>
      </View>
    );
  }

  // Mode accessibilité (Reduce Transparency / High Contrast) : opaque net.
  if (mode === 'opaque') {
    return (
      <View style={[styles.surfaceContainer, { borderRadius }, containerStyle]} testID={testID}>
        <NativeGlassView
          variant={variant}
          tier={tier}
          borderRadius={borderRadius}
          colorScheme={effectiveScheme}
          style={[styles.glassInner, { borderRadius }, style]}
          {...glassProps}
        >
          {children}
        </NativeGlassView>
      </View>
    );
  }

  const showLegacyIosDecor = mode === 'ios-blur';
  const highlightInset = Math.min(Math.max(10, borderRadius), 36);

  return (
    <View
      style={[
        styles.surfaceContainer,
        { borderRadius },
        shadow && (showLegacyIosDecor || mode === 'web-backdrop')
          ? [
              styles.surfaceShadow,
              {
                shadowColor: palette.shadow,
                shadowOpacity: isDark ? 0.32 : 0.1,
              },
            ]
          : null,
        containerStyle,
      ]}
      testID={testID}
    >
      <NativeGlassView
        variant={variant}
        tier={tier}
        blurTarget={blurTarget}
        interactive={interactive}
        intensity={intensity}
        borderRadius={borderRadius}
        tintColor={tintColor}
        colorScheme={effectiveScheme}
        forceBlurFallback={forceBlurFallback}
        style={[styles.glassInner, { borderRadius }, style]}
        {...glassProps}
      >
        {showLegacyIosDecor && highlight ? (
          <View
            pointerEvents="none"
            style={[
              styles.topHighlight,
              {
                left: highlightInset,
                right: highlightInset,
                backgroundColor: tone.highlightColor,
              },
            ]}
          />
        ) : null}
        {children}
      </NativeGlassView>

      {showLegacyIosDecor && border ? (
        <View
          pointerEvents="none"
          style={[styles.outerBorder, { borderRadius, borderColor: tone.borderColor }]}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  clipBase: {
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  iosLiquidBase: {
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  surfaceContainer: {
    position: 'relative',
    borderCurve: 'continuous',
  },
  surfaceShadow: {
    shadowOffset: { width: 0, height: 10 },
    shadowRadius: 18,
  },
  glassInner: {
    position: 'relative',
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  topHighlight: {
    position: 'absolute',
    top: 0,
    height: 0.75,
    borderRadius: 999,
    zIndex: 2,
  },
  outerBorder: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderCurve: 'continuous',
    borderWidth: 0.5,
    zIndex: 10,
  },
});

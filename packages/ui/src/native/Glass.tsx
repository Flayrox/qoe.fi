// ═══════════════════════════════════════════════════════════════════
// 🫧 @qoe/ui/native — verre liquide partagé (source unique)
// ═══════════════════════════════════════════════════════════════════
// Reprend exactement le rendu du `LiquidTabBar` maison : UIGlassEffect /
// AGSL via `react-native-liquid-glassmorphism`, repli `expo-blur` sur le
// web, teinte 40 %, liseré supérieur, bordure externe 360° et ombre douce.
// `NativeGlassView` est le primitif bas niveau (ancien AdaptiveGlassView) ;
// `NativeGlassSurface` applique la recette complète du tab bar aux barres,
// en-têtes, popovers et tiroirs.
// ═══════════════════════════════════════════════════════════════════

import type { ReactNode } from 'react';
import {
  Platform,
  StyleSheet,
  View,
  useColorScheme as useRNColorScheme,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { BlurView } from 'expo-blur';
import {
  LiquidGlassView as NativeLiquidGlassView,
  type LiquidGlassViewProps,
} from 'react-native-liquid-glassmorphism';

/** Paramètres réels du `LiquidTabBar` (barre 4 onglets + bouton rond). */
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
  /** Teinte translucide posée sur le flou (40 %). */
  tintColor: string;
  /** Bordure externe 360° discrète. */
  borderColor: string;
  /** Liseré supérieur doux (barres). */
  highlightColor: string;
  /** Liseré supérieur plus marqué (boutons ronds). */
  strongHighlightColor: string;
  /** Fond du repli web / `forceBlurFallback`. */
  fallbackBackgroundColor: string;
}

/** Teintes exactes du verre liquide (clair / sombre). */
export function resolveGlassTone(isDark: boolean): NativeGlassTone {
  return {
    tintColor: isDark ? 'rgba(20, 20, 26, 0.40)' : 'rgba(255, 255, 255, 0.40)',
    borderColor: isDark ? 'rgba(255, 255, 255, 0.11)' : 'rgba(0, 0, 0, 0.08)',
    highlightColor: isDark ? 'rgba(255, 255, 255, 0.15)' : 'rgba(255, 255, 255, 0.65)',
    strongHighlightColor: isDark ? 'rgba(255, 255, 255, 0.20)' : 'rgba(255, 255, 255, 0.75)',
    fallbackBackgroundColor: isDark ? 'rgba(20, 20, 26, 0.40)' : 'rgba(255, 255, 255, 0.25)',
  };
}

export interface NativeGlassViewProps extends LiquidGlassViewProps {
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  colorScheme?: 'auto' | 'light' | 'dark';
  forceBlurFallback?: boolean;
}

/**
 * Primitif verre adaptatif : Liquid Glass natif sur iOS/Android, BlurView
 * sur le web (ou si `forceBlurFallback`). Mêmes défauts que l'ancien
 * `AdaptiveGlassView` mobile, désormais partagé par toute l'app.
 */
export function NativeGlassView({
  children,
  style,
  variant = 'regular',
  colorScheme = 'auto',
  interactive = false,
  intensity = 45,
  borderRadius = 999,
  refraction = true,
  thickness = 1.2,
  edgeReflectionStrength = 0.85,
  tilt = true,
  tintColor,
  forceBlurFallback = false,
  ...restProps
}: NativeGlassViewProps) {
  const systemColorScheme = useRNColorScheme();
  const isDark = colorScheme === 'auto' ? systemColorScheme === 'dark' : colorScheme === 'dark';
  const tone = resolveGlassTone(isDark);
  const activeTintColor =
    tintColor ?? (isDark ? 'rgba(20, 20, 26, 0.40)' : 'rgba(255, 255, 255, 0.30)');

  // Repli web ou forcé : BlurView + teinte translucide (pas de shader natif).
  if (Platform.OS === 'web' || forceBlurFallback) {
    return (
      <BlurView
        intensity={intensity}
        tint={isDark ? 'systemUltraThinMaterialDark' : 'systemUltraThinMaterialLight'}
        style={[
          styles.baseFallback,
          { backgroundColor: tone.fallbackBackgroundColor, borderRadius },
          style,
        ]}
      >
        {children}
      </BlurView>
    );
  }

  return (
    <NativeLiquidGlassView
      variant={variant}
      interactive={interactive}
      intensity={intensity}
      borderRadius={borderRadius}
      refraction={refraction}
      thickness={thickness}
      edgeReflectionStrength={edgeReflectionStrength}
      tilt={tilt}
      tintColor={activeTintColor}
      style={style}
      {...restProps}
    >
      {children}
    </NativeLiquidGlassView>
  );
}

export interface NativeGlassSurfaceProps {
  children?: ReactNode;
  /** Style du contenu en verre (padding, disposition, largeur). */
  style?: StyleProp<ViewStyle>;
  /** Style du conteneur externe (position, marge, taille). */
  containerStyle?: StyleProp<ViewStyle>;
  borderRadius?: number;
  intensity?: number;
  interactive?: boolean;
  variant?: LiquidGlassViewProps['variant'];
  tintColor?: string;
  colorScheme?: 'auto' | 'light' | 'dark';
  forceBlurFallback?: boolean;
  glassProps?: Partial<NativeGlassViewProps>;
  /** Affiche la bordure externe 360° (défaut : true). */
  border?: boolean;
  /** Affiche le liseré supérieur (défaut : true). */
  highlight?: boolean;
  /** Ombre douce sous la surface (défaut : true). */
  shadow?: boolean;
  testID?: string;
}

/**
 * Surface en verre liquide complète : mêmes paramètres que le `LiquidTabBar`
 * (intensité 30, réfraction, épaisseur 1,35, reflet 1,0, teinte 40 %, liseré
 * supérieur, bordure 360° et ombre). Utilisée par les barres flottantes,
 * en-têtes, boutons icône et popovers.
 */
export function NativeGlassSurface({
  children,
  style,
  containerStyle,
  borderRadius = NATIVE_GLASS_RECIPE.bar.borderRadius,
  intensity = NATIVE_GLASS_RECIPE.bar.intensity,
  interactive = NATIVE_GLASS_RECIPE.bar.interactive,
  variant = 'regular',
  tintColor,
  colorScheme = 'auto',
  forceBlurFallback = false,
  glassProps,
  border = true,
  highlight = true,
  shadow = true,
  testID,
}: NativeGlassSurfaceProps) {
  const systemColorScheme = useRNColorScheme();
  const isDark = colorScheme === 'auto' ? systemColorScheme === 'dark' : colorScheme === 'dark';
  const tone = resolveGlassTone(isDark);
  const highlightInset = Math.min(Math.max(10, borderRadius), 36);

  return (
    <View
      style={[
        styles.surfaceContainer,
        { borderRadius },
        shadow
          ? [styles.surfaceShadow, isDark ? styles.surfaceShadowDark : styles.surfaceShadowLight]
          : null,
        containerStyle,
      ]}
      testID={testID}
    >
      <NativeGlassView
        variant={variant}
        interactive={interactive}
        intensity={intensity}
        borderRadius={borderRadius}
        refraction={NATIVE_GLASS_RECIPE.bar.refraction}
        thickness={NATIVE_GLASS_RECIPE.bar.thickness}
        edgeReflectionStrength={NATIVE_GLASS_RECIPE.bar.edgeReflectionStrength}
        tilt={NATIVE_GLASS_RECIPE.bar.tilt}
        tintColor={tintColor ?? tone.tintColor}
        colorScheme={colorScheme}
        forceBlurFallback={forceBlurFallback}
        style={[styles.glass, { borderRadius }, style]}
        {...glassProps}
      >
        {highlight ? (
          <View
            pointerEvents="none"
            style={[
              styles.topHighlight,
              { left: highlightInset, right: highlightInset, backgroundColor: tone.highlightColor },
            ]}
          />
        ) : null}
        {children}
      </NativeGlassView>

      {border ? (
        <View
          pointerEvents="none"
          style={[styles.outerBorder, { borderRadius, borderColor: tone.borderColor }]}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  baseFallback: {
    overflow: 'hidden',
  },
  surfaceContainer: {
    position: 'relative',
  },
  surfaceShadow: {
    shadowOffset: { width: 0, height: 12 },
    shadowRadius: 20,
  },
  surfaceShadowDark: {
    shadowColor: '#000000',
    shadowOpacity: 0.35,
  },
  surfaceShadowLight: {
    shadowColor: '#000000',
    shadowOpacity: 0.12,
  },
  glass: {
    position: 'relative',
    borderCurve: 'continuous',
    overflow: 'hidden',
    backgroundColor: 'transparent',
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

import React from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronLeft } from 'lucide-react-native';
import { router } from 'expo-router';

import { LiquidElasticButton } from '@/components/liquid-tab-bar/LiquidElasticButton';
import {
  CHROME_METRICS,
  SCROLL_CHROME_THRESHOLDS,
} from '@/components/navigation/bottom-chrome-policy';
import { NativeText, useNativeTheme } from '@/components/ui';
import { useReduceMotion } from '@/hooks/use-user-settings';
import { t } from '@/lib/i18n';

export interface CustomSubHeaderProps {
  /** Titre central fixe (ex: "Profil", "Bibliothèque", "Activité") */
  title?: string;
  /** Sous-titre ou handle optionnel affiché sous le titre */
  subtitle?: string;
  /** Rendu personnalisé de la section centrale (onglets, dropdown, etc.) */
  centerComponent?: React.ReactNode;
  /** Bouton ou élément d'action à gauche (remplace le bouton retour si fourni) */
  leftComponent?: React.ReactNode;
  /** Bouton ou élément d'action à droite (ex: menu ⋯, partage, tout marquer lu) */
  rightComponent?: React.ReactNode;
  /** Callback optionnel pour le bouton retour (défaut: router.back()) */
  onBackPress?: () => void;
  /** Masquer le bouton retour à gauche */
  hideBackButton?: boolean;
  /** SharedValue du scrollY si l'écran souhaite synchroniser l'opacité ou la translation */
  scrollY?: SharedValue<number>;
  /** SharedValue de direction de scroll si on souhaite cacher le header au scroll vers le bas */
  isScrollingDown?: SharedValue<boolean>;
  /** Seuil de scroll à partir duquel le header s'anime (défaut: 35) */
  scrollThreshold?: number;
  /** Si true, le titre apparaît au scroll (ex: profil quand l'avatar quitte l'écran) */
  showTitleOnScrollOnly?: boolean;
  /** Style additionnel pour le conteneur */
  style?: StyleProp<ViewStyle>;
}

/**
 * En-tête flottant des écrans secondaires : bouton retour Liquid Glass
 * (`NativeGlassSurface tier="chrome"` via `LiquidElasticButton`), titre centré
 * + sous-titre, action à droite, ancré dynamiquement sur `useSafeAreaInsets().top`.
 */
export function CustomSubHeader({
  title,
  subtitle,
  centerComponent,
  leftComponent,
  rightComponent,
  onBackPress,
  hideBackButton = false,
  scrollY,
  isScrollingDown,
  scrollThreshold = 35,
  showTitleOnScrollOnly = false,
  style,
}: CustomSubHeaderProps) {
  const { palette } = useNativeTheme();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();

  const headerTop = insets.top + 6;

  const containerAnimatedStyle = useAnimatedStyle(() => {
    if (!scrollY && !isScrollingDown) {
      return {};
    }

    if (isScrollingDown) {
      const isAtTop = scrollY ? scrollY.value <= SCROLL_CHROME_THRESHOLDS.topRestoreY : true;
      const isVisible = isAtTop || !isScrollingDown.value;
      const moveDuration = reduceMotion
        ? 0
        : isVisible
          ? CHROME_METRICS.headerShowMs
          : CHROME_METRICS.headerHideMs;
      const fadeDuration = reduceMotion ? 0 : isVisible ? 240 : 260;

      return {
        transform: [
          {
            translateY: withTiming(isVisible ? 0 : -68, {
              duration: moveDuration,
              easing: Easing.bezier(0.22, 1, 0.36, 1),
            }),
          },
        ],
        opacity: withTiming(isVisible ? 1 : 0, {
          duration: fadeDuration,
          easing: Easing.bezier(0.22, 1, 0.36, 1),
        }),
      };
    }

    return {};
  });

  const centerAnimatedStyle = useAnimatedStyle(() => {
    if (!showTitleOnScrollOnly || !scrollY) {
      return { opacity: 1 };
    }

    const progress = interpolate(
      scrollY.value,
      [scrollThreshold, scrollThreshold + 40],
      [0, 1],
      Extrapolation.CLAMP
    );

    return {
      opacity: progress,
      transform: reduceMotion
        ? []
        : [
            {
              translateY: interpolate(progress, [0, 1], [6, 0], Extrapolation.CLAMP),
            },
          ],
    };
  });

  const handleBack = () => {
    if (onBackPress) {
      onBackPress();
    } else {
      router.back();
    }
  };

  return (
    <Animated.View
      style={[styles.headerContainer, { top: headerTop }, containerAnimatedStyle, style]}
      pointerEvents="box-none"
    >
      {/* ─── Côté Gauche : Composant personnalisé ou Bouton Retour Liquid Glass ─── */}
      <View style={[styles.sideSection, styles.sideSectionLeft]} pointerEvents="box-none">
        {leftComponent ? (
          leftComponent
        ) : !hideBackButton ? (
          <LiquidElasticButton
            size={CHROME_METRICS.buttonSize}
            borderRadius={CHROME_METRICS.buttonRadius}
            onPress={handleBack}
            accessibilityLabel={t('common.back', 'Retour')}
            icon={
              <ChevronLeft size={CHROME_METRICS.iconSize} color={palette.text} strokeWidth={2.2} />
            }
          />
        ) : (
          <View style={styles.sidePlaceholder} />
        )}
      </View>

      {/* ─── Section Centrale : Titre / Composant personnalisé ─── */}
      <View style={styles.centerSection} pointerEvents="box-none">
        {centerComponent ? (
          centerComponent
        ) : title ? (
          <Animated.View
            style={[styles.titleWrapper, centerAnimatedStyle]}
            pointerEvents="box-none"
          >
            <NativeText variant="subheading" numberOfLines={1} align="center">
              {title}
            </NativeText>
            {subtitle ? (
              <NativeText variant="micro" tone="secondary" numberOfLines={1} align="center">
                {subtitle}
              </NativeText>
            ) : null}
          </Animated.View>
        ) : null}
      </View>

      {/* ─── Côté Droit : Action personnalisée ─── */}
      <View style={[styles.sideSection, styles.sideSectionRight]} pointerEvents="box-none">
        {rightComponent ? rightComponent : <View style={styles.sidePlaceholder} />}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  headerContainer: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 48,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 100,
  },
  sideSection: {
    minWidth: 48,
    height: 48,
    flexShrink: 0,
    justifyContent: 'center',
  },
  sideSectionLeft: {
    alignItems: 'flex-start',
  },
  sideSectionRight: {
    alignItems: 'flex-end',
  },
  sidePlaceholder: {
    width: CHROME_METRICS.buttonSize,
    height: CHROME_METRICS.buttonSize,
  },
  centerSection: {
    flex: 1,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  titleWrapper: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1,
  },
});

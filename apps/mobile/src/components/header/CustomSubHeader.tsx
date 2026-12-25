import React from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { ChevronLeft } from 'lucide-react-native';
import { router } from 'expo-router';
import { EdgeFadeView } from 'react-native-edge-fade';

import { LiquidElasticButton } from '@/components/liquid-tab-bar/LiquidElasticButton';
import { NativeText, useNativeTheme } from '@/components/ui';
import { t } from '@/lib/i18n';

export interface CustomSubHeaderProps {
  /** Titre central fixe (ex: "Profil", "Bibliothèque", "Notifications") */
  title?: string;
  /** Sous-titre ou handle optionnel affiché sous le titre */
  subtitle?: string;
  /** Rendu personnalisé de la section centrale (pour morphing, dropdown, onglets, logos, etc.) */
  centerComponent?: React.ReactNode;
  /** Bouton ou élément d'action à droite (ex: menu ⋯, bouton partage, bouton marquer comme lu) */
  rightComponent?: React.ReactNode;
  /** Callback optionnel pour le bouton retour (défaut: router.back()) */
  onBackPress?: () => void;
  /** Masquer le bouton retour à gauche */
  hideBackButton?: boolean;
  /** SharedValue du scrollY si l'écran souhaite synchroniser l'opacité ou la translation */
  scrollY?: SharedValue<number>;
  /** SharedValue de direction de scroll si on souhaite cacher le header au scroll vers le bas */
  isScrollingDown?: SharedValue<boolean>;
  /** Seuil de scroll à partir duquel le header s'anime (défaut: 30) */
  scrollThreshold?: number;
  /** Si true, le titre apparaît au scroll (ex: profil quand l'avatar quitte l'écran) */
  showTitleOnScrollOnly?: boolean;
  /** Style additionnel pour le conteneur */
  style?: StyleProp<ViewStyle>;
}

/**
 * En-tête signature des écrans secondaires : retour verre à gauche, titre
 * centré (17/700) + sous-titre gris, action à droite, flou zénithal.
 */
export function CustomSubHeader({
  title,
  subtitle,
  centerComponent,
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

  const containerAnimatedStyle = useAnimatedStyle(() => {
    if (!scrollY && !isScrollingDown) {
      return {};
    }

    if (isScrollingDown) {
      const isAtTop = scrollY ? scrollY.value <= 10 : true;
      const isVisible = isAtTop || !isScrollingDown.value;

      return {
        transform: [
          {
            translateY: withTiming(isVisible ? 0 : -65, {
              duration: 250,
              easing: Easing.bezier(0.25, 0.1, 0.25, 1),
            }),
          },
        ],
        opacity: withTiming(isVisible ? 1 : 0, {
          duration: 200,
          easing: Easing.bezier(0.25, 0.1, 0.25, 1),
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
      'clamp'
    );

    return {
      opacity: progress,
      transform: [
        {
          translateY: interpolate(progress, [0, 1], [6, 0], 'clamp'),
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
    <>
      {/* ─── Flou progressif zénithal (EdgeFadeView - Metal / AGSL) ─── */}
      <EdgeFadeView
        mode="blur"
        top={108}
        blurRadius={18}
        curve={{ type: 'stops', values: [1, 0.7, 0.38, 0.14, 0.04, 0] }}
        style={styles.blurBackground}
        pointerEvents="none"
      />

      <Animated.View
        style={[styles.headerContainer, containerAnimatedStyle, style]}
        pointerEvents="box-none"
      >
        {/* ─── Côté Gauche : Bouton Retour Liquid Glass ─── */}
        <View style={styles.sideSection} pointerEvents="box-none">
          {!hideBackButton ? (
            <LiquidElasticButton
              size={42}
              borderRadius={21}
              onPress={handleBack}
              accessibilityLabel={t('common.back', 'Retour')}
              icon={<ChevronLeft size={23} color={palette.text} strokeWidth={2.2} />}
            />
          ) : (
            <View style={styles.sidePlaceholder} />
          )}
        </View>

        {/* ─── Section Centrale : Titre / Morphing Component ─── */}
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
        <View style={styles.sideSection} pointerEvents="box-none">
          {rightComponent ? rightComponent : <View style={styles.sidePlaceholder} />}
        </View>
      </Animated.View>
    </>
  );
}

const styles = StyleSheet.create({
  blurBackground: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 115,
    zIndex: 90,
  },
  headerContainer: {
    position: 'absolute',
    top: 50,
    left: 0,
    right: 0,
    height: 52,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 100,
  },
  sideSection: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sidePlaceholder: {
    width: 42,
    height: 42,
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

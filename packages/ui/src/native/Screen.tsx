// ═══════════════════════════════════════════════════════════════════
// 🖼️ NativeScreen / NativePageHeader
// ═══════════════════════════════════════════════════════════════════
// Conteneur d'écran et grand titre des écrans racine. Les en-têtes
// signature (en-tête morphing du fil, CustomSubHeader) restent gérés par
// leurs composants mobiles dédiés.
// ═══════════════════════════════════════════════════════════════════

import type { ReactNode } from 'react';
import {
  ScrollView,
  View,
  type ScrollViewProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';

import { NativeText } from './Text';
import { useNativeTheme } from './theme';
import { NATIVE_SPACING } from './tokens';

export interface NativeScreenProps {
  children?: ReactNode;
  /** Rend le contenu défilant dans une ScrollView. */
  scroll?: boolean;
  /** Bords protégés par SafeAreaView (défaut : bas). */
  edges?: Edge[];
  /** Padding horizontal standard (16). */
  padded?: boolean;
  style?: StyleProp<ViewStyle>;
  contentContainerStyle?: StyleProp<ViewStyle>;
  scrollProps?: Omit<ScrollViewProps, 'contentContainerStyle' | 'children'>;
  testID?: string;
}

export function NativeScreen({
  children,
  scroll = false,
  edges = ['bottom'],
  padded = false,
  style,
  contentContainerStyle,
  scrollProps,
  testID,
}: NativeScreenProps) {
  const { palette } = useNativeTheme();
  const contentStyle = [
    padded ? { paddingHorizontal: NATIVE_SPACING.md } : null,
    contentContainerStyle,
  ];

  return (
    <SafeAreaView
      edges={edges}
      style={[{ flex: 1, backgroundColor: palette.background }, style]}
      testID={testID}
    >
      {scroll ? (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={contentStyle}
          {...scrollProps}
        >
          {children}
        </ScrollView>
      ) : (
        <View style={[{ flex: 1 }, contentStyle]}>{children}</View>
      )}
    </SafeAreaView>
  );
}

export interface NativePageHeaderProps {
  title: string;
  subtitle?: string;
  /** Sur-titre discret au-dessus du grand titre (section, espace). */
  eyebrow?: string;
  right?: ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function NativePageHeader({
  title,
  subtitle,
  eyebrow,
  right,
  style,
  testID,
}: NativePageHeaderProps) {
  return (
    <View style={[styles.header, style]} testID={testID}>
      <View style={styles.headerText}>
        {eyebrow ? (
          <NativeText variant="overline" tone="brand" numberOfLines={1}>
            {eyebrow.toLocaleUpperCase('fr-FR')}
          </NativeText>
        ) : null}
        <NativeText variant="display" numberOfLines={2} accessibilityRole="header">
          {title}
        </NativeText>
        {subtitle ? (
          <NativeText variant="footnote" tone="secondary" numberOfLines={2}>
            {subtitle}
          </NativeText>
        ) : null}
      </View>
      {right ? <View style={styles.headerRight}>{right}</View> : null}
    </View>
  );
}

const styles = {
  header: {
    flexDirection: 'row' as const,
    alignItems: 'flex-end' as const,
    justifyContent: 'space-between' as const,
    gap: NATIVE_SPACING.md,
    paddingHorizontal: NATIVE_SPACING.md,
    paddingTop: NATIVE_SPACING.md,
    paddingBottom: NATIVE_SPACING.md,
  },
  headerText: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  headerRight: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: NATIVE_SPACING.sm,
  },
};

// =====================================================================
// 💡 HintRow — Ligne « titre + code » (template Expo starter, non utilisé
//    par l'app actuelle — gardé pour référence).
// =====================================================================

import type { ReactNode } from 'react';
import { View, StyleSheet } from 'react-native';

import { NativeText, useNativeTheme } from '@/components/ui';

import { Spacing } from '@/constants/theme';

type HintRowProps = {
  title?: string;
  hint?: ReactNode;
};

export function HintRow({ title = 'Try editing', hint = 'app/index.tsx' }: HintRowProps) {
  const { palette } = useNativeTheme();
  return (
    // Ligne pleine largeur : titre à gauche, extrait de code à droite.
    <View style={styles.stepRow}>
      <NativeText variant="footnote">{title}</NativeText>
      {/* Pastille « code » : fond backgroundSelected, radius 8, padding 2/8. */}
      <View style={[styles.codeSnippet, { backgroundColor: palette.backgroundSelected }]}>
        <NativeText variant="body" tone="secondary">
          {hint}
        </NativeText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  stepRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  codeSnippet: {
    borderRadius: Spacing.two, // 8
    paddingVertical: Spacing.half, // 2
    paddingHorizontal: Spacing.two, // 8
  },
});

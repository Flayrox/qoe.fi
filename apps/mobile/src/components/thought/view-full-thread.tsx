// =====================================================================
// 🧵 ViewFullThread — Indicateur « Afficher la suite du fil »
// =====================================================================
// Aligné exactement sur la colonne avatar de `NativeFeedRow` (12px pad +
// 40px avatar + 12px gouttière), 0 hex, 0 legacy.
// =====================================================================

import { Pressable, StyleSheet, View } from 'react-native';

import { NATIVE_AVATAR_SIZES, NativeText, useNativeTheme } from '@/components/ui';
import { playHaptic } from '@/lib/haptics';

export function ViewFullThread({ onPress, label }: { onPress: () => void; label: string }) {
  const { palette } = useNativeTheme();

  return (
    <Pressable
      onPress={() => {
        playHaptic('Light');
        onPress();
      }}
      style={({ pressed }) => [
        styles.container,
        { backgroundColor: palette.background },
        pressed ? { opacity: 0.7 } : null,
      ]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <View style={styles.lineContainer}>
        <View style={[styles.topLine, { backgroundColor: palette.borderStrong }]} />
        <View style={styles.dotsGroup}>
          <View style={[styles.dot, { backgroundColor: palette.borderStrong }]} />
          <View style={[styles.dot, { backgroundColor: palette.borderStrong }]} />
          <View style={[styles.dot, { backgroundColor: palette.borderStrong }]} />
        </View>
      </View>
      <NativeText variant="footnoteStrong" tone="brand" style={styles.text}>
        {label}
      </NativeText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 2,
  },
  lineContainer: {
    width: NATIVE_AVATAR_SIZES.feed,
    alignItems: 'center',
    justifyContent: 'center',
    height: 36,
  },
  topLine: {
    width: 2,
    height: 12,
    borderRadius: 1,
  },
  dotsGroup: {
    alignItems: 'center',
    gap: 4,
    marginTop: 4,
  },
  dot: {
    width: 3,
    height: 3,
    borderRadius: 1.5,
  },
  text: {
    paddingVertical: 6,
  },
});

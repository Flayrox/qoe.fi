// =====================================================================
// 🏷️ WebBadge — Badge « Expo » + version (rendu UNIQUEMENT sur web,
//    cf. explore.tsx : `{Platform.OS === 'web' && <WebBadge />}`).
// =====================================================================

import { version } from 'expo/package.json';
import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import { NativeText, useNativeTheme } from '@/components/ui';
import { useColorScheme } from '@/hooks/use-color-scheme';

import { Spacing } from '@/constants/theme';

export function WebBadge() {
  const scheme = useColorScheme();
  const { palette } = useNativeTheme();

  return (
    <View style={[styles.container, { backgroundColor: palette.background }]}>
      {/* Version Expo affichée en police mono, texte secondaire. */}
      <NativeText variant="caption" tone="secondary" style={styles.versionText}>
        v{version}
      </NativeText>
      {/* Badge image : version blanche en dark, noire en light. */}
      <Image
        source={
          scheme === 'dark'
            ? require('@/assets/images/expo-badge-white.png')
            : require('@/assets/images/expo-badge.png')
        }
        style={styles.badgeImage}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: Spacing.five, // 32
    alignItems: 'center',
    gap: Spacing.two, // 8
  },
  versionText: {
    textAlign: 'center',
  },
  // Badge 123px de large, ratio 123/24 (hauteur ≈ 24px).
  badgeImage: {
    width: 123,
    aspectRatio: 123 / 24,
  },
});

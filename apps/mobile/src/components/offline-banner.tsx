// =====================================================================
// 📴 OfflineBanner — bandeau global de coupure réseau
// =====================================================================
// Affiché au-dessus de l'écran dès que l'appareil n'a plus de réseau. Les
// écrans gardent leurs caches locaux (articles, brouillons, surlignages) et
// les requêtes en pause repartent automatiquement au retour du réseau.
// =====================================================================

import { useNetInfo } from '@react-native-community/netinfo';
import { StyleSheet, View } from 'react-native';

import { NativeText, useNativeTheme } from '@/components/ui';
import { t } from '@/lib/i18n';
import { isOnlineState } from '@/lib/network';

export function OfflineBanner() {
  const netInfo = useNetInfo();
  const { palette } = useNativeTheme();
  if (isOnlineState(netInfo)) return null;

  return (
    <View
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={[styles.banner, { backgroundColor: palette.warning }]}
    >
      <NativeText variant="footnoteStrong" color={palette.onWarning} align="center">
        {t('network.offline', 'Hors ligne — certaines actions seront mises en attente.')}
      </NativeText>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
});

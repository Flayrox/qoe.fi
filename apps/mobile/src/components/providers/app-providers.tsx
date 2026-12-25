import { I18nProvider } from '@lingui/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { ReactQueryDevtools } from '@tanstack/react-query-devtools';
import { useEffect, useMemo, type PropsWithChildren } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { OfflineBanner } from '@/components/offline-banner';
import { LanguagePreferenceProvider } from '@/context/language-provider';
import { AuthProvider } from '@/features/auth/auth-provider';
import { UpdateBackgroundCheck } from '@/features/updates/updates-controls';
import { MobileNativeUIProvider } from '@/components/providers/native-ui-provider';
import { initI18n } from '@/lib/i18n';
import { initNetworkManager } from '@/lib/network';
import { queryClient } from '@/lib/query-client';

/**
 * Providers globaux de l'app mobile.
 * Ordre : i18n (enveloppe tout) → query → auth → thème natif partagé.
 * React Query DevTools n'est monté qu'en développement (__DEV__).
 */
export function AppProviders({ children }: PropsWithChildren) {
  const i18n = useMemo(() => initI18n(), []);

  // État réseau global : pause des requêtes hors ligne + reprise au retour.
  useEffect(() => initNetworkManager(), []);

  return (
    <I18nProvider i18n={i18n}>
      <LanguagePreferenceProvider>
        <QueryClientProvider client={queryClient}>
          <AuthProvider>
            <MobileNativeUIProvider>
              <View style={styles.root}>
                <OfflineBanner />
                <View style={styles.root}>{children}</View>
              </View>
              {/* Vérification/application des updates OTA en arrière-plan
                  (release uniquement — no-op en debug/Expo Go). */}
              <UpdateBackgroundCheck />
            </MobileNativeUIProvider>
          </AuthProvider>
          {/* @tanstack/react-query-devtools rend du DOM (web uniquement) —
              sur natif, utiliser le menu dev d'Expo Go (cmd+d). */}
          {Platform.OS === 'web' && __DEV__ ? <ReactQueryDevtools initialIsOpen={false} /> : null}
        </QueryClientProvider>
      </LanguagePreferenceProvider>
    </I18nProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});

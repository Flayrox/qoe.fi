import { DarkTheme, DefaultTheme, ThemeProvider, Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { AppProviders } from '@/components/providers/app-providers';
import { ThemePreferenceProvider } from '@/context/theme-provider';
import { useAuth } from '@/features/auth/auth-provider';
import { LoginScreen } from '@/features/auth/login-screen';
import { StudioWorkspaceProvider } from '@/features/studio/studio-context';
import { useAnalyticsTracking } from '@/hooks/use-analytics-tracking';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { flushPendingHighlights, loadPendingHighlights } from '@/lib/highlight-queue';
import { registerPushNotifications } from '@/lib/push-notifications';

SplashScreen.preventAutoHideAsync();

// ─────────────────────────────────────────────────────────────────────
// Navigateur racine : un Stack qui contient
//   - `(tabs)`  : le deck (drawer façon X) + les onglets natifs (Feed/Explore)
//   - `thought/[id]`, `user/[username]`, `article/[slug]`, `compose` :
//     écrans poussés par-dessus les onglets (avec header natif).
// Sans session → écran de connexion plein écran.
// ─────────────────────────────────────────────────────────────────────
function RootNavigator() {
  const { session, isLoading } = useAuth();
  useAnalyticsTracking(Boolean(session));

  // 📥 Synchro de la file de surlignages LOCAUX : au démarrage (session
  // prête) et à chaque retour au premier plan — rattrapage hors-ligne.
  // Non bloquant, single-flight (voir lib/highlight-queue).
  useEffect(() => {
    if (isLoading || !session) return;
    void loadPendingHighlights().then(() => flushPendingHighlights());
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void flushPendingHighlights();
    });
    return () => sub.remove();
  }, [isLoading, session]);

  // 🔔 Notifications push natives : demande la permission et déclare le
  // jeton Expo à l'API (idempotent, no-op sur le web et sans projectId EAS).
  useEffect(() => {
    if (isLoading || !session) return;
    void registerPushNotifications();
  }, [isLoading, session]);

  // Pendant le chargement de la session, on laisse le splash couvrir l'écran.
  if (isLoading) {
    return null;
  }
  // Déconnecté : écran de connexion.
  if (!session) {
    return <LoginScreen />;
  }

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: 'transparent' },
      }}
    >
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="thought/[id]" />
      <Stack.Screen name="post/[id]/[kind]" />
      <Stack.Screen name="user/[username]" />
      <Stack.Screen name="user/[username]/follow" />
      <Stack.Screen name="article/[slug]" />
      <Stack.Screen name="library" />
      <Stack.Screen name="ebooks/index" />
      <Stack.Screen name="ebooks/[id]" />
      <Stack.Screen name="history" />
      <Stack.Screen name="notifications" />
      <Stack.Screen name="compose" options={{ presentation: 'modal' }} />
      <Stack.Screen name="studio/index" />
      <Stack.Screen name="studio/categories" />
      <Stack.Screen name="studio/articles/index" />
      <Stack.Screen name="studio/articles/new" />
      <Stack.Screen name="studio/articles/[id]" />
      <Stack.Screen name="studio/agenda" />
      <Stack.Screen name="studio/comments" />
      <Stack.Screen name="studio/audience" />
      <Stack.Screen name="studio/revenue" />
      <Stack.Screen name="studio/media" />
      <Stack.Screen name="studio/media-create" />
      <Stack.Screen name="studio/media-admin" />
      <Stack.Screen name="studio/settings" />
      <Stack.Screen name="settings/index" />
      <Stack.Screen name="settings/account" />
      <Stack.Screen name="settings/accounts" />
      <Stack.Screen name="settings/edit-profile" />
      <Stack.Screen name="settings/notifications" />
      <Stack.Screen name="settings/privacy" />
      <Stack.Screen name="settings/appeals" />
      <Stack.Screen name="settings/appearance" />
      <Stack.Screen name="settings/language" />
      <Stack.Screen name="settings/data" />
      <Stack.Screen name="settings/security" />
      <Stack.Screen name="legal" />
      <Stack.Screen name="service-status" />
      {__DEV__ ? <Stack.Screen name="dev/ui-lab" /> : null}
    </Stack>
  );
}

function RootWithTheme() {
  const colorScheme = useColorScheme();
  return (
    <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
      <AppProviders>
        <AnimatedSplashOverlay />
        <StudioWorkspaceProvider>
          <RootNavigator />
        </StudioWorkspaceProvider>
      </AppProviders>
    </ThemeProvider>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ThemePreferenceProvider>
        <RootWithTheme />
      </ThemePreferenceProvider>
    </GestureHandlerRootView>
  );
}

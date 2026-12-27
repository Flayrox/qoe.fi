import {
  Newsreader_400Regular,
  Newsreader_400Regular_Italic,
  Newsreader_500Medium,
  Newsreader_600SemiBold,
  Newsreader_700Bold,
  useFonts,
} from '@expo-google-fonts/newsreader';
import { DarkTheme, DefaultTheme, ThemeProvider, Stack, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { AppDrawer } from '@/components/drawer/app-drawer';
import {
  PersistentLiquidTabBar,
  TabChromeProvider,
} from '@/components/navigation/tab-chrome-context';
import { AppProviders } from '@/components/providers/app-providers';
import { ScrollProvider } from '@/components/scroll/scroll-context';
import { NativeKeyboardProvider } from '@/components/ui/keyboard';
import { ThemePreferenceProvider } from '@/context/theme-provider';
import { useAuth } from '@/features/auth/auth-provider';
import { LoginScreen } from '@/features/auth/login-screen';
import { StudioWorkspaceProvider } from '@/features/studio/studio-context';
import { useAnalyticsTracking } from '@/hooks/use-analytics-tracking';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { flushPendingHighlights, loadPendingHighlights } from '@/lib/highlight-queue';
import { registerPushNotifications } from '@/lib/push-notifications';

SplashScreen.preventAutoHideAsync();

function isPublicDeepLinkRoute(segments: readonly string[]): boolean {
  const first = segments[0];
  const second = segments[1];
  if (first === 'auth' && second === 'reset-password') return true;
  if (first === 'join' && (second === 'media' || second === 'collaborate')) return true;
  return false;
}

// ─────────────────────────────────────────────────────────────────────
// Navigateur racine : un Stack qui contient
//   - `(tabs)`  : le deck (drawer unique façon X) + les onglets natifs
//   - `messages`, `thought/[id]`, `user/[username]`, `article/[slug]`,
//     `compose`, `studio`, `billing`, `support`, `onboarding`,
//     `whats-new`, `auth/reset-password`, `join/*`, `settings/*` :
//     écrans poussés par-dessus les onglets.
// Sans session → écran de connexion plein écran (sauf deep links
// publics / récupération : `auth/reset-password`, `join/*`).
// ─────────────────────────────────────────────────────────────────────
function RootNavigator() {
  const { session, isLoading } = useAuth();
  const segments = useSegments();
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
  // Déconnecté : écran de connexion (hors routes publiques / récupération).
  if (!session) {
    if (isPublicDeepLinkRoute(segments)) {
      return (
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: 'transparent' },
          }}
        >
          <Stack.Screen name="auth/reset-password" />
          <Stack.Screen name="join/media" />
          <Stack.Screen name="join/collaborate" />
        </Stack>
      );
    }
    return <LoginScreen />;
  }

  return (
    <ScrollProvider>
      <TabChromeProvider>
        <AppDrawer>
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: 'transparent' },
            }}
          >
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="messages" />
            <Stack.Screen name="thought/[id]" />
            <Stack.Screen name="post/[id]/[kind]" />
            <Stack.Screen name="user/[username]" />
            <Stack.Screen name="user/[username]/follow" />
            <Stack.Screen name="article/[slug]" />
            <Stack.Screen name="library" />
            <Stack.Screen name="ebooks/index" />
            <Stack.Screen name="ebooks/[id]" />
            <Stack.Screen name="history" />
            <Stack.Screen name="billing" />
            <Stack.Screen name="support" />
            <Stack.Screen name="onboarding" options={{ presentation: 'fullScreenModal' }} />
            <Stack.Screen name="whats-new" />
            <Stack.Screen name="auth/reset-password" />
            <Stack.Screen name="join/media" />
            <Stack.Screen name="join/collaborate" />
            <Stack.Screen name="compose" options={{ presentation: 'modal' }} />
            <Stack.Screen name="studio" options={{ animation: 'fade', animationDuration: 180 }} />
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
          <PersistentLiquidTabBar />
        </AppDrawer>
      </TabChromeProvider>
    </ScrollProvider>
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
  // Chargement non-bloquant des 5 graisses éditoriales Newsreader (natif + web).
  useFonts({
    Newsreader_400Regular,
    Newsreader_400Regular_Italic,
    Newsreader_500Medium,
    Newsreader_600SemiBold,
    Newsreader_700Bold,
  });

  return (
    <NativeKeyboardProvider>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <ThemePreferenceProvider>
          <RootWithTheme />
        </ThemePreferenceProvider>
      </GestureHandlerRootView>
    </NativeKeyboardProvider>
  );
}

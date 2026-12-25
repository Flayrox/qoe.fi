import {
  Newsreader_400Regular,
  Newsreader_400Regular_Italic,
  Newsreader_500Medium,
  Newsreader_600SemiBold,
  Newsreader_700Bold,
  useFonts,
} from '@expo-google-fonts/newsreader';
import { DarkTheme, DefaultTheme, ThemeProvider, Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { Fragment, useEffect, type PropsWithChildren } from 'react';
import { AppState, Platform } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';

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

function RootKeyboardProvider({ children }: PropsWithChildren) {
  if (Platform.OS === 'web') {
    return <Fragment>{children}</Fragment>;
  }
  return <KeyboardProvider>{children}</KeyboardProvider>;
}

// ─────────────────────────────────────────────────────────────────────
// Navigateur racine : un Stack qui contient
//   - `(tabs)`  : le deck (drawer unique façon X) + les onglets natifs
//   - `messages`, `thought/[id]`, `user/[username]`, `article/[slug]`,
//     `compose`, `studio`, `settings/*` : écrans poussés par-dessus les onglets.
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
      <Stack.Screen name="compose" options={{ presentation: 'modal' }} />
      <Stack.Screen name="studio" />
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
  // Chargement non-bloquant des 5 graisses éditoriales Newsreader (natif + web).
  useFonts({
    Newsreader_400Regular,
    Newsreader_400Regular_Italic,
    Newsreader_500Medium,
    Newsreader_600SemiBold,
    Newsreader_700Bold,
  });

  return (
    <RootKeyboardProvider>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <ThemePreferenceProvider>
          <RootWithTheme />
        </ThemePreferenceProvider>
      </GestureHandlerRootView>
    </RootKeyboardProvider>
  );
}

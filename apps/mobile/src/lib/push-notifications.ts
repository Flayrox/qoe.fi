// =====================================================================
// 🔔 Notifications push natives (Expo)
// =====================================================================
// Enregistre le jeton Expo de l'appareil auprès de Go
// (`POST /v1/me/push-tokens`) après accord explicite de l'utilisateur.
// No-op sur le web (pas de push natif demandé) et sur un build sans
// projectId EAS : aucune erreur bloquante, aucun jeton inventé.
// =====================================================================

import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { apiClient } from '@/lib/api';

type NativePushPlatform = 'ios' | 'android';

function resolveProjectId(): string | null {
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined;
  const easConfig = (Constants as unknown as { easConfig?: { projectId?: string } }).easConfig;
  const projectId = extra?.eas?.projectId ?? easConfig?.projectId;
  return typeof projectId === 'string' && projectId.trim().length > 0 ? projectId.trim() : null;
}

function nativePlatform(): NativePushPlatform {
  return Platform.OS === 'ios' ? 'ios' : 'android';
}

/**
 * Demande la permission, récupère le jeton Expo et le déclare à l'API.
 * Idempotent : peut être appelé à chaque session active (upsert serveur).
 */
export async function registerPushNotifications(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    const Notifications = await import('expo-notifications');

    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldPlaySound: true,
        shouldSetBadge: false,
        shouldShowBanner: true,
        shouldShowList: true,
      }),
    });

    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'Notifications',
        importance: Notifications.AndroidImportance.DEFAULT,
      });
    }

    const current = await Notifications.getPermissionsAsync();
    let status = current.status;
    if (status !== 'granted') {
      const requested = await Notifications.requestPermissionsAsync();
      status = requested.status;
    }
    if (status !== 'granted') return;

    const projectId = resolveProjectId();
    if (!projectId) {
      // Log informatif sans déclencher le bandeau LogBox en dev (aucun jeton tant que `eas init` n'est pas exécuté).
      if (__DEV__) {
        console.debug('[push] projectId EAS absent : jeton push non demandé');
      }
      return;
    }

    const result = await Notifications.getExpoPushTokenAsync({ projectId });
    const token = result?.data;
    if (!token) return;

    const res = await apiClient.registerPushToken(token, nativePlatform());
    if (!res.ok) {
      console.warn('[push] enregistrement du jeton refusé:', res.error);
    }
  } catch (err) {
    console.warn('[push] initialisation impossible:', err);
  }
}

/** Retire le jeton de l'appareil côté serveur (déconnexion / changement de compte). */
export async function unregisterPushNotifications(token: string): Promise<void> {
  if (Platform.OS === 'web' || !token) return;
  try {
    const res = await apiClient.unregisterPushToken(token);
    if (!res.ok) {
      console.warn('[push] retrait du jeton refusé:', res.error);
    }
  } catch (err) {
    console.warn('[push] retrait du jeton impossible:', err);
  }
}

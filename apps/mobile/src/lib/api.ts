// Entrée RN-safe : évite l'index racine qui tire les actions serveur ('use server').
import { QoeApiClient } from '@qoe/sdk/mobile';
import Constants from 'expo-constants';
import { isDevice } from 'expo-device';
import { Platform } from 'react-native';

import { getAccessToken, setAccessToken } from './session';
import { isProductionBuild } from './env';
import { supabase } from './supabase';

// Port de l'API Go locale (cf. apps/api : API_PORT=8090, backend unique).
const API_PORT = 8090;

/**
 * Résout l'hôte de l'API en fonction du contexte d'exécution :
 * - `EXPO_PUBLIC_API_URL` défini (prod/staging) → on l'utilise tel quel.
 * - simulateur iOS / émulateur Android / web → `localhost` atteint le Mac.
 * - appareil physique → on réutilise l'hôte qui a servi le bundle JS
 *   (hostUri de Metro), pour fonctionner sur le réseau local.
 */
function resolveApiHost(): string {
  // 1. Web utilise localhost
  if (Platform.OS === 'web') {
    return 'localhost';
  }

  // 2. Appareil physique : réutilise l'IP du Mac sur le réseau local fournie par Metro
  if (isDevice) {
    const hostUri = Constants.expoConfig?.hostUri;
    if (hostUri) {
      return hostUri.split(':')[0];
    }
  }

  // 3. Émulateur Android virtuel : utilise 10.0.2.2 pour atteindre la machine hôte
  if (Platform.OS === 'android') {
    return '10.0.2.2';
  }

  // 4. Simulateur iOS par défaut
  return 'localhost';
}

export function getApiBaseUrl(): string {
  const configured = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (configured) {
    let url: URL;
    try {
      url = new URL(configured);
    } catch {
      throw new Error('EXPO_PUBLIC_API_URL: URL absolue invalide');
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') {
      throw new Error('EXPO_PUBLIC_API_URL: seuls http(s) sont autorisés');
    }
    if (url.username || url.password) {
      throw new Error("EXPO_PUBLIC_API_URL: identifiants interdits dans l'URL");
    }
    if (url.search || url.hash) {
      throw new Error('EXPO_PUBLIC_API_URL: query/fragment interdits');
    }
    if (isProductionBuild() && url.protocol !== 'https:') {
      throw new Error('EXPO_PUBLIC_API_URL doit être en HTTPS en production');
    }

    // Sur l'émulateur Android, une URL locale doit viser l'hôte de la machine
    // (10.0.2.2). On ne réécrit que l'hôte exact, jamais un sous-domaine.
    if (Platform.OS === 'android' && !isDevice) {
      if (url.hostname === 'localhost' || url.hostname === '127.0.0.1') {
        url.hostname = '10.0.2.2';
      }
    }
    return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
  }
  if (isProductionBuild()) return 'https://api.qoe.fi';
  return `http://${resolveApiHost()}:${API_PORT}`;
}

export const apiClient = new QoeApiClient({
  baseUrl: getApiBaseUrl(),
  // Token de session courant avec rafraîchissement transparent via Supabase
  getAuthToken: async () => {
    const current = getAccessToken();
    if (current) return current;
    try {
      const { data } = await supabase.auth.getSession();
      if (data.session?.access_token) {
        setAccessToken(data.session.access_token);
        return data.session.access_token;
      }
    } catch {
      // ignore
    }
    return null;
  },
});

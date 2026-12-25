// =====================================================================
// 📊 Mesure d'audience mobile — même Umami que le web, sans cookie
// =====================================================================
// Envoie les vues de page et les événements d'action au proxy first-party
// Umami du web (`https://qoe.fi/_q/api/send` par défaut), avec :
//   - un identifiant d'appareil anonyme (aléatoire, stocké dans AsyncStorage,
//     jamais lié à un compte, un email ou un identifiant utilisateur) ;
//   - aucun paramètre d'URL, aucun fragment, chemins normalisés ;
//   - le refus de suivi respecté : réglage local (Réglages › Confidentialité),
//     décision serveur (`/v1/settings/consent`), `umami.disabled` et
//     « Do Not Track » sur le web Expo.
//
// Sans `EXPO_PUBLIC_UMAMI_WEBSITE_ID`, aucun octet ne part.
// =====================================================================

import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

import {
  consentPrefersOptOut,
  createAnonymousDeviceId,
  createMobileAnalytics,
  type AnalyticsEventData,
} from '@qoe/analytics/native';

export const ANALYTICS_DEVICE_KEY = 'qoe.analytics.device';
export const ANALYTICS_OPT_OUT_KEY = 'qoe.analytics.opt_out';

/** Endpoint first-party du web (Caddy → Umami `/api/send`). */
export const DEFAULT_ANALYTICS_ENDPOINT = 'https://qoe.fi/_q/api/send';

const WEBSITE_ID = (process.env.EXPO_PUBLIC_UMAMI_WEBSITE_ID ?? '').trim();
const ENDPOINT = (
  process.env.EXPO_PUBLIC_UMAMI_ENDPOINT || (WEBSITE_ID ? DEFAULT_ANALYTICS_ENDPOINT : '')
).trim();

export const analyticsConfigured = Boolean(WEBSITE_ID && ENDPOINT);

let optOutCache: boolean | null = null;
let deviceIdCache: string | null = null;
let currentPath = '/';

async function readLocalOptOut(): Promise<boolean> {
  if (optOutCache !== null) return optOutCache;
  try {
    const raw = await AsyncStorage.getItem(ANALYTICS_OPT_OUT_KEY);
    optOutCache = raw === 'true';
  } catch {
    optOutCache = false;
  }
  return optOutCache;
}

/** Web Expo : respecte l'opposition déjà posée dans le navigateur. */
function browserOptedOut(): boolean {
  if (Platform.OS !== 'web') return false;
  try {
    const g = globalThis as {
      localStorage?: { getItem?: (key: string) => string | null };
      navigator?: { doNotTrack?: string | null };
    };
    if (g.localStorage?.getItem?.('umami.disabled') === 'true') return true;
    const dnt = g.navigator?.doNotTrack;
    if (dnt === '1' || dnt === 'yes') return true;
  } catch {
    // stockage inaccessible : pas d'opposition lisible
  }
  return false;
}

async function getDeviceId(): Promise<string | null> {
  if (deviceIdCache) return deviceIdCache;
  try {
    const stored = await AsyncStorage.getItem(ANALYTICS_DEVICE_KEY);
    if (stored && stored.trim()) {
      deviceIdCache = stored.trim();
      return deviceIdCache;
    }
  } catch {
    // reprise ci-dessous
  }
  const created = createAnonymousDeviceId();
  deviceIdCache = created;
  try {
    await AsyncStorage.setItem(ANALYTICS_DEVICE_KEY, created);
  } catch {
    // identifiant gardé en mémoire pour cette session
  }
  return created;
}

const client = createMobileAnalytics({
  endpoint: ENDPOINT,
  websiteId: WEBSITE_ID,
  hostname: 'qoe.fi',
  getDeviceId,
  isDisabled: async () => browserOptedOut() || (await readLocalOptOut()),
  fetchImpl: fetch,
});

/** Vue de page (chemin normalisé côté client avant envoi). */
export async function trackPageview(path: string, options?: { title?: string }): Promise<void> {
  currentPath = path || '/';
  await client.trackPageview(currentPath, options);
}

/** Événement d'action, rattaché à la dernière vue de page. */
export function trackAnalyticsEvent(name: string, data?: AnalyticsEventData): void {
  void client.trackEvent(name, data, { path: currentPath });
}

/** Refus / accord local de la mesure d'audience. */
export async function setAnalyticsOptOut(disabled: boolean): Promise<void> {
  optOutCache = disabled;
  try {
    if (disabled) {
      await AsyncStorage.setItem(ANALYTICS_OPT_OUT_KEY, 'true');
    } else {
      await AsyncStorage.removeItem(ANALYTICS_OPT_OUT_KEY);
    }
  } catch {
    // la valeur en mémoire s'applique quand même
  }
}

export async function isAnalyticsOptedOut(): Promise<boolean> {
  return browserOptedOut() || (await readLocalOptOut());
}

/**
 * Applique la décision enregistrée côté serveur (`/v1/settings/consent`).
 * Une absence de décision (`updatedAt` vide) ne change rien : le défaut local
 * reste la mesure anonyme autorisée, comme sur le web.
 */
export async function applyServerAnalyticsConsent(
  prefs: { analytics?: boolean; updatedAt?: string } | null | undefined
): Promise<void> {
  const optOut = consentPrefersOptOut(prefs);
  // Un refus local explicite n'est jamais effacé par un accord serveur : seul
  // le réglage de l'appareil peut lever le refus immédiat (Réglages ›
  // Confidentialité). Un refus serveur, lui, s'applique toujours.
  if (optOut === true) await setAnalyticsOptOut(true);
}

/** Remet le cache à zéro (tests). */
export function resetAnalyticsStateForTests(): void {
  optOutCache = null;
  deviceIdCache = null;
  currentPath = '/';
}

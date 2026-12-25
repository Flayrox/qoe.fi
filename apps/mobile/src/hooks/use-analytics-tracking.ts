import { usePathname } from 'expo-router';
import { useEffect } from 'react';

import { apiClient } from '@/lib/api';
import { applyServerAnalyticsConsent, trackPageview } from '@/lib/analytics';

// Une seule synchronisation du consentement serveur par session (partagée
// entre les changements de route). Réinitialisée à la déconnexion.
let consentSync: Promise<void> | null = null;

function ensureConsentSynced(): Promise<void> {
  if (!consentSync) {
    consentSync = (async () => {
      try {
        const res = await apiClient.getConsentPreferences();
        if (res.ok) await applyServerAnalyticsConsent(res.data);
      } catch {
        // API indisponible : le réglage local reste la référence
      }
    })();
  }
  return consentSync;
}

/**
 * 📊 Suivi des vues de page + synchronisation du refus serveur.
 * À appeler une seule fois, à la racine (sous AuthProvider).
 * La vue de page attend le refus serveur (une fois par session) pour ne
 * jamais envoyer de statistiques à un compte qui les a refusées.
 */
export function useAnalyticsTracking(hasSession: boolean): void {
  const pathname = usePathname();

  useEffect(() => {
    if (!hasSession) consentSync = null;
  }, [hasSession]);

  useEffect(() => {
    let cancelled = false;
    // Sans session, l'écran affiché est la connexion, pas la route courante.
    const path = hasSession ? pathname : '/login';
    void (async () => {
      if (hasSession) await ensureConsentSynced();
      if (!cancelled) await trackPageview(path || '/');
    })();
    return () => {
      cancelled = true;
    };
  }, [pathname, hasSession]);
}

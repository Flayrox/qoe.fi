'use client';

// =====================================================================
// 📴 ServiceWorkerRegistrar — active la page hors ligne mise en cache
// =====================================================================
// Enregistre `/sw.js` sans jamais forcer de rechargement : la navigation
// reste réseau d'abord, et le service worker ne prend le relais qu'en cas
// d'échec réseau. Un `controllerchange` ne déclenche donc aucune boucle.
// =====================================================================

import { useEffect } from 'react';

export interface ServiceWorkerRegistrarProps {
  /** URL du service worker servi depuis `public/` (défaut `/sw.js`). */
  scriptUrl?: string;
  /** Désactivé en développement par défaut pour ne pas cacher les chunks HMR. */
  enabled?: boolean;
}

export function ServiceWorkerRegistrar({
  scriptUrl = '/sw.js',
  enabled = true,
}: ServiceWorkerRegistrarProps) {
  useEffect(() => {
    if (!enabled) return;
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;

    let cancelled = false;
    const register = () => {
      if (cancelled) return;
      void navigator.serviceWorker
        .register(scriptUrl, { scope: '/', updateViaCache: 'none' })
        .catch(() => {
          // HTTP non sécurisé, mode privé ou refus : la page reste utilisable.
        });
    };

    if (document.readyState === 'complete') {
      register();
    } else {
      window.addEventListener('load', register, { once: true });
    }

    return () => {
      cancelled = true;
      window.removeEventListener('load', register);
    };
  }, [enabled, scriptUrl]);

  return null;
}

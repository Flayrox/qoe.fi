'use client';

import React, { createContext, useContext, useMemo } from 'react';
import { URLS, getMonorepoUrl } from '@qoe/config';

export interface AppUrls {
  APP: string;
  STUDIO: string;
  LANDING: string;
  ADMIN: string;
  DOCS: string;
}

const AppUrlsContext = createContext<AppUrls | null>(null);

/**
 * Fournit les URLs inter-apps résolues avec le même `host` côté serveur (SSR)
 * et côté client, afin d'éviter tout mismatch d'hydratation (`lvh.me` vs `qoe.test`).
 */
export function AppUrlsProvider({ host, children }: { host?: string; children: React.ReactNode }) {
  const value = useMemo<AppUrls>(
    () => ({
      APP: getMonorepoUrl('feed', host),
      STUDIO: getMonorepoUrl('studio', host),
      LANDING: getMonorepoUrl('landing', host),
      ADMIN: getMonorepoUrl('admin', host),
      DOCS: URLS.DOCS,
    }),
    [host]
  );

  return <AppUrlsContext.Provider value={value}>{children}</AppUrlsContext.Provider>;
}

/**
 * Retourne les URLs inter-apps alignées sur l'hôte SSR du layout (repli vers
 * `URLS.*` hors `AppUrlsProvider`).
 */
export function useAppUrls(): AppUrls {
  const ctx = useContext(AppUrlsContext);
  if (ctx) return ctx;
  return {
    APP: URLS.APP,
    STUDIO: URLS.STUDIO,
    LANDING: URLS.LANDING,
    ADMIN: URLS.ADMIN,
    DOCS: URLS.DOCS,
  };
}

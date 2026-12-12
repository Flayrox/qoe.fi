// =====================================================================
// 🌐 provider.tsx — Client Context and Hooks (Lingui-powered)
// =====================================================================

'use client';

import React, { createContext, useContext } from 'react';
import type { I18n, Messages } from '@lingui/core';
import { compileMessage } from '@lingui/message-utils/compileMessage';
import { I18nProvider } from '@lingui/react';
import { DEFAULT_LANGUAGE, type Language } from './locales';
import { CATALOGS } from './catalogs';
import { buildLocaleCookie } from './cookie';
import { getI18n, translate, fallbackTranslate, type I18nParams } from './core';

/**
 * Charge le catalogue serveur (catalogue + surcharges DB) dans l'instance
 * Lingui partagée, puis active la locale. `staticData` remplace le catalogue
 * de la locale courante (les deux catalogues compilés restent chargés pour
 * un changement de langue) ; sans lui, `CATALOGS` sert de repli.
 *
 * Le compilateur ICU est posé explicitement pour la production : Lingui ne
 * l'active par défaut qu'en développement, et les surcharges sont des chaînes
 * ICU non compilées.
 */
export function activateClientI18n(i18n: I18n, language: Language, staticData?: Messages) {
  i18n.setMessagesCompiler(compileMessage);
  i18n.load({ fr: CATALOGS.fr, en: CATALOGS.en });
  if (staticData && Object.keys(staticData).length > 0) {
    // Remplace (au lieu de fusionner) : une surcharge retirée ne doit pas
    // survivre à une navigation vers un layout qui ne la contient plus.
    i18n.loadAndActivate({ locale: language, messages: staticData });
  } else {
    i18n.activate(language);
  }
}

const I18nContext = createContext<{
  language: Language;
  t: (key: string, defaultValue?: string | I18nParams, params?: I18nParams) => string;
} | null>(null);

export function useTranslate() {
  const context = useContext(I18nContext);
  if (!context) {
    return { t: fallbackTranslate };
  }
  return { t: context.t };
}

export function useI18n() {
  const context = useContext(I18nContext);
  const currentLang = context?.language || DEFAULT_LANGUAGE;
  return {
    getLanguage: () => currentLang,
    changeLanguage: async (lang: string) => {
      if (typeof window === 'undefined') {
        return;
      }
      // La valeur vient d'un appelant arbitraire : validée + encodée, sinon
      // `"fr; x-locale=en"` injectait un second cookie.
      const cookie = buildLocaleCookie(
        lang,
        window.location.hostname,
        window.location.protocol === 'https:'
      );
      if (!cookie) {
        return;
      }
      document.cookie = cookie;
    },
  };
}

/**
 * 🔌 Provider wrapping the application to supply client-side translations.
 * Loads the compiled Lingui catalogs (fr.js / en.js) merged with the legacy
 * key-based JSON (`CATALOGS`), and exposes a legacy `t(key, default, params)`
 * fallback for not-yet-migrated call sites.
 */
export function I18nClientProvider({
  language,
  children,
  staticData,
}: {
  language: Language;
  /** Catalogue + surcharges calculés côté serveur (optionnel : repli CATALOGS). */
  staticData?: Messages;
  children: React.ReactNode;
}) {
  // Load compiled catalogs into the shared Lingui instance.
  const i18n = getI18n();

  // ⚠️ Chargement AVANT le premier rendu, pas dans un useEffect : les macros
  // `t`/`plural` appellent `i18n._` directement et ne s'abonnent pas au
  // contexte Lingui. Un chargement après hydratation ne re-rendrait pas les
  // composants client (la surcharge restait invisible). Au premier rendu,
  // aucun abonné n'est encore monté : `activate` n'avertit personne.
  // L'opération est idempotente et le layout a déjà chargé le même catalogue
  // côté serveur (initI18n), donc SSR et hydratation sont cohérents.
  const bootstrapped = React.useRef(false);
  if (!bootstrapped.current) {
    activateClientI18n(i18n, language, staticData);
    bootstrapped.current = true;
  }

  const t = (key: string, defaultValue?: string | I18nParams, params?: I18nParams): string =>
    translate(i18n, key, defaultValue, params);

  return (
    <I18nContext.Provider value={{ language, t }}>
      <I18nProvider i18n={i18n}>{children}</I18nProvider>
    </I18nContext.Provider>
  );
}

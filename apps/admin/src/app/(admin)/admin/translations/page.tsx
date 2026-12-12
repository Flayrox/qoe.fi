import { getSystemConfigs } from '@/lib/admin-data';
import { TranslationCMS } from './TranslationCMS';
import frTranslations from '../../../../../../../messages/fr.json';
import enTranslations from '../../../../../../../messages/en.json';
import frCatalog from '../../../../../../../messages/fr.js';
import enCatalog from '../../../../../../../messages/en.js';
import { getAdminIdentity, requireCapability } from '@/lib/admin-identity';
import { flattenMessages } from '@qoe/i18n/core';
import { catalogMessages } from '@qoe/i18n/compiled';

export default async function TranslationsPage() {
  requireCapability(await getAdminIdentity(), 'admin.config.read');

  // Même fusion qu'au runtime (packages/i18n/src/server.ts) : catalogues
  // compilés Lingui (macro t`...`) en priorité, puis clés sémantiques JSON.
  // `catalogMessages` (packages/i18n) rend placeholders et branches plurielles
  // en ICU éditable : une seule implémentation de la forme compilée.
  const defaultFr = {
    ...flattenMessages(frTranslations),
    ...catalogMessages(frCatalog),
  };
  const defaultEn = {
    ...flattenMessages(enTranslations),
    ...catalogMessages(enCatalog),
  };

  // Load db overrides (Go en primaire : aucune écriture locale)
  let initialOverrides = { fr: {}, en: {} };
  try {
    const configs = await getSystemConfigs(['TRANSLATIONS_OVERRIDE']);
    const config = configs[0];
    if (config?.value) {
      initialOverrides = JSON.parse(config.value);
    }
  } catch (e) {
    console.error('Failed to load translation overrides:', e);
  }

  return (
    <TranslationCMS
      defaultFr={defaultFr}
      defaultEn={defaultEn}
      initialOverrides={initialOverrides}
    />
  );
}

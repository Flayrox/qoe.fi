// =====================================================================
// ⚖️ Route /legal — Sommaire des documents légaux publiés
// =====================================================================
// Lit GET /v1/legal?locale=xx puis ouvre chaque document public dans le
// navigateur intégré (pages servies par la vitrine hi.qoe.fi).
// =====================================================================

import { useQuery } from '@tanstack/react-query';
import * as WebBrowser from 'expo-web-browser';
import { View } from 'react-native';

import { useAppLanguage } from '@/context/language-provider';
import {
  SettingsLinkRow,
  SettingsScreenShell,
  SettingsSection,
  SettingsRowSeparator,
  SettingsFootnote,
} from '@/features/settings/settings-ui';
import { apiClient } from '@/lib/api';
import { t } from '@/lib/i18n';
import { platformHostname } from '@/lib/links';
import { NativeEmptyState, NativeErrorState, NativeLoadingState } from '@/components/ui';
import { getLandingAppUrl, getLegalDocumentUrl } from '@qoe/config/legal';
import { STATUS_PATH } from '@qoe/config/service-status';

export default function LegalRoute() {
  const { language } = useAppLanguage();
  const host = platformHostname();

  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ['legal', 'documents', language],
    queryFn: async () => {
      const res = await apiClient.getLegalDocuments(language);
      if (!res.ok) throw new Error(res.error);
      return res.data.items ?? [];
    },
    staleTime: 300_000,
  });

  const documents = data ?? [];

  return (
    <SettingsScreenShell
      title={t('legal.title', 'Documents légaux')}
      subtitle={t('legal.subtitle', 'Conditions, confidentialité, cookies')}
    >
      <SettingsFootnote>
        {t(
          'legal.intro',
          'Les documents officiels s’ouvrent dans le navigateur intégré, toujours à jour.'
        )}
      </SettingsFootnote>

      <SettingsSection title={t('legal.section_documents', 'Documents')}>
        {isPending ? (
          <View style={{ padding: 16 }}>
            <NativeLoadingState label={t('common.loading', 'Chargement...')} />
          </View>
        ) : isError ? (
          <View style={{ padding: 16 }}>
            <NativeErrorState
              message={t('legal.error', 'Impossible de charger les documents légaux')}
              onRetry={() => void refetch()}
              retryLabel={t('common.retry', 'Réessayer')}
            />
          </View>
        ) : documents.length === 0 ? (
          <View style={{ padding: 16 }}>
            <NativeEmptyState message={t('legal.empty', 'Aucun document publié pour le moment.')} />
          </View>
        ) : (
          documents.map((doc, index) => (
            <View key={doc.id}>
              {index > 0 ? <SettingsRowSeparator /> : null}
              <SettingsLinkRow
                icon={{ ios: 'doc.text', android: 'description', web: 'description' }}
                label={doc.title}
                description={doc.summary || undefined}
                onPress={() =>
                  void WebBrowser.openBrowserAsync(getLegalDocumentUrl(doc.slug, host))
                }
              />
            </View>
          ))
        )}
      </SettingsSection>

      <SettingsSection title={t('legal.section_help', 'Aide & statut')}>
        <SettingsLinkRow
          icon={{ ios: 'lifepreserver', android: 'support', web: 'support' }}
          label={t('legal.support', 'Support & recours')}
          description={t('legal.support_desc', 'Aide, contact et procédure de recours')}
          onPress={() => void WebBrowser.openBrowserAsync(`${getLandingAppUrl(host)}/support`)}
        />
        <SettingsRowSeparator />
        <SettingsLinkRow
          icon={{ ios: 'waveform.path.ecg', android: 'monitor_heart', web: 'monitor_heart' }}
          label={t('legal.status_web', 'Page de statut publique')}
          description={t('legal.status_web_desc', 'État des services, incidents, maintenance')}
          onPress={() =>
            void WebBrowser.openBrowserAsync(`${getLandingAppUrl(host)}${STATUS_PATH}`)
          }
        />
      </SettingsSection>
    </SettingsScreenShell>
  );
}

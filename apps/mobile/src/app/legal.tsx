// =====================================================================
// ⚖️ Route /legal — Sommaire des documents légaux publiés
// =====================================================================
// Lit GET /v1/legal?locale=xx puis ouvre chaque document public dans le
// navigateur intégré (pages servies par la vitrine hi.qoe.fi).
// =====================================================================

import { useQuery } from '@tanstack/react-query';
import { router, type Href } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Activity, FileText, LifeBuoy, Scale } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { getLandingAppUrl, getLegalDocumentUrl } from '@qoe/config/legal';
import { STATUS_PATH } from '@qoe/config/service-status';

import { NativeEmptyState, NativeErrorState, NativeLoadingState } from '@/components/ui';
import { useAppLanguage } from '@/context/language-provider';
import {
  SettingsFootnote,
  SettingsLinkRow,
  SettingsRowSeparator,
  SettingsScreenShell,
  SettingsSection,
} from '@/features/settings/settings-ui';
import { apiClient } from '@/lib/api';
import { t } from '@/lib/i18n';
import { platformHostname } from '@/lib/links';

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
          <View style={styles.statePad}>
            <NativeLoadingState label={t('common.loading', 'Chargement...')} />
          </View>
        ) : isError ? (
          <View style={styles.statePad}>
            <NativeErrorState
              message={t('legal.error', 'Impossible de charger les documents légaux')}
              onRetry={() => void refetch()}
              retryLabel={t('common.retry', 'Réessayer')}
            />
          </View>
        ) : documents.length === 0 ? (
          <View style={styles.statePad}>
            <NativeEmptyState message={t('legal.empty', 'Aucun document publié pour le moment.')} />
          </View>
        ) : (
          documents.map((doc, index) => (
            <View key={doc.id}>
              {index > 0 ? <SettingsRowSeparator /> : null}
              <SettingsLinkRow
                icon={FileText}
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
          icon={LifeBuoy}
          label={t('legal.support', 'Support & recours')}
          description={t('legal.support_desc', 'Aide, contact et procédure de recours')}
          onPress={() => router.push('/support' as Href)}
        />
        <SettingsRowSeparator />
        <SettingsLinkRow
          icon={Scale}
          label={t('settings.appeals', 'Recours de modération')}
          description={t('settings.appeals_desc', 'Contester une mesure et suivre vos dossiers')}
          onPress={() => router.push('/settings/appeals')}
        />
        <SettingsRowSeparator />
        <SettingsLinkRow
          icon={Activity}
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

const styles = StyleSheet.create({
  statePad: {
    padding: 16,
  },
});

// =====================================================================
// 🩺 Route /service-status — État du service (sonde /healthz)
// =====================================================================

import { useQuery } from '@tanstack/react-query';
import * as WebBrowser from 'expo-web-browser';
import { Activity } from 'lucide-react-native';
import { StyleSheet } from 'react-native';

import { getLandingAppUrl } from '@qoe/config/legal';
import { checkApiStatus, STATUS_PATH } from '@qoe/config/service-status';

import { NativeBadge, NativeButton, NativeCard, NativeText } from '@/components/ui';
import {
  SettingsFootnote,
  SettingsLinkRow,
  SettingsScreenShell,
  SettingsSection,
} from '@/features/settings/settings-ui';
import { getApiBaseUrl } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';
import { platformHostname } from '@/lib/links';

export default function StatusRoute() {
  const host = platformHostname();

  const { data, isPending, isFetching, refetch } = useQuery({
    queryKey: ['service-status'],
    queryFn: async () => {
      return checkApiStatus({
        apiUrl: getApiBaseUrl(),
        timeoutMs: 4000,
        fetchImpl: fetch,
      });
    },
    refetchInterval: 60_000,
  });

  const status = data ?? 'unavailable';
  const label =
    status === 'operational'
      ? t('status.operational', 'Tous les services fonctionnent')
      : status === 'degraded'
        ? t('status.degraded', 'Service dégradé')
        : t('status.unavailable', 'Service injoignable');
  const tone = status === 'operational' ? 'success' : status === 'degraded' ? 'warning' : 'danger';

  return (
    <SettingsScreenShell
      title={t('status.title', 'État du service')}
      subtitle={t('status.subtitle', 'API, lecture, publication')}
    >
      <SettingsSection>
        <NativeCard variant="outlined" padding="lg" style={styles.card}>
          <NativeBadge label={label} tone={tone} size="md" />
          <NativeText variant="footnote" tone="secondary">
            {t(
              'status.detail',
              'Vérification directe de /healthz depuis cet appareil. Dernier contrôle mis à jour automatiquement.'
            )}
          </NativeText>
          <NativeButton
            label={t('status.refresh', 'Vérifier maintenant')}
            onPress={() => {
              playHaptic('Light');
              void refetch();
            }}
            loading={isPending || isFetching}
            variant="outline"
            size="sm"
            style={styles.refreshBtn}
          />
        </NativeCard>
      </SettingsSection>

      <SettingsSection title={t('legal.section_help', 'Aide & statut')}>
        <SettingsLinkRow
          icon={Activity}
          label={t('legal.status_web', 'Page de statut publique')}
          description={t('legal.status_web_desc', 'État des services, incidents, maintenance')}
          onPress={() =>
            void WebBrowser.openBrowserAsync(`${getLandingAppUrl(host)}${STATUS_PATH}`)
          }
        />
      </SettingsSection>

      <SettingsFootnote>
        {t(
          'status.footnote',
          'La page publique donne aussi l’historique des incidents et les maintenances prévues.'
        )}
      </SettingsFootnote>
    </SettingsScreenShell>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 12,
  },
  refreshBtn: {
    alignSelf: 'flex-start',
  },
});

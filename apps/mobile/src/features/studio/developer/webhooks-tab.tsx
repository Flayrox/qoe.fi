import type { StudioWebhook } from '@qoe/sdk/mobile';
import { Activity, Ellipsis, Send, Trash2, Webhook } from 'lucide-react-native';
import { View } from 'react-native';

import {
  NativeBadge,
  NativeButton,
  NativeDropdownMenu,
  NativeEmptyState,
  NativeErrorState,
  NativeLoadingState,
  NativeText,
  NativeToggleRow,
  useNativeTheme,
  type NativeMenuAction,
} from '@/components/ui';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

import { formatStudioDateTime } from '../studio-format';

import { deliveryStatusTone, webhookEventLabel } from './developer-helpers';
import { styles } from './developer-styles';

type DeveloperWebhooksTabProps = {
  publisherId: string | null;
  workspaceName?: string | null;
  webhooks: StudioWebhook[];
  isPending: boolean;
  isError: boolean;
  busyId: string | null;
  onRetry: () => void;
  onCreate: () => void;
  onToggle: (webhook: StudioWebhook) => void;
  onTest: (webhook: StudioWebhook) => void;
  onOpenDeliveries: (webhook: StudioWebhook) => void;
  onDelete: (webhook: StudioWebhook) => void;
};

export function DeveloperWebhooksTab({
  publisherId,
  workspaceName,
  webhooks,
  isPending,
  isError,
  busyId,
  onRetry,
  onCreate,
  onToggle,
  onTest,
  onOpenDeliveries,
  onDelete,
}: DeveloperWebhooksTabProps) {
  const { palette } = useNativeTheme();

  return (
    <View style={styles.section}>
      <View
        style={[
          styles.infoBanner,
          { backgroundColor: palette.creatorSurface, borderColor: palette.creatorBorder },
        ]}
      >
        <Webhook size={16} color={palette.primary} strokeWidth={2} />
        <NativeText variant="footnote" tone="secondary" style={styles.flex}>
          {t(
            'studio.dev_webhooks_hint',
            'Recevez des requêtes signées HMAC-SHA256 pour la publication active ({name}).',
            { name: workspaceName || t('studio.workspace_default', 'Ma publication') }
          )}
        </NativeText>
      </View>

      {!publisherId ? (
        <NativeEmptyState
          icon={<Webhook size={28} color={palette.textSecondary} strokeWidth={1.85} />}
          title={t('studio.dev_no_workspace_title', 'Aucune publication')}
          message={t(
            'studio.dev_webhook_need_workspace',
            'Sélectionnez une publication pour gérer ses webhooks.'
          )}
        />
      ) : isPending ? (
        <NativeLoadingState label={t('studio.dev_webhooks_loading', 'Chargement des webhooks…')} />
      ) : isError ? (
        <NativeErrorState
          message={t('studio.dev_webhooks_error', 'Impossible de charger les webhooks.')}
          onRetry={onRetry}
          retryLabel={t('common.retry', 'Réessayer')}
        />
      ) : webhooks.length === 0 ? (
        <NativeEmptyState
          icon={<Webhook size={28} color={palette.textSecondary} strokeWidth={1.85} />}
          title={t('studio.dev_webhooks_empty_title', 'Aucun webhook')}
          message={t(
            'studio.dev_webhooks_empty_message',
            'Notifiez vos outils externes à chaque publication ou nouvel abonné.'
          )}
          action={{
            label: t('studio.dev_new_webhook', 'Nouveau webhook'),
            onPress: onCreate,
          }}
        />
      ) : (
        <View style={styles.cardList}>
          {webhooks.map((webhook) => {
            const actions: NativeMenuAction[] = [
              {
                id: 'test',
                title: t('studio.dev_webhook_test', 'Tester'),
                icon: Send,
              },
              {
                id: 'deliveries',
                title: t('studio.dev_webhook_deliveries', 'Historique des livraisons'),
                icon: Activity,
              },
              {
                id: 'delete',
                title: t('common.delete', 'Supprimer'),
                icon: Trash2,
                destructive: true,
              },
            ];
            const last = webhook.lastDelivery;
            return (
              <View
                key={webhook.id}
                style={[
                  styles.card,
                  { backgroundColor: palette.card, borderColor: palette.border },
                  busyId === webhook.id ? styles.busyOpacity : null,
                ]}
              >
                <View style={styles.cardHeader}>
                  <View style={styles.cardTitleWrap}>
                    <View style={styles.titleWithBadge}>
                      <NativeText variant="bodyStrong" numberOfLines={1} style={styles.flexShrink}>
                        {webhook.name}
                      </NativeText>
                      <NativeBadge
                        label={
                          webhook.active
                            ? t('studio.dev_active', 'Actif')
                            : t('studio.dev_paused', 'En pause')
                        }
                        tone={webhook.active ? 'success' : 'neutral'}
                      />
                    </View>
                    <NativeText
                      variant="caption"
                      tone="secondary"
                      numberOfLines={1}
                      style={[styles.mono, { color: palette.textSecondary }]}
                    >
                      {webhook.url}
                    </NativeText>
                  </View>
                </View>

                <NativeToggleRow
                  label={t('studio.dev_webhook_toggle_label', 'Livraisons actives')}
                  value={webhook.active}
                  disabled={busyId === webhook.id}
                  onValueChange={() => onToggle(webhook)}
                  style={[styles.webhookToggleRow, { backgroundColor: palette.surfaceElevated }]}
                />

                <View style={styles.badgesRow}>
                  {webhook.events.map((event) => (
                    <NativeBadge key={event} label={webhookEventLabel(event)} tone="neutral" />
                  ))}
                </View>

                {last ? (
                  <View style={styles.metaRow}>
                    <NativeBadge
                      label={last.httpStatus !== null ? `HTTP ${last.httpStatus}` : last.status}
                      tone={deliveryStatusTone(last.status, last.httpStatus)}
                    />
                    <NativeText variant="caption" tone="tertiary" tabularNums style={styles.flex}>
                      {`${webhookEventLabel(last.event)} · ${formatStudioDateTime(last.createdAt)}`}
                    </NativeText>
                  </View>
                ) : (
                  <NativeText variant="caption" tone="tertiary">
                    {t('studio.dev_webhook_no_delivery', 'Aucune livraison enregistrée.')}
                  </NativeText>
                )}

                <View style={[styles.webhookFooter, { borderTopColor: palette.border }]}>
                  <NativeButton
                    label={t('studio.dev_webhook_test', 'Tester')}
                    size="sm"
                    variant="outline"
                    icon={<Send size={14} color={palette.text} strokeWidth={2} />}
                    disabled={busyId === webhook.id}
                    onPress={() => onTest(webhook)}
                  />
                  <NativeButton
                    label={t('studio.dev_webhook_logs_short', 'Livraisons')}
                    size="sm"
                    variant="ghost"
                    icon={<Activity size={14} color={palette.textSecondary} strokeWidth={2} />}
                    onPress={() => {
                      playHaptic('Light');
                      onOpenDeliveries(webhook);
                    }}
                  />
                  <View style={styles.flex} />
                  <NativeDropdownMenu
                    title={webhook.name}
                    actions={actions}
                    onSelect={(actionId) => {
                      if (actionId === 'test') onTest(webhook);
                      if (actionId === 'deliveries') onOpenDeliveries(webhook);
                      if (actionId === 'delete') onDelete(webhook);
                    }}
                  >
                    <View
                      style={[styles.moreButton, { backgroundColor: palette.surfaceElevated }]}
                      accessibilityRole="button"
                      accessibilityLabel={t('studio.dev_webhook_actions', 'Actions du webhook')}
                    >
                      <Ellipsis size={18} color={palette.textSecondary} strokeWidth={2} />
                    </View>
                  </NativeDropdownMenu>
                </View>
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

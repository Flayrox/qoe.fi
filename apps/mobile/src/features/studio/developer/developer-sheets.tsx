import type { StudioWebhook, StudioWebhookDelivery } from '@qoe/sdk/mobile';
import { Activity, Check, Copy, ShieldAlert } from 'lucide-react-native';
import { ScrollView, View } from 'react-native';

import {
  NativeBadge,
  NativeButton,
  NativeEmptyState,
  NativeErrorState,
  NativeFilterChip,
  NativeInlineMessage,
  NativeLoadingState,
  NativeSheet,
  NativeText,
  NativeTextField,
  useNativeTheme,
} from '@/components/ui';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

import { formatStudioDateTime } from '../studio-format';

import {
  API_KEY_SCOPES,
  OAUTH_SCOPES,
  WEBHOOK_EVENTS,
  deliveryStatusTone,
  scopeLabel,
  toggleString,
  webhookEventLabel,
  type SecretRevealState,
} from './developer-helpers';
import { styles } from './developer-styles';

export function DeveloperCreateKeySheet({
  visible,
  bottomInset,
  keyName,
  keyScopes,
  submitting,
  error,
  onChangeName,
  onChangeScopes,
  onSubmit,
  onClose,
}: {
  visible: boolean;
  bottomInset: number;
  keyName: string;
  keyScopes: string[];
  submitting: boolean;
  error: string | null;
  onChangeName: (value: string) => void;
  onChangeScopes: (updater: (prev: string[]) => string[]) => void;
  onSubmit: () => void;
  onClose: () => void;
}) {
  return (
    <NativeSheet
      visible={visible}
      onClose={() => {
        if (!submitting) onClose();
      }}
      title={t('studio.dev_new_key', 'Nouvelle clé API')}
      subtitle={t('studio.dev_key_sheet_subtitle', 'Nommez la clé et choisissez ses droits')}
      bottomInset={bottomInset}
      cancelLabel={t('common.cancel', 'Annuler')}
      closeAccessibilityLabel={t('common.close', 'Fermer')}
    >
      <View style={styles.sheetForm}>
        <NativeTextField
          label={t('studio.dev_key_name_label', 'Nom de la clé')}
          value={keyName}
          onChangeText={onChangeName}
          placeholder={t('studio.dev_key_name_placeholder', 'Ex. Automatisation newsletter')}
          autoFocus
          maxLength={80}
        />
        <View style={styles.fieldGroup}>
          <NativeText variant="footnoteStrong" tone="secondary">
            {t('studio.dev_scopes_label', 'Permissions (scopes)')}
          </NativeText>
          <View style={styles.chipsWrap}>
            {API_KEY_SCOPES.map((scope) => (
              <NativeFilterChip
                key={scope.value}
                label={scopeLabel(scope.value)}
                selected={keyScopes.includes(scope.value)}
                tone="brand"
                onPress={() => {
                  playHaptic('Selection');
                  onChangeScopes((prev) => toggleString(prev, scope.value));
                }}
              />
            ))}
          </View>
          <NativeText variant="caption" tone="tertiary">
            {t(
              'studio.dev_key_scopes_hint',
              'Sans sélection, la clé hérite de tous les droits API accordés à votre compte.'
            )}
          </NativeText>
        </View>
        {error ? <NativeInlineMessage message={error} tone="danger" /> : null}
        <NativeButton
          label={t('studio.dev_create_key_cta', 'Générer la clé')}
          variant="primary"
          loading={submitting}
          disabled={submitting}
          onPress={onSubmit}
          fullWidth
        />
      </View>
    </NativeSheet>
  );
}

export function DeveloperCreateWebhookSheet({
  visible,
  workspaceName,
  bottomInset,
  webhookName,
  webhookUrl,
  webhookEvents,
  submitting,
  error,
  onChangeName,
  onChangeUrl,
  onChangeEvents,
  onSubmit,
  onClose,
}: {
  visible: boolean;
  workspaceName?: string | null;
  bottomInset: number;
  webhookName: string;
  webhookUrl: string;
  webhookEvents: string[];
  submitting: boolean;
  error: string | null;
  onChangeName: (value: string) => void;
  onChangeUrl: (value: string) => void;
  onChangeEvents: (updater: (prev: string[]) => string[]) => void;
  onSubmit: () => void;
  onClose: () => void;
}) {
  return (
    <NativeSheet
      visible={visible}
      onClose={() => {
        if (!submitting) onClose();
      }}
      title={t('studio.dev_new_webhook', 'Nouveau webhook')}
      subtitle={workspaceName || undefined}
      bottomInset={bottomInset}
      cancelLabel={t('common.cancel', 'Annuler')}
      closeAccessibilityLabel={t('common.close', 'Fermer')}
    >
      <View style={styles.sheetForm}>
        <NativeTextField
          label={t('studio.dev_webhook_name_label', 'Nom')}
          value={webhookName}
          onChangeText={onChangeName}
          placeholder={t('studio.dev_webhook_name_placeholder', 'Ex. Déploiement site')}
          maxLength={80}
        />
        <NativeTextField
          label={t('studio.dev_webhook_url_label', 'URL de destination')}
          value={webhookUrl}
          onChangeText={onChangeUrl}
          placeholder="https://example.com/webhooks/qoe"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
        />
        <View style={styles.fieldGroup}>
          <NativeText variant="footnoteStrong" tone="secondary">
            {t('studio.dev_webhook_events_label', 'Événements')}
          </NativeText>
          <View style={styles.chipsWrap}>
            {WEBHOOK_EVENTS.map((event) => (
              <NativeFilterChip
                key={event.value}
                label={webhookEventLabel(event.value)}
                selected={webhookEvents.includes(event.value)}
                tone="brand"
                onPress={() => {
                  playHaptic('Selection');
                  onChangeEvents((prev) => toggleString(prev, event.value));
                }}
              />
            ))}
          </View>
        </View>
        {error ? <NativeInlineMessage message={error} tone="danger" /> : null}
        <NativeButton
          label={t('studio.dev_create_webhook_cta', 'Ajouter le webhook')}
          variant="primary"
          loading={submitting}
          disabled={submitting}
          onPress={onSubmit}
          fullWidth
        />
      </View>
    </NativeSheet>
  );
}

export function DeveloperDeliveriesSheet({
  webhook,
  deliveries,
  isPending,
  isError,
  bottomInset,
  onRetry,
  onClose,
}: {
  webhook: StudioWebhook | null;
  deliveries: StudioWebhookDelivery[];
  isPending: boolean;
  isError: boolean;
  bottomInset: number;
  onRetry: () => void;
  onClose: () => void;
}) {
  const { palette } = useNativeTheme();

  return (
    <NativeSheet
      visible={Boolean(webhook)}
      onClose={onClose}
      title={t('studio.dev_webhook_deliveries', 'Historique des livraisons')}
      subtitle={webhook?.name}
      bottomInset={bottomInset}
      cancelLabel={t('common.close', 'Fermer')}
      closeAccessibilityLabel={t('common.close', 'Fermer')}
      showCancel
    >
      {isPending ? (
        <NativeLoadingState
          label={t('studio.dev_deliveries_loading', 'Chargement des livraisons…')}
        />
      ) : isError ? (
        <NativeErrorState
          message={t('studio.dev_deliveries_error', 'Impossible de charger les livraisons.')}
          onRetry={onRetry}
          retryLabel={t('common.retry', 'Réessayer')}
        />
      ) : deliveries.length === 0 ? (
        <NativeEmptyState
          compact
          icon={<Activity size={24} color={palette.textSecondary} strokeWidth={1.85} />}
          title={t('studio.dev_deliveries_empty_title', 'Aucune livraison')}
          message={t(
            'studio.dev_deliveries_empty_message',
            'Envoyez un événement de test pour vérifier votre point de terminaison.'
          )}
        />
      ) : (
        <ScrollView style={styles.deliveriesScroll} showsVerticalScrollIndicator={false}>
          <View style={styles.cardList}>
            {deliveries.map((delivery) => (
              <View
                key={delivery.id}
                style={[
                  styles.deliveryCard,
                  { backgroundColor: palette.card, borderColor: palette.border },
                ]}
              >
                <View style={styles.metaRow}>
                  <NativeBadge
                    label={
                      delivery.httpStatus !== null ? `HTTP ${delivery.httpStatus}` : delivery.status
                    }
                    tone={deliveryStatusTone(delivery.status, delivery.httpStatus)}
                  />
                  <NativeText variant="footnoteStrong" numberOfLines={1} style={styles.flex}>
                    {webhookEventLabel(delivery.event)}
                  </NativeText>
                </View>
                <View style={styles.metaRow}>
                  <NativeText variant="caption" tone="tertiary" tabularNums>
                    {formatStudioDateTime(delivery.createdAt)}
                  </NativeText>
                  {typeof delivery.attempts === 'number' && delivery.attempts > 0 ? (
                    <NativeText variant="caption" tone="tertiary" tabularNums>
                      {t('studio.dev_delivery_attempts', '{count} essai(s)', {
                        count: delivery.attempts,
                      })}
                    </NativeText>
                  ) : null}
                </View>
                {delivery.responseBody ? (
                  <NativeText
                    variant="caption"
                    tone="secondary"
                    numberOfLines={3}
                    style={[styles.mono, { color: palette.textSecondary }]}
                  >
                    {delivery.responseBody}
                  </NativeText>
                ) : null}
              </View>
            ))}
          </View>
        </ScrollView>
      )}
    </NativeSheet>
  );
}

export function DeveloperCreateOAuthSheet({
  visible,
  bottomInset,
  name,
  description,
  homepageUrl,
  redirectUris,
  clientType,
  scopes,
  submitting,
  error,
  onChangeName,
  onChangeDescription,
  onChangeHomepageUrl,
  onChangeRedirectUris,
  onChangeClientType,
  onChangeScopes,
  onSubmit,
  onClose,
}: {
  visible: boolean;
  bottomInset: number;
  name: string;
  description: string;
  homepageUrl: string;
  redirectUris: string;
  clientType: 'CONFIDENTIAL' | 'PUBLIC';
  scopes: string[];
  submitting: boolean;
  error: string | null;
  onChangeName: (value: string) => void;
  onChangeDescription: (value: string) => void;
  onChangeHomepageUrl: (value: string) => void;
  onChangeRedirectUris: (value: string) => void;
  onChangeClientType: (value: 'CONFIDENTIAL' | 'PUBLIC') => void;
  onChangeScopes: (updater: (prev: string[]) => string[]) => void;
  onSubmit: () => void;
  onClose: () => void;
}) {
  return (
    <NativeSheet
      visible={visible}
      onClose={() => {
        if (!submitting) onClose();
      }}
      title={t('studio.dev_new_oauth', 'Nouvelle application OAuth')}
      subtitle={t('studio.dev_oauth_sheet_subtitle', 'Client OAuth 2.1 / OpenID Connect')}
      bottomInset={bottomInset}
      cancelLabel={t('common.cancel', 'Annuler')}
      closeAccessibilityLabel={t('common.close', 'Fermer')}
    >
      <View style={styles.sheetForm}>
        <NativeTextField
          label={t('studio.dev_oauth_name_label', 'Nom de l’application')}
          value={name}
          onChangeText={onChangeName}
          placeholder={t('studio.dev_oauth_name_placeholder', 'Ex. Lecteur partenaire')}
          maxLength={80}
        />
        <NativeTextField
          label={t('studio.dev_oauth_description_label', 'Description (optionnel)')}
          value={description}
          onChangeText={onChangeDescription}
          placeholder={t(
            'studio.dev_oauth_description_placeholder',
            'Usage prévu de l’intégration'
          )}
        />
        <NativeTextField
          label={t('studio.dev_oauth_homepage_label', 'Site web (optionnel)')}
          value={homepageUrl}
          onChangeText={onChangeHomepageUrl}
          placeholder="https://example.com"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
        />
        <NativeTextField
          label={t('studio.dev_oauth_redirects_label', 'URIs de redirection (1 par ligne)')}
          value={redirectUris}
          onChangeText={onChangeRedirectUris}
          placeholder="https://example.com/callback"
          autoCapitalize="none"
          autoCorrect={false}
          multiline
          numberOfLines={3}
        />
        <View style={styles.fieldGroup}>
          <NativeText variant="footnoteStrong" tone="secondary">
            {t('studio.dev_oauth_type_label', 'Type de client')}
          </NativeText>
          <View style={styles.chipsWrap}>
            <NativeFilterChip
              label={t('studio.dev_oauth_confidential', 'Confidentielle')}
              selected={clientType === 'CONFIDENTIAL'}
              tone="monochrome"
              onPress={() => {
                playHaptic('Selection');
                onChangeClientType('CONFIDENTIAL');
              }}
            />
            <NativeFilterChip
              label={t('studio.dev_oauth_public', 'Publique')}
              selected={clientType === 'PUBLIC'}
              tone="monochrome"
              onPress={() => {
                playHaptic('Selection');
                onChangeClientType('PUBLIC');
              }}
            />
          </View>
        </View>
        <View style={styles.fieldGroup}>
          <NativeText variant="footnoteStrong" tone="secondary">
            {t('studio.dev_scopes_label', 'Permissions (scopes)')}
          </NativeText>
          <View style={styles.chipsWrap}>
            {OAUTH_SCOPES.map((scope) => (
              <NativeFilterChip
                key={scope.value}
                label={scope.label}
                selected={scopes.includes(scope.value)}
                tone="brand"
                onPress={() => {
                  playHaptic('Selection');
                  onChangeScopes((prev) => toggleString(prev, scope.value));
                }}
              />
            ))}
          </View>
        </View>
        {error ? <NativeInlineMessage message={error} tone="danger" /> : null}
        <NativeButton
          label={t('studio.dev_create_oauth_cta', 'Créer l’application')}
          variant="primary"
          loading={submitting}
          disabled={submitting}
          onPress={onSubmit}
          fullWidth
        />
      </View>
    </NativeSheet>
  );
}

export function DeveloperSecretRevealSheet({
  secretReveal,
  copiedKey,
  bottomInset,
  onCopy,
  onClose,
}: {
  secretReveal: SecretRevealState | null;
  copiedKey: string | null;
  bottomInset: number;
  onCopy: (value: string, keyId: string) => void;
  onClose: () => void;
}) {
  const { palette } = useNativeTheme();

  return (
    <NativeSheet
      visible={Boolean(secretReveal)}
      onClose={onClose}
      title={secretReveal?.title}
      subtitle={secretReveal?.subtitle}
      bottomInset={bottomInset}
      cancelLabel={t('studio.dev_secret_done', 'J’ai copié le secret')}
      closeAccessibilityLabel={t('common.close', 'Fermer')}
      showCancel
    >
      {secretReveal ? (
        <View style={styles.sheetForm}>
          <View
            style={[
              styles.warningBox,
              { backgroundColor: palette.creatorSurface, borderColor: palette.creatorBorder },
            ]}
          >
            <ShieldAlert size={18} color={palette.primary} strokeWidth={2} />
            <NativeText variant="footnote" tone="default" style={styles.flex}>
              {secretReveal.warning}
            </NativeText>
          </View>

          {secretReveal.entries.map((entry, idx) => {
            const keyId = `reveal-${idx}`;
            const isCopied = copiedKey === keyId;
            return (
              <View key={keyId} style={styles.fieldGroup}>
                <NativeText variant="footnoteStrong" tone="secondary">
                  {entry.label}
                </NativeText>
                <View
                  style={[
                    styles.secretBox,
                    {
                      backgroundColor: palette.surfaceElevated,
                      borderColor: palette.borderStrong,
                    },
                  ]}
                >
                  <NativeText
                    variant="footnote"
                    selectable
                    style={[styles.mono, styles.flex, { color: palette.text }]}
                  >
                    {entry.value}
                  </NativeText>
                </View>
                <NativeButton
                  label={
                    isCopied
                      ? t('studio.dev_copied_short', 'Copié')
                      : t('studio.dev_copy', 'Copier')
                  }
                  variant={isCopied ? 'secondary' : 'primary'}
                  size="sm"
                  icon={
                    isCopied ? (
                      <Check size={15} color={palette.success} strokeWidth={2.3} />
                    ) : (
                      <Copy size={15} color={palette.onPrimary} strokeWidth={2} />
                    )
                  }
                  onPress={() => onCopy(entry.value, keyId)}
                />
              </View>
            );
          })}
        </View>
      ) : null}
    </NativeSheet>
  );
}

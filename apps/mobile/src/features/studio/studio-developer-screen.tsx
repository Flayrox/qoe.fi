// =====================================================================
// 🔑 StudioDeveloperScreen — Clés API, Webhooks & Applications OAuth
// =====================================================================
// Facette Créateur unifiée (zéro indigo) :
//   - Clés API personnelles : GET/POST /v1/settings/api-keys, rotate, revoke
//   - Webhooks de publication : GET/POST/DELETE/toggle/test/deliveries
//   - Applications OAuth 2.1 : GET/POST/rotate-secret/DELETE /v1/oauth/clients
// Les secrets ne sont affichés qu'une seule fois dans une `NativeSheet`
// dédiée avec bouton Copier (`expo-clipboard`).
// =====================================================================

import type { PersonalApiKey, StudioOAuthClient, StudioWebhook } from '@qoe/sdk/mobile';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { AppWindow, KeyRound, Plus, Webhook } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Alert } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { StudioScreenShell } from './studio-shell';
import { LiquidElasticButton } from '@/components/liquid-tab-bar/LiquidElasticButton';
import {
  NativeEmptyState,
  NativeLoadingState,
  NativeStickyTabs,
  Toast,
  useNativeTheme,
  type NativeStickyTabItem,
} from '@/components/ui';
import { useStudioWorkspace } from '@/features/studio/studio-context';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

import { DeveloperApiKeysTab } from './developer/api-keys-tab';
import { type DeveloperTab, type SecretRevealState } from './developer/developer-helpers';
import {
  DeveloperCreateKeySheet,
  DeveloperCreateOAuthSheet,
  DeveloperCreateWebhookSheet,
  DeveloperDeliveriesSheet,
  DeveloperSecretRevealSheet,
} from './developer/developer-sheets';
import { styles } from './developer/developer-styles';
import { DeveloperOAuthTab } from './developer/oauth-tab';
import { DeveloperWebhooksTab } from './developer/webhooks-tab';

export function StudioDeveloperScreen() {
  const { palette } = useNativeTheme();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const {
    publisherId,
    selectedWorkspace,
    isCreator,
    isLoading: workspaceLoading,
    refetch: refetchWorkspace,
  } = useStudioWorkspace();

  const [tab, setTab] = useState<DeveloperTab>('keys');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [secretReveal, setSecretReveal] = useState<SecretRevealState | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // ── Création clé API ──────────────────────────────────────────────
  const [keySheetOpen, setKeySheetOpen] = useState(false);
  const [keyName, setKeyName] = useState('');
  const [keyScopes, setKeyScopes] = useState<string[]>(['READ']);
  const [keySubmitting, setKeySubmitting] = useState(false);
  const [keyError, setKeyError] = useState<string | null>(null);

  // ── Création webhook ──────────────────────────────────────────────
  const [webhookSheetOpen, setWebhookSheetOpen] = useState(false);
  const [webhookName, setWebhookName] = useState('');
  const [webhookUrl, setWebhookUrl] = useState('');
  const [webhookEvents, setWebhookEvents] = useState<string[]>(['article.published']);
  const [webhookSubmitting, setWebhookSubmitting] = useState(false);
  const [webhookError, setWebhookError] = useState<string | null>(null);

  // ── Historique des livraisons webhook ─────────────────────────────
  const [deliveriesWebhook, setDeliveriesWebhook] = useState<StudioWebhook | null>(null);

  // ── Création app OAuth ────────────────────────────────────────────
  const [oauthSheetOpen, setOauthSheetOpen] = useState(false);
  const [oauthName, setOauthName] = useState('');
  const [oauthDescription, setOauthDescription] = useState('');
  const [oauthHomepageUrl, setOauthHomepageUrl] = useState('');
  const [oauthRedirectUris, setOauthRedirectUris] = useState('');
  const [oauthClientType, setOauthClientType] = useState<'CONFIDENTIAL' | 'PUBLIC'>('CONFIDENTIAL');
  const [oauthScopes, setOauthScopes] = useState<string[]>(['openid', 'profile', 'email']);
  const [oauthSubmitting, setOauthSubmitting] = useState(false);
  const [oauthError, setOauthError] = useState<string | null>(null);

  // ── Requêtes API ──────────────────────────────────────────────────
  const keysQuery = useQuery({
    queryKey: ['studio', 'developer', 'api-keys'],
    enabled: isCreator,
    queryFn: async () => {
      const res = await apiClient.listApiKeys();
      if (!res.ok) throw new Error(res.error);
      return res.data?.keys ?? [];
    },
  });

  const webhooksQuery = useQuery({
    queryKey: ['studio', 'developer', 'webhooks', publisherId],
    enabled: isCreator && Boolean(publisherId),
    queryFn: async () => {
      const res = await apiClient.listWebhooks(publisherId!);
      if (!res.ok) throw new Error(res.error);
      return Array.isArray(res.data) ? res.data : [];
    },
  });

  const oauthQuery = useQuery({
    queryKey: ['studio', 'developer', 'oauth', publisherId ?? 'personal'],
    enabled: isCreator,
    queryFn: async () => {
      const res = await apiClient.listOAuthClients(publisherId ?? undefined);
      if (!res.ok) throw new Error(res.error);
      return res.data?.clients ?? [];
    },
  });

  const deliveriesQuery = useQuery({
    queryKey: ['studio', 'developer', 'webhook-deliveries', deliveriesWebhook?.id, publisherId],
    enabled: Boolean(deliveriesWebhook && publisherId),
    queryFn: async () => {
      const res = await apiClient.listWebhookDeliveries(deliveriesWebhook!.id, publisherId!, {
        limit: 25,
      });
      if (!res.ok) throw new Error(res.error);
      return Array.isArray(res.data) ? res.data : [];
    },
  });

  const apiKeys = keysQuery.data ?? [];
  const webhooks = webhooksQuery.data ?? [];
  const oauthClients = oauthQuery.data ?? [];

  const tabs = useMemo<NativeStickyTabItem<DeveloperTab>[]>(
    () => [
      {
        key: 'keys',
        label: t('studio.dev_tab_keys', 'Clés API'),
        icon: (
          <KeyRound
            size={15}
            color={tab === 'keys' ? palette.primary : palette.textSecondary}
            strokeWidth={tab === 'keys' ? 2.2 : 1.85}
          />
        ),
        badge: apiKeys.length > 0 ? apiKeys.length : undefined,
      },
      {
        key: 'webhooks',
        label: t('studio.dev_tab_webhooks', 'Webhooks'),
        icon: (
          <Webhook
            size={15}
            color={tab === 'webhooks' ? palette.primary : palette.textSecondary}
            strokeWidth={tab === 'webhooks' ? 2.2 : 1.85}
          />
        ),
        badge: webhooks.length > 0 ? webhooks.length : undefined,
      },
      {
        key: 'oauth',
        label: t('studio.dev_tab_oauth', 'Apps OAuth'),
        icon: (
          <AppWindow
            size={15}
            color={tab === 'oauth' ? palette.primary : palette.textSecondary}
            strokeWidth={tab === 'oauth' ? 2.2 : 1.85}
          />
        ),
        badge: oauthClients.length > 0 ? oauthClients.length : undefined,
      },
    ],
    [
      apiKeys.length,
      oauthClients.length,
      palette.primary,
      palette.textSecondary,
      tab,
      webhooks.length,
    ]
  );

  async function copyValue(value: string, labelKey: string, message?: string) {
    try {
      await Clipboard.setStringAsync(value);
      playHaptic('Success');
      setCopiedKey(labelKey);
      Toast.show(message ?? t('studio.dev_copied', 'Copié dans le presse-papiers.'), 'success');
      setTimeout(() => {
        setCopiedKey((current) => (current === labelKey ? null : current));
      }, 1800);
    } catch {
      playHaptic('Error');
      Toast.show(t('studio.dev_copy_error', 'Impossible de copier cette valeur.'), 'error');
    }
  }

  function openCreateForCurrentTab() {
    playHaptic('Light');
    if (tab === 'keys') {
      setKeyName('');
      setKeyScopes(['READ']);
      setKeyError(null);
      setKeySheetOpen(true);
    } else if (tab === 'webhooks') {
      if (!publisherId) {
        Toast.show(
          t(
            'studio.dev_webhook_need_workspace',
            'Sélectionnez une publication pour créer un webhook.'
          ),
          'error'
        );
        return;
      }
      setWebhookName('');
      setWebhookUrl('');
      setWebhookEvents(['article.published']);
      setWebhookError(null);
      setWebhookSheetOpen(true);
    } else {
      setOauthName('');
      setOauthDescription('');
      setOauthHomepageUrl('');
      setOauthRedirectUris('');
      setOauthClientType('CONFIDENTIAL');
      setOauthScopes(['openid', 'profile', 'email']);
      setOauthError(null);
      setOauthSheetOpen(true);
    }
  }

  // ── Actions Clés API ──────────────────────────────────────────────
  async function submitCreateKey() {
    if (keySubmitting) return;
    const cleanName = keyName.trim();
    if (!cleanName) {
      setKeyError(t('studio.dev_key_name_required', 'Donnez un nom à cette clé API.'));
      return;
    }
    setKeySubmitting(true);
    setKeyError(null);
    try {
      const res = await apiClient.createApiKey({
        name: cleanName,
        scopes: keyScopes.length > 0 ? keyScopes : undefined,
      });
      if (!res.ok) throw new Error(res.error);
      playHaptic('Success');
      setKeySheetOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['studio', 'developer', 'api-keys'] });
      setSecretReveal({
        title: t('studio.dev_key_created_title', 'Clé API créée'),
        subtitle: cleanName,
        entries: [
          { label: t('studio.dev_key_secret_label', 'Clé secrète'), value: res.data.apiKey },
        ],
        warning: t(
          'studio.dev_secret_once_warning',
          'Copiez ce secret maintenant : pour votre sécurité, il ne sera plus jamais affiché.'
        ),
      });
    } catch (err) {
      playHaptic('Error');
      setKeyError(
        err instanceof Error
          ? err.message
          : t('studio.dev_key_create_error', 'Impossible de créer la clé API.')
      );
    } finally {
      setKeySubmitting(false);
    }
  }

  function confirmRotateKey(key: PersonalApiKey) {
    Alert.alert(
      t('studio.dev_key_rotate_title', 'Régénérer la clé ?'),
      t(
        'studio.dev_key_rotate_body',
        'L’ancien secret de « {name} » cessera immédiatement de fonctionner.',
        { name: key.name }
      ),
      [
        { text: t('common.cancel', 'Annuler'), style: 'cancel' },
        {
          text: t('studio.dev_rotate', 'Régénérer'),
          style: 'destructive',
          onPress: () => void runRotateKey(key),
        },
      ]
    );
  }

  async function runRotateKey(key: PersonalApiKey) {
    setBusyId(key.id);
    try {
      const res = await apiClient.rotateApiKey(key.id);
      if (!res.ok) throw new Error(res.error);
      playHaptic('Success');
      await queryClient.invalidateQueries({ queryKey: ['studio', 'developer', 'api-keys'] });
      setSecretReveal({
        title: t('studio.dev_key_rotated_title', 'Nouveau secret généré'),
        subtitle: key.name,
        entries: [
          { label: t('studio.dev_key_secret_label', 'Clé secrète'), value: res.data.apiKey },
        ],
        warning: t(
          'studio.dev_secret_once_warning',
          'Copiez ce secret maintenant : pour votre sécurité, il ne sera plus jamais affiché.'
        ),
      });
    } catch (err) {
      playHaptic('Error');
      Toast.show(
        err instanceof Error
          ? err.message
          : t('studio.dev_key_rotate_error', 'Rotation impossible.'),
        'error'
      );
    } finally {
      setBusyId(null);
    }
  }

  function confirmRevokeKey(key: PersonalApiKey) {
    Alert.alert(
      t('studio.dev_key_revoke_title', 'Révoquer la clé API ?'),
      t(
        'studio.dev_key_revoke_body',
        '« {name} » sera définitivement supprimée et toute intégration liée perdra son accès.',
        { name: key.name }
      ),
      [
        { text: t('common.cancel', 'Annuler'), style: 'cancel' },
        {
          text: t('studio.dev_revoke', 'Révoquer'),
          style: 'destructive',
          onPress: () => void runRevokeKey(key),
        },
      ]
    );
  }

  async function runRevokeKey(key: PersonalApiKey) {
    setBusyId(key.id);
    try {
      const res = await apiClient.revokeApiKey(key.id);
      if (!res.ok) throw new Error(res.error);
      playHaptic('Success');
      Toast.show(t('studio.dev_key_revoked', 'Clé API révoquée.'), 'success');
      await queryClient.invalidateQueries({ queryKey: ['studio', 'developer', 'api-keys'] });
    } catch (err) {
      playHaptic('Error');
      Toast.show(
        err instanceof Error
          ? err.message
          : t('studio.dev_key_revoke_error', 'Impossible de révoquer la clé.'),
        'error'
      );
    } finally {
      setBusyId(null);
    }
  }

  // ── Actions Webhooks ──────────────────────────────────────────────
  async function submitCreateWebhook() {
    if (webhookSubmitting || !publisherId) return;
    const cleanName = webhookName.trim();
    const cleanUrl = webhookUrl.trim();
    if (!cleanName) {
      setWebhookError(t('studio.dev_webhook_name_required', 'Le nom du webhook est requis.'));
      return;
    }
    if (!/^https?:\/\/\S+$/i.test(cleanUrl)) {
      setWebhookError(
        t('studio.dev_webhook_url_invalid', 'Entrez une URL valide commençant par https://.')
      );
      return;
    }
    if (webhookEvents.length === 0) {
      setWebhookError(
        t('studio.dev_webhook_events_required', 'Sélectionnez au moins un événement.')
      );
      return;
    }
    setWebhookSubmitting(true);
    setWebhookError(null);
    try {
      const res = await apiClient.createWebhook({
        publisherId,
        name: cleanName,
        url: cleanUrl,
        events: webhookEvents,
      });
      if (!res.ok) throw new Error(res.error);
      playHaptic('Success');
      setWebhookSheetOpen(false);
      await queryClient.invalidateQueries({
        queryKey: ['studio', 'developer', 'webhooks', publisherId],
      });
      setSecretReveal({
        title: t('studio.dev_webhook_created_title', 'Webhook ajouté'),
        subtitle: cleanName,
        entries: [
          {
            label: t('studio.dev_webhook_secret_label', 'Secret de signature HMAC'),
            value: res.data.secret,
          },
        ],
        warning: t(
          'studio.dev_secret_once_warning',
          'Copiez ce secret maintenant : pour votre sécurité, il ne sera plus jamais affiché.'
        ),
      });
    } catch (err) {
      playHaptic('Error');
      setWebhookError(
        err instanceof Error
          ? err.message
          : t('studio.dev_webhook_create_error', 'Impossible de créer le webhook.')
      );
    } finally {
      setWebhookSubmitting(false);
    }
  }

  async function handleToggleWebhook(webhook: StudioWebhook) {
    if (!publisherId || busyId) return;
    setBusyId(webhook.id);
    try {
      const res = await apiClient.toggleWebhook(webhook.id, publisherId);
      if (!res.ok) throw new Error(res.error);
      playHaptic(res.data.active ? 'ToggleOn' : 'ToggleOff');
      Toast.show(
        res.data.active
          ? t('studio.dev_webhook_enabled', 'Webhook activé.')
          : t('studio.dev_webhook_disabled', 'Webhook mis en pause.'),
        'success'
      );
      await queryClient.invalidateQueries({
        queryKey: ['studio', 'developer', 'webhooks', publisherId],
      });
    } catch (err) {
      playHaptic('Error');
      Toast.show(
        err instanceof Error
          ? err.message
          : t('studio.dev_webhook_toggle_error', 'Mise à jour impossible.'),
        'error'
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleTestWebhook(webhook: StudioWebhook) {
    if (!publisherId || busyId) return;
    setBusyId(webhook.id);
    try {
      const res = await apiClient.testWebhook(webhook.id, publisherId);
      if (!res.ok) throw new Error(res.error);
      if (res.data.success) {
        playHaptic('Success');
        Toast.show(
          t('studio.dev_webhook_test_ok', 'Test réussi (HTTP {status}).', {
            status: res.data.status,
          }),
          'success'
        );
      } else {
        playHaptic('Warning');
        Toast.show(
          t('studio.dev_webhook_test_fail', 'Réponse HTTP {status} : {detail}', {
            status: res.data.status,
            detail:
              (res.data.response || '').slice(0, 80) || t('studio.dev_no_body', 'aucun corps'),
          }),
          'error'
        );
      }
      await queryClient.invalidateQueries({
        queryKey: ['studio', 'developer', 'webhooks', publisherId],
      });
    } catch (err) {
      playHaptic('Error');
      Toast.show(
        err instanceof Error
          ? err.message
          : t('studio.dev_webhook_test_error', 'Impossible de tester ce webhook.'),
        'error'
      );
    } finally {
      setBusyId(null);
    }
  }

  function confirmDeleteWebhook(webhook: StudioWebhook) {
    Alert.alert(
      t('studio.dev_webhook_delete_title', 'Supprimer le webhook ?'),
      t('studio.dev_webhook_delete_body', '« {name} » ne recevra plus d’événements.', {
        name: webhook.name,
      }),
      [
        { text: t('common.cancel', 'Annuler'), style: 'cancel' },
        {
          text: t('common.delete', 'Supprimer'),
          style: 'destructive',
          onPress: () => void runDeleteWebhook(webhook),
        },
      ]
    );
  }

  async function runDeleteWebhook(webhook: StudioWebhook) {
    if (!publisherId) return;
    setBusyId(webhook.id);
    try {
      const res = await apiClient.deleteWebhook(webhook.id, publisherId);
      if (!res.ok) throw new Error(res.error);
      playHaptic('Success');
      Toast.show(t('studio.dev_webhook_deleted', 'Webhook supprimé.'), 'success');
      await queryClient.invalidateQueries({
        queryKey: ['studio', 'developer', 'webhooks', publisherId],
      });
    } catch (err) {
      playHaptic('Error');
      Toast.show(
        err instanceof Error
          ? err.message
          : t('studio.dev_webhook_delete_error', 'Suppression impossible.'),
        'error'
      );
    } finally {
      setBusyId(null);
    }
  }

  // ── Actions Apps OAuth ────────────────────────────────────────────
  async function submitCreateOAuth() {
    if (oauthSubmitting) return;
    const cleanName = oauthName.trim();
    const redirectUris = oauthRedirectUris
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    if (!cleanName) {
      setOauthError(t('studio.dev_oauth_name_required', 'Le nom de l’application est requis.'));
      return;
    }
    if (redirectUris.length === 0) {
      setOauthError(
        t('studio.dev_oauth_redirect_required', 'Ajoutez au moins une URI de redirection.')
      );
      return;
    }
    if (oauthScopes.length === 0) {
      setOauthError(t('studio.dev_oauth_scopes_required', 'Sélectionnez au moins un scope.'));
      return;
    }
    setOauthSubmitting(true);
    setOauthError(null);
    try {
      const res = await apiClient.createOAuthClient({
        name: cleanName,
        description: oauthDescription.trim() || undefined,
        homepageUrl: oauthHomepageUrl.trim() || undefined,
        redirectUris,
        scopes: oauthScopes,
        clientType: oauthClientType,
        publisherId: publisherId ?? undefined,
      });
      if (!res.ok) throw new Error(res.error);
      playHaptic('Success');
      setOauthSheetOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['studio', 'developer', 'oauth'] });
      const entries: { label: string; value: string }[] = [
        { label: t('studio.dev_oauth_client_id', 'Client ID'), value: res.data.clientId },
      ];
      if (res.data.clientSecret) {
        entries.push({
          label: t('studio.dev_oauth_client_secret', 'Client Secret'),
          value: res.data.clientSecret,
        });
      }
      setSecretReveal({
        title: t('studio.dev_oauth_created_title', 'Application OAuth créée'),
        subtitle: cleanName,
        entries,
        warning: res.data.clientSecret
          ? t(
              'studio.dev_secret_once_warning',
              'Copiez ce secret maintenant : pour votre sécurité, il ne sera plus jamais affiché.'
            )
          : t(
              'studio.dev_oauth_public_note',
              'Application publique (PKCE) : aucun secret client n’est requis.'
            ),
      });
    } catch (err) {
      playHaptic('Error');
      setOauthError(
        err instanceof Error
          ? err.message
          : t('studio.dev_oauth_create_error', 'Impossible de créer l’application OAuth.')
      );
    } finally {
      setOauthSubmitting(false);
    }
  }

  function confirmRotateOAuth(client: StudioOAuthClient) {
    Alert.alert(
      t('studio.dev_oauth_rotate_title', 'Régénérer le secret client ?'),
      t(
        'studio.dev_oauth_rotate_body',
        'L’ancien secret de « {name} » sera immédiatement invalidé.',
        { name: client.name }
      ),
      [
        { text: t('common.cancel', 'Annuler'), style: 'cancel' },
        {
          text: t('studio.dev_rotate', 'Régénérer'),
          style: 'destructive',
          onPress: () => void runRotateOAuth(client),
        },
      ]
    );
  }

  async function runRotateOAuth(client: StudioOAuthClient) {
    setBusyId(client.id);
    try {
      const res = await apiClient.rotateOAuthClientSecret(client.id);
      if (!res.ok) throw new Error(res.error);
      playHaptic('Success');
      await queryClient.invalidateQueries({ queryKey: ['studio', 'developer', 'oauth'] });
      setSecretReveal({
        title: t('studio.dev_oauth_rotated_title', 'Secret OAuth régénéré'),
        subtitle: client.name,
        entries: [
          { label: t('studio.dev_oauth_client_id', 'Client ID'), value: client.clientId },
          {
            label: t('studio.dev_oauth_client_secret', 'Client Secret'),
            value: res.data.clientSecret,
          },
        ],
        warning: t(
          'studio.dev_secret_once_warning',
          'Copiez ce secret maintenant : pour votre sécurité, il ne sera plus jamais affiché.'
        ),
      });
    } catch (err) {
      playHaptic('Error');
      Toast.show(
        err instanceof Error
          ? err.message
          : t('studio.dev_oauth_rotate_error', 'Rotation impossible.'),
        'error'
      );
    } finally {
      setBusyId(null);
    }
  }

  function confirmRevokeOAuth(client: StudioOAuthClient) {
    Alert.alert(
      t('studio.dev_oauth_revoke_title', 'Révoquer cette application ?'),
      t('studio.dev_oauth_revoke_body', 'Les jetons liés à « {name} » ne seront plus acceptés.', {
        name: client.name,
      }),
      [
        { text: t('common.cancel', 'Annuler'), style: 'cancel' },
        {
          text: t('studio.dev_revoke', 'Révoquer'),
          style: 'destructive',
          onPress: () => void runRevokeOAuth(client),
        },
      ]
    );
  }

  async function runRevokeOAuth(client: StudioOAuthClient) {
    setBusyId(client.id);
    try {
      const res = await apiClient.revokeOAuthClient(client.id);
      if (!res.ok) throw new Error(res.error);
      playHaptic('Success');
      Toast.show(t('studio.dev_oauth_revoked', 'Application OAuth révoquée.'), 'success');
      await queryClient.invalidateQueries({ queryKey: ['studio', 'developer', 'oauth'] });
    } catch (err) {
      playHaptic('Error');
      Toast.show(
        err instanceof Error
          ? err.message
          : t('studio.dev_oauth_revoke_error', 'Révocation impossible.'),
        'error'
      );
    } finally {
      setBusyId(null);
    }
  }

  // ── Render helpers ────────────────────────────────────────────────
  const headerRight = isCreator ? (
    <LiquidElasticButton
      icon={<Plus size={20} color={palette.text} strokeWidth={2.2} />}
      onPress={openCreateForCurrentTab}
      accessibilityLabel={
        tab === 'keys'
          ? t('studio.dev_new_key', 'Nouvelle clé API')
          : tab === 'webhooks'
            ? t('studio.dev_new_webhook', 'Nouveau webhook')
            : t('studio.dev_new_oauth', 'Nouvelle application OAuth')
      }
      size={42}
    />
  ) : undefined;

  const screen = (body: React.ReactNode) => (
    <StudioScreenShell
      title={t('studio.developer_title', 'Développeur')}
      subtitle={selectedWorkspace?.name || selectedWorkspace?.slug}
      headerRight={headerRight}
      backTo="/studio"
    >
      {body}
    </StudioScreenShell>
  );

  if (workspaceLoading) {
    return screen(<NativeLoadingState label={t('studio.loading', 'Chargement…')} />);
  }

  if (!isCreator) {
    return screen(
      <NativeEmptyState
        icon={<KeyRound size={28} color={palette.textSecondary} strokeWidth={1.85} />}
        title={t('studio.not_creator_title', 'Espace créateur requis')}
        message={t(
          'studio.dev_not_creator_desc',
          'Activez votre espace créateur pour gérer vos clés API, webhooks et apps OAuth.'
        )}
        action={{ label: t('common.retry', 'Réessayer'), onPress: refetchWorkspace }}
      />
    );
  }

  return screen(
    <>
      <NativeStickyTabs
        items={tabs}
        value={tab}
        onChange={(next) => {
          playHaptic('Selection');
          setTab(next);
        }}
        tone="brand"
        style={styles.tabs}
      />

      {tab === 'keys' ? (
        <DeveloperApiKeysTab
          apiKeys={apiKeys}
          isPending={keysQuery.isPending}
          isError={keysQuery.isError}
          busyId={busyId}
          onRetry={() => void keysQuery.refetch()}
          onCreate={openCreateForCurrentTab}
          onRotate={confirmRotateKey}
          onRevoke={confirmRevokeKey}
        />
      ) : null}

      {tab === 'webhooks' ? (
        <DeveloperWebhooksTab
          publisherId={publisherId}
          workspaceName={selectedWorkspace?.name}
          webhooks={webhooks}
          isPending={webhooksQuery.isPending}
          isError={webhooksQuery.isError}
          busyId={busyId}
          onRetry={() => void webhooksQuery.refetch()}
          onCreate={openCreateForCurrentTab}
          onToggle={(webhook) => void handleToggleWebhook(webhook)}
          onTest={(webhook) => void handleTestWebhook(webhook)}
          onOpenDeliveries={setDeliveriesWebhook}
          onDelete={confirmDeleteWebhook}
        />
      ) : null}

      {tab === 'oauth' ? (
        <DeveloperOAuthTab
          oauthClients={oauthClients}
          isPending={oauthQuery.isPending}
          isError={oauthQuery.isError}
          busyId={busyId}
          copiedKey={copiedKey}
          onRetry={() => void oauthQuery.refetch()}
          onCreate={openCreateForCurrentTab}
          onCopy={(value, keyId, toastMessage) => void copyValue(value, keyId, toastMessage)}
          onRotate={confirmRotateOAuth}
          onRevoke={confirmRevokeOAuth}
        />
      ) : null}

      <DeveloperCreateKeySheet
        visible={keySheetOpen}
        bottomInset={insets.bottom}
        keyName={keyName}
        keyScopes={keyScopes}
        submitting={keySubmitting}
        error={keyError}
        onChangeName={setKeyName}
        onChangeScopes={setKeyScopes}
        onSubmit={() => void submitCreateKey()}
        onClose={() => setKeySheetOpen(false)}
      />

      <DeveloperCreateWebhookSheet
        visible={webhookSheetOpen}
        workspaceName={selectedWorkspace?.name}
        bottomInset={insets.bottom}
        webhookName={webhookName}
        webhookUrl={webhookUrl}
        webhookEvents={webhookEvents}
        submitting={webhookSubmitting}
        error={webhookError}
        onChangeName={setWebhookName}
        onChangeUrl={setWebhookUrl}
        onChangeEvents={setWebhookEvents}
        onSubmit={() => void submitCreateWebhook()}
        onClose={() => setWebhookSheetOpen(false)}
      />

      <DeveloperDeliveriesSheet
        webhook={deliveriesWebhook}
        deliveries={deliveriesQuery.data ?? []}
        isPending={deliveriesQuery.isPending}
        isError={deliveriesQuery.isError}
        bottomInset={insets.bottom}
        onRetry={() => void deliveriesQuery.refetch()}
        onClose={() => setDeliveriesWebhook(null)}
      />

      <DeveloperCreateOAuthSheet
        visible={oauthSheetOpen}
        bottomInset={insets.bottom}
        name={oauthName}
        description={oauthDescription}
        homepageUrl={oauthHomepageUrl}
        redirectUris={oauthRedirectUris}
        clientType={oauthClientType}
        scopes={oauthScopes}
        submitting={oauthSubmitting}
        error={oauthError}
        onChangeName={setOauthName}
        onChangeDescription={setOauthDescription}
        onChangeHomepageUrl={setOauthHomepageUrl}
        onChangeRedirectUris={setOauthRedirectUris}
        onChangeClientType={setOauthClientType}
        onChangeScopes={setOauthScopes}
        onSubmit={() => void submitCreateOAuth()}
        onClose={() => setOauthSheetOpen(false)}
      />

      <DeveloperSecretRevealSheet
        secretReveal={secretReveal}
        copiedKey={copiedKey}
        bottomInset={insets.bottom}
        onCopy={(value, keyId) => void copyValue(value, keyId)}
        onClose={() => setSecretReveal(null)}
      />
    </>
  );
}

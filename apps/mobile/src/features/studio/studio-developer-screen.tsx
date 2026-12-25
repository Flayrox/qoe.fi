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

import type {
  PersonalApiKey,
  StudioOAuthClient,
  StudioWebhook,
  StudioWebhookDelivery,
} from '@qoe/sdk/mobile';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import {
  Activity,
  AppWindow,
  Check,
  Copy,
  Ellipsis,
  KeyRound,
  Plus,
  RefreshCw,
  Send,
  ShieldAlert,
  Trash2,
  Webhook,
} from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { formatStudioDateOrDash, formatStudioDateTime } from './studio-format';
import { StudioScreenShell } from './studio-shell';
import { LiquidElasticButton } from '@/components/liquid-tab-bar/LiquidElasticButton';
import {
  NATIVE_RADII,
  NativeBadge,
  NativeButton,
  NativeDropdownMenu,
  NativeEmptyState,
  NativeErrorState,
  NativeFilterChip,
  NativeInlineMessage,
  NativeLoadingState,
  NativeSheet,
  NativeStickyTabs,
  NativeText,
  NativeTextField,
  NativeToggleRow,
  Toast,
  useNativeTheme,
  type NativeMenuAction,
  type NativeStickyTabItem,
} from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useStudioWorkspace } from '@/features/studio/studio-context';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

type DeveloperTab = 'keys' | 'webhooks' | 'oauth';

const API_KEY_SCOPES: readonly { value: string; label: string }[] = [
  { value: 'READ', label: 'Lecture' },
  { value: 'WRITE', label: 'Écriture' },
  { value: 'ANALYTICS', label: 'Analytics' },
];

const WEBHOOK_EVENTS: readonly { value: string; label: string }[] = [
  { value: 'article.published', label: 'Article publié' },
  { value: 'article.updated', label: 'Article modifié' },
  { value: 'article.deleted', label: 'Article supprimé' },
  { value: 'article.scheduled', label: 'Article programmé' },
  { value: 'subscriber.created', label: 'Nouvel abonné' },
];

const OAUTH_SCOPES: readonly { value: string; label: string }[] = [
  { value: 'openid', label: 'openid' },
  { value: 'profile', label: 'profile' },
  { value: 'email', label: 'email' },
  { value: 'media', label: 'media' },
];

const MONO_FONT = Platform.select({
  ios: 'Menlo',
  android: 'monospace',
  default: 'monospace',
});

interface SecretRevealState {
  title: string;
  subtitle: string;
  entries: { label: string; value: string }[];
  warning: string;
}

function toggleString(list: string[], value: string): string[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

function scopeLabel(scope: string): string {
  switch (scope) {
    case 'READ':
      return t('studio.dev_scope_read', 'Lecture');
    case 'WRITE':
      return t('studio.dev_scope_write', 'Écriture');
    case 'ANALYTICS':
      return t('studio.dev_scope_analytics', 'Analytics');
    default:
      return scope;
  }
}

function webhookEventLabel(event: string): string {
  switch (event) {
    case 'article.published':
      return t('studio.dev_event_published', 'Article publié');
    case 'article.updated':
      return t('studio.dev_event_updated', 'Article modifié');
    case 'article.deleted':
      return t('studio.dev_event_deleted', 'Article supprimé');
    case 'article.scheduled':
      return t('studio.dev_event_scheduled', 'Article programmé');
    case 'subscriber.created':
      return t('studio.dev_event_subscriber', 'Nouvel abonné');
    default:
      return event;
  }
}

function deliveryStatusTone(
  status: string,
  httpStatus: number | null
): 'success' | 'warning' | 'danger' | 'neutral' {
  if (httpStatus !== null && httpStatus >= 200 && httpStatus < 300) return 'success';
  if (status === 'SUCCESS' || status === 'DELIVERED') return 'success';
  if (status === 'PENDING' || status === 'RETRYING') return 'warning';
  if (status === 'FAILED' || (httpStatus !== null && httpStatus >= 400)) return 'danger';
  return 'neutral';
}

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
        <View style={styles.section}>
          <View
            style={[
              styles.infoBanner,
              { backgroundColor: palette.creatorSurface, borderColor: palette.creatorBorder },
            ]}
          >
            <KeyRound size={16} color={palette.primary} strokeWidth={2} />
            <NativeText variant="footnote" tone="secondary" style={styles.flex}>
              {t(
                'studio.dev_keys_hint',
                'Les clés API personnelles s’authentifient auprès de l’API Qoe selon les permissions accordées à votre compte.'
              )}
            </NativeText>
          </View>

          {keysQuery.isPending ? (
            <NativeLoadingState label={t('studio.dev_keys_loading', 'Chargement des clés…')} />
          ) : keysQuery.isError ? (
            <NativeErrorState
              message={t('studio.dev_keys_error', 'Impossible de charger vos clés API.')}
              onRetry={() => void keysQuery.refetch()}
              retryLabel={t('common.retry', 'Réessayer')}
            />
          ) : apiKeys.length === 0 ? (
            <NativeEmptyState
              icon={<KeyRound size={28} color={palette.textSecondary} strokeWidth={1.85} />}
              title={t('studio.dev_keys_empty_title', 'Aucune clé API')}
              message={t(
                'studio.dev_keys_empty_message',
                'Créez une clé personnelle pour automatiser vos publications ou lire vos statistiques.'
              )}
              action={{
                label: t('studio.dev_new_key', 'Nouvelle clé API'),
                onPress: openCreateForCurrentTab,
              }}
            />
          ) : (
            <View style={styles.cardList}>
              {apiKeys.map((key) => {
                const actions: NativeMenuAction[] = [
                  {
                    id: 'rotate',
                    title: t('studio.dev_rotate', 'Régénérer'),
                    icon: RefreshCw,
                  },
                  {
                    id: 'revoke',
                    title: t('studio.dev_revoke', 'Révoquer'),
                    icon: Trash2,
                    destructive: true,
                  },
                ];
                return (
                  <View
                    key={key.id}
                    style={[
                      styles.card,
                      { backgroundColor: palette.card, borderColor: palette.border },
                      busyId === key.id ? styles.busyOpacity : null,
                    ]}
                  >
                    <View style={styles.cardHeader}>
                      <View style={styles.cardTitleWrap}>
                        <NativeText variant="bodyStrong" numberOfLines={1}>
                          {key.name}
                        </NativeText>
                        <NativeText
                          variant="caption"
                          tone="secondary"
                          style={[styles.mono, { color: palette.textSecondary }]}
                        >
                          {`${key.keyPrefix}_••••••`}
                        </NativeText>
                      </View>
                      <NativeDropdownMenu
                        title={key.name}
                        actions={actions}
                        onSelect={(actionId) => {
                          if (actionId === 'rotate') confirmRotateKey(key);
                          if (actionId === 'revoke') confirmRevokeKey(key);
                        }}
                      >
                        <View
                          style={[styles.moreButton, { backgroundColor: palette.surfaceElevated }]}
                          accessibilityRole="button"
                          accessibilityLabel={t('studio.dev_key_actions', 'Actions de la clé API')}
                        >
                          <Ellipsis size={18} color={palette.textSecondary} strokeWidth={2} />
                        </View>
                      </NativeDropdownMenu>
                    </View>

                    {key.scopes && key.scopes.length > 0 ? (
                      <View style={styles.badgesRow}>
                        {key.scopes.map((scope) => (
                          <NativeBadge key={scope} label={scopeLabel(scope)} tone="neutral" />
                        ))}
                      </View>
                    ) : null}

                    <View style={styles.metaRow}>
                      <NativeText variant="caption" tone="tertiary" tabularNums>
                        {t('studio.dev_created_on', 'Créée le {date}', {
                          date: formatStudioDateOrDash(key.createdAt),
                        })}
                      </NativeText>
                      <NativeText variant="caption" tone="tertiary" tabularNums>
                        {key.lastUsedAt
                          ? t('studio.dev_last_used', 'Utilisée le {date}', {
                              date: formatStudioDateOrDash(key.lastUsedAt),
                            })
                          : t('studio.dev_never_used', 'Jamais utilisée')}
                      </NativeText>
                    </View>
                  </View>
                );
              })}
            </View>
          )}
        </View>
      ) : null}

      {tab === 'webhooks' ? (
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
                { name: selectedWorkspace?.name || t('studio.workspace_default', 'Ma publication') }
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
          ) : webhooksQuery.isPending ? (
            <NativeLoadingState
              label={t('studio.dev_webhooks_loading', 'Chargement des webhooks…')}
            />
          ) : webhooksQuery.isError ? (
            <NativeErrorState
              message={t('studio.dev_webhooks_error', 'Impossible de charger les webhooks.')}
              onRetry={() => void webhooksQuery.refetch()}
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
                onPress: openCreateForCurrentTab,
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
                          <NativeText
                            variant="bodyStrong"
                            numberOfLines={1}
                            style={styles.flexShrink}
                          >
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
                      onValueChange={() => void handleToggleWebhook(webhook)}
                      style={[
                        styles.webhookToggleRow,
                        { backgroundColor: palette.surfaceElevated },
                      ]}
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
                        <NativeText
                          variant="caption"
                          tone="tertiary"
                          tabularNums
                          style={styles.flex}
                        >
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
                        onPress={() => void handleTestWebhook(webhook)}
                      />
                      <NativeButton
                        label={t('studio.dev_webhook_logs_short', 'Livraisons')}
                        size="sm"
                        variant="ghost"
                        icon={<Activity size={14} color={palette.textSecondary} strokeWidth={2} />}
                        onPress={() => {
                          playHaptic('Light');
                          setDeliveriesWebhook(webhook);
                        }}
                      />
                      <View style={styles.flex} />
                      <NativeDropdownMenu
                        title={webhook.name}
                        actions={actions}
                        onSelect={(actionId) => {
                          if (actionId === 'test') void handleTestWebhook(webhook);
                          if (actionId === 'deliveries') setDeliveriesWebhook(webhook);
                          if (actionId === 'delete') confirmDeleteWebhook(webhook);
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
      ) : null}

      {tab === 'oauth' ? (
        <View style={styles.section}>
          <View
            style={[
              styles.infoBanner,
              { backgroundColor: palette.creatorSurface, borderColor: palette.creatorBorder },
            ]}
          >
            <AppWindow size={16} color={palette.primary} strokeWidth={2} />
            <NativeText variant="footnote" tone="secondary" style={styles.flex}>
              {t(
                'studio.dev_oauth_hint',
                'Connectez des applications tierces via OAuth 2.1 / OpenID Connect avec signature ES256.'
              )}
            </NativeText>
          </View>

          {oauthQuery.isPending ? (
            <NativeLoadingState
              label={t('studio.dev_oauth_loading', 'Chargement des applications…')}
            />
          ) : oauthQuery.isError ? (
            <NativeErrorState
              message={t('studio.dev_oauth_error', 'Impossible de charger les applications OAuth.')}
              onRetry={() => void oauthQuery.refetch()}
              retryLabel={t('common.retry', 'Réessayer')}
            />
          ) : oauthClients.length === 0 ? (
            <NativeEmptyState
              icon={<AppWindow size={28} color={palette.textSecondary} strokeWidth={1.85} />}
              title={t('studio.dev_oauth_empty_title', 'Aucune application OAuth')}
              message={t(
                'studio.dev_oauth_empty_message',
                'Créez un client OAuth pour permettre la connexion via Qoe dans vos outils.'
              )}
              action={{
                label: t('studio.dev_new_oauth', 'Nouvelle application OAuth'),
                onPress: openCreateForCurrentTab,
              }}
            />
          ) : (
            <View style={styles.cardList}>
              {oauthClients.map((client) => {
                const isConfidential =
                  client.clientType?.toUpperCase() === 'CONFIDENTIAL' || client.hasSecret;
                const actions: NativeMenuAction[] = [
                  {
                    id: 'copy-id',
                    title: t('studio.dev_oauth_copy_id', 'Copier le Client ID'),
                    icon: Copy,
                  },
                  ...(isConfidential
                    ? [
                        {
                          id: 'rotate',
                          title: t('studio.dev_oauth_rotate_short', 'Régénérer le secret'),
                          icon: RefreshCw,
                        },
                      ]
                    : []),
                  {
                    id: 'revoke',
                    title: t('studio.dev_revoke', 'Révoquer'),
                    icon: Trash2,
                    destructive: true,
                  },
                ];
                return (
                  <View
                    key={client.id}
                    style={[
                      styles.card,
                      { backgroundColor: palette.card, borderColor: palette.border },
                      busyId === client.id ? styles.busyOpacity : null,
                    ]}
                  >
                    <View style={styles.cardHeader}>
                      <View style={styles.cardTitleWrap}>
                        <View style={styles.titleWithBadge}>
                          <NativeText
                            variant="bodyStrong"
                            numberOfLines={1}
                            style={styles.flexShrink}
                          >
                            {client.name}
                          </NativeText>
                          <NativeBadge
                            label={
                              client.clientType?.toUpperCase() === 'PUBLIC'
                                ? t('studio.dev_oauth_public', 'Publique')
                                : t('studio.dev_oauth_confidential', 'Confidentielle')
                            }
                            tone="neutral"
                          />
                        </View>
                        {client.description ? (
                          <NativeText variant="footnote" tone="secondary" numberOfLines={2}>
                            {client.description}
                          </NativeText>
                        ) : null}
                      </View>
                      <NativeDropdownMenu
                        title={client.name}
                        actions={actions}
                        onSelect={(actionId) => {
                          if (actionId === 'copy-id') {
                            void copyValue(
                              client.clientId,
                              `client-${client.id}`,
                              t('studio.dev_oauth_id_copied', 'Client ID copié.')
                            );
                          }
                          if (actionId === 'rotate') confirmRotateOAuth(client);
                          if (actionId === 'revoke') confirmRevokeOAuth(client);
                        }}
                      >
                        <View
                          style={[styles.moreButton, { backgroundColor: palette.surfaceElevated }]}
                          accessibilityRole="button"
                          accessibilityLabel={t(
                            'studio.dev_oauth_actions',
                            'Actions de l’application'
                          )}
                        >
                          <Ellipsis size={18} color={palette.textSecondary} strokeWidth={2} />
                        </View>
                      </NativeDropdownMenu>
                    </View>

                    <Pressable
                      onPress={() =>
                        void copyValue(
                          client.clientId,
                          `client-${client.id}`,
                          t('studio.dev_oauth_id_copied', 'Client ID copié.')
                        )
                      }
                      style={[
                        styles.secretInlineRow,
                        { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel={t('studio.dev_oauth_copy_id', 'Copier le Client ID')}
                    >
                      <NativeText
                        variant="caption"
                        numberOfLines={1}
                        style={[styles.mono, styles.flex, { color: palette.text }]}
                      >
                        {client.clientId}
                      </NativeText>
                      {copiedKey === `client-${client.id}` ? (
                        <Check size={14} color={palette.success} strokeWidth={2.4} />
                      ) : (
                        <Copy size={14} color={palette.textSecondary} strokeWidth={2} />
                      )}
                    </Pressable>

                    {client.scopes && client.scopes.length > 0 ? (
                      <View style={styles.badgesRow}>
                        {client.scopes.map((scope) => (
                          <NativeBadge key={scope} label={scope} tone="neutral" />
                        ))}
                      </View>
                    ) : null}

                    <View style={styles.metaRow}>
                      <NativeText variant="caption" tone="tertiary" tabularNums>
                        {t('studio.dev_oauth_redirects_count', '{count} URI de redirection', {
                          count: client.redirectUris?.length ?? 0,
                        })}
                      </NativeText>
                      <NativeText variant="caption" tone="tertiary" tabularNums>
                        {formatStudioDateOrDash(client.createdAt)}
                      </NativeText>
                    </View>
                  </View>
                );
              })}
            </View>
          )}
        </View>
      ) : null}

      {/* ── Sheet création clé API ─────────────────────────────────── */}
      <NativeSheet
        visible={keySheetOpen}
        onClose={() => {
          if (!keySubmitting) setKeySheetOpen(false);
        }}
        title={t('studio.dev_new_key', 'Nouvelle clé API')}
        subtitle={t('studio.dev_key_sheet_subtitle', 'Nommez la clé et choisissez ses droits')}
        bottomInset={insets.bottom}
        cancelLabel={t('common.cancel', 'Annuler')}
        closeAccessibilityLabel={t('common.close', 'Fermer')}
      >
        <View style={styles.sheetForm}>
          <NativeTextField
            label={t('studio.dev_key_name_label', 'Nom de la clé')}
            value={keyName}
            onChangeText={setKeyName}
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
                    setKeyScopes((prev) => toggleString(prev, scope.value));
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
          {keyError ? <NativeInlineMessage message={keyError} tone="danger" /> : null}
          <NativeButton
            label={t('studio.dev_create_key_cta', 'Générer la clé')}
            variant="primary"
            loading={keySubmitting}
            disabled={keySubmitting}
            onPress={() => void submitCreateKey()}
            fullWidth
          />
        </View>
      </NativeSheet>

      {/* ── Sheet création webhook ─────────────────────────────────── */}
      <NativeSheet
        visible={webhookSheetOpen}
        onClose={() => {
          if (!webhookSubmitting) setWebhookSheetOpen(false);
        }}
        title={t('studio.dev_new_webhook', 'Nouveau webhook')}
        subtitle={selectedWorkspace?.name || undefined}
        bottomInset={insets.bottom}
        cancelLabel={t('common.cancel', 'Annuler')}
        closeAccessibilityLabel={t('common.close', 'Fermer')}
      >
        <View style={styles.sheetForm}>
          <NativeTextField
            label={t('studio.dev_webhook_name_label', 'Nom')}
            value={webhookName}
            onChangeText={setWebhookName}
            placeholder={t('studio.dev_webhook_name_placeholder', 'Ex. Déploiement site')}
            maxLength={80}
          />
          <NativeTextField
            label={t('studio.dev_webhook_url_label', 'URL de destination')}
            value={webhookUrl}
            onChangeText={setWebhookUrl}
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
                    setWebhookEvents((prev) => toggleString(prev, event.value));
                  }}
                />
              ))}
            </View>
          </View>
          {webhookError ? <NativeInlineMessage message={webhookError} tone="danger" /> : null}
          <NativeButton
            label={t('studio.dev_create_webhook_cta', 'Ajouter le webhook')}
            variant="primary"
            loading={webhookSubmitting}
            disabled={webhookSubmitting}
            onPress={() => void submitCreateWebhook()}
            fullWidth
          />
        </View>
      </NativeSheet>

      {/* ── Sheet historique des livraisons webhook ────────────────── */}
      <NativeSheet
        visible={Boolean(deliveriesWebhook)}
        onClose={() => setDeliveriesWebhook(null)}
        title={t('studio.dev_webhook_deliveries', 'Historique des livraisons')}
        subtitle={deliveriesWebhook?.name}
        bottomInset={insets.bottom}
        cancelLabel={t('common.close', 'Fermer')}
        closeAccessibilityLabel={t('common.close', 'Fermer')}
        showCancel
      >
        {deliveriesQuery.isPending ? (
          <NativeLoadingState
            label={t('studio.dev_deliveries_loading', 'Chargement des livraisons…')}
          />
        ) : deliveriesQuery.isError ? (
          <NativeErrorState
            message={t('studio.dev_deliveries_error', 'Impossible de charger les livraisons.')}
            onRetry={() => void deliveriesQuery.refetch()}
            retryLabel={t('common.retry', 'Réessayer')}
          />
        ) : (deliveriesQuery.data ?? []).length === 0 ? (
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
              {(deliveriesQuery.data as StudioWebhookDelivery[]).map((delivery) => (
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
                        delivery.httpStatus !== null
                          ? `HTTP ${delivery.httpStatus}`
                          : delivery.status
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

      {/* ── Sheet création app OAuth ───────────────────────────────── */}
      <NativeSheet
        visible={oauthSheetOpen}
        onClose={() => {
          if (!oauthSubmitting) setOauthSheetOpen(false);
        }}
        title={t('studio.dev_new_oauth', 'Nouvelle application OAuth')}
        subtitle={t('studio.dev_oauth_sheet_subtitle', 'Client OAuth 2.1 / OpenID Connect')}
        bottomInset={insets.bottom}
        cancelLabel={t('common.cancel', 'Annuler')}
        closeAccessibilityLabel={t('common.close', 'Fermer')}
      >
        <View style={styles.sheetForm}>
          <NativeTextField
            label={t('studio.dev_oauth_name_label', 'Nom de l’application')}
            value={oauthName}
            onChangeText={setOauthName}
            placeholder={t('studio.dev_oauth_name_placeholder', 'Ex. Lecteur partenaire')}
            maxLength={80}
          />
          <NativeTextField
            label={t('studio.dev_oauth_description_label', 'Description (optionnel)')}
            value={oauthDescription}
            onChangeText={setOauthDescription}
            placeholder={t(
              'studio.dev_oauth_description_placeholder',
              'Usage prévu de l’intégration'
            )}
          />
          <NativeTextField
            label={t('studio.dev_oauth_homepage_label', 'Site web (optionnel)')}
            value={oauthHomepageUrl}
            onChangeText={setOauthHomepageUrl}
            placeholder="https://example.com"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
          />
          <NativeTextField
            label={t('studio.dev_oauth_redirects_label', 'URIs de redirection (1 par ligne)')}
            value={oauthRedirectUris}
            onChangeText={setOauthRedirectUris}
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
                selected={oauthClientType === 'CONFIDENTIAL'}
                tone="monochrome"
                onPress={() => {
                  playHaptic('Selection');
                  setOauthClientType('CONFIDENTIAL');
                }}
              />
              <NativeFilterChip
                label={t('studio.dev_oauth_public', 'Publique')}
                selected={oauthClientType === 'PUBLIC'}
                tone="monochrome"
                onPress={() => {
                  playHaptic('Selection');
                  setOauthClientType('PUBLIC');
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
                  selected={oauthScopes.includes(scope.value)}
                  tone="brand"
                  onPress={() => {
                    playHaptic('Selection');
                    setOauthScopes((prev) => toggleString(prev, scope.value));
                  }}
                />
              ))}
            </View>
          </View>
          {oauthError ? <NativeInlineMessage message={oauthError} tone="danger" /> : null}
          <NativeButton
            label={t('studio.dev_create_oauth_cta', 'Créer l’application')}
            variant="primary"
            loading={oauthSubmitting}
            disabled={oauthSubmitting}
            onPress={() => void submitCreateOAuth()}
            fullWidth
          />
        </View>
      </NativeSheet>

      {/* ── Sheet révélation unique de secret ──────────────────────── */}
      <NativeSheet
        visible={Boolean(secretReveal)}
        onClose={() => setSecretReveal(null)}
        title={secretReveal?.title}
        subtitle={secretReveal?.subtitle}
        bottomInset={insets.bottom}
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
                    onPress={() => void copyValue(entry.value, keyId)}
                  />
                </View>
              );
            })}
          </View>
        ) : null}
      </NativeSheet>
    </>
  );
}

const styles = StyleSheet.create({
  tabs: {
    marginHorizontal: -Spacing.md,
  },
  section: {
    gap: Spacing.md,
  },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: NATIVE_RADII.lg,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
  },
  cardList: {
    gap: 10,
  },
  card: {
    padding: 14,
    borderRadius: NATIVE_RADII.lg,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  deliveryCard: {
    padding: 12,
    borderRadius: NATIVE_RADII.md,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    gap: 6,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  cardTitleWrap: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  titleWithBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  badgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  webhookFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  webhookToggleRow: {
    borderRadius: NATIVE_RADII.md,
    borderCurve: 'continuous',
    paddingVertical: 6,
  },
  moreButton: {
    width: 34,
    height: 34,
    borderRadius: NATIVE_RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secretInlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: NATIVE_RADII.md,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
  },
  secretBox: {
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: NATIVE_RADII.md,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
  },
  warningBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: NATIVE_RADII.md,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
  },
  sheetForm: {
    gap: Spacing.md,
    paddingBottom: 6,
  },
  fieldGroup: {
    gap: 8,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  deliveriesScroll: {
    maxHeight: 360,
  },
  busyOpacity: {
    opacity: 0.55,
  },
  mono: {
    fontFamily: MONO_FONT,
  },
  flex: {
    flex: 1,
  },
  flexShrink: {
    flexShrink: 1,
  },
});

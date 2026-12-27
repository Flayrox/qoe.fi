import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Alert, View } from 'react-native';

import {
  NATIVE_RADII,
  NativeAvatar,
  NativeBadge,
  NativeButton,
  NativeCard,
  NativeEmptyState,
  NativeErrorState,
  NativeFilterChip,
  NativeInlineMessage,
  NativeListSeparator,
  NativeLoadingState,
  NativeRoleBadge,
  NativeSearchPill,
  NativeSheet,
  NativeText,
  NativeTextField,
  NativeToggleRow,
  NativeUserHandle,
  Toast,
  useNativeTheme,
} from '@/components/ui';
import { apiClient } from '@/lib/api';
import { copyText } from '@/lib/clipboard';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';
import type { StudioMediaApiKey } from '@qoe/sdk/mobile';

import { formatMediaDate, formatMediaDateTime } from './media-admin-helpers';
import { styles } from './media-admin-styles';

const API_SCOPES = ['READ', 'WRITE', 'ANALYTICS'] as const;
type ApiScope = (typeof API_SCOPES)[number];

function scopeLabel(scope: string): string {
  switch (scope) {
    case 'READ':
      return t('studio.media_scope_read', 'Lecture des articles, profils et catégories publiques');
    case 'WRITE':
      return t('studio.media_scope_write', 'Création et publication de contenus au nom du média');
    case 'ANALYTICS':
      return t('studio.media_scope_analytics', 'Métriques de lecture et d’audience du média');
    default:
      return scope;
  }
}

function scopeTone(scope: string): 'info' | 'success' | 'brand' | 'neutral' {
  switch (scope) {
    case 'READ':
      return 'info';
    case 'WRITE':
      return 'success';
    case 'ANALYTICS':
      return 'brand';
    default:
      return 'neutral';
  }
}

export function ApiKeysTab({
  mediaId,
  canManageApiKeys,
  onChanged,
}: {
  mediaId: string;
  canManageApiKeys: boolean;
  onChanged: () => Promise<void>;
}) {
  const { palette } = useNativeTheme();
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [scopes, setScopes] = useState<ApiScope[]>(['READ', 'WRITE']);
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [secretInfo, setSecretInfo] = useState<{
    secret: string;
    mode: 'created' | 'rotated';
    keyName: string;
  } | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [renaming, setRenaming] = useState(false);
  const [busyKeyId, setBusyKeyId] = useState<string | null>(null);

  const keysQuery = useQuery({
    queryKey: ['studio', 'media-admin', 'keys', mediaId],
    enabled: canManageApiKeys,
    queryFn: async () => {
      const res = await apiClient.listMediaApiKeys(mediaId);
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
  });
  const keys = keysQuery.data?.keys ?? [];

  async function refreshKeys() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['studio', 'media-admin', 'keys', mediaId] }),
      queryClient.invalidateQueries({ queryKey: ['studio', 'media-admin', 'audit', mediaId] }),
      onChanged(),
    ]);
  }

  async function createKey() {
    if (creating) return;
    const cleanName = name.trim();
    if (!cleanName) {
      setFormError(t('studio.media_key_name_required', 'Le nom de la clé est requis.'));
      return;
    }
    if (scopes.length === 0) {
      setFormError(t('studio.media_key_scopes_required', 'Sélectionnez au moins une portée.'));
      return;
    }
    setCreating(true);
    setFormError(null);
    setActionError(null);
    try {
      const res = await apiClient.createMediaApiKey(mediaId, cleanName, scopes);
      if (!res.ok) {
        setFormError(res.error);
        Toast.show(res.error, 'error');
        return;
      }
      playHaptic('Success');
      Toast.show(t('studio.media_key_created_toast', 'Clé API générée.'), 'success');
      setSecretInfo({ secret: res.data.secret, mode: 'created', keyName: res.data.name });
      setName('');
      setScopes(['READ', 'WRITE']);
      await refreshKeys();
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : t('studio.media_key_create_error', 'Création de la clé impossible.');
      setFormError(message);
      Toast.show(message, 'error');
    } finally {
      setCreating(false);
    }
  }

  function toggleScope(scope: ApiScope) {
    setFormError(null);
    if (scopes.includes(scope)) {
      if (scopes.length === 1) {
        Toast.show(
          t('studio.media_key_one_scope', 'Une clé API doit comporter au moins une portée.'),
          'error'
        );
        return;
      }
      setScopes(scopes.filter((item) => item !== scope));
    } else {
      setScopes([...scopes, scope]);
    }
  }

  async function copySecret(secret: string) {
    const copied = await copyText(secret);
    playHaptic('Light');
    Toast.show(
      copied
        ? t('studio.media_key_secret_copied', 'Clé copiée dans le presse-papiers.')
        : t('studio.media_key_secret_shared', 'Clé prête à être copiée ou partagée.'),
      'success'
    );
  }

  async function rotateKey(key: StudioMediaApiKey) {
    if (busyKeyId) return;
    setBusyKeyId(key.id);
    setActionError(null);
    try {
      const res = await apiClient.rotateMediaApiKey(mediaId, key.id);
      if (!res.ok) {
        setActionError(res.error);
        Toast.show(res.error, 'error');
        return;
      }
      playHaptic('Success');
      Toast.show(t('studio.media_key_rotated_toast', 'Clé API régénérée.'), 'success');
      setSecretInfo({ secret: res.data.secret, mode: 'rotated', keyName: res.data.name });
      await refreshKeys();
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : t('studio.media_key_rotate_error', 'Rotation de la clé impossible.');
      setActionError(message);
      Toast.show(message, 'error');
    } finally {
      setBusyKeyId(null);
    }
  }

  function confirmRotate(key: StudioMediaApiKey) {
    Alert.alert(
      t('studio.media_key_rotate_title', 'Faire tourner la clé « {name} » ?', { name: key.name }),
      t('studio.media_key_rotate_message', 'L’ancien secret cesse immédiatement de fonctionner.'),
      [
        { text: t('common.cancel', 'Annuler'), style: 'cancel' },
        {
          text: t('studio.media_key_rotate', 'Faire tourner la clé'),
          style: 'destructive',
          onPress: () => void rotateKey(key),
        },
      ]
    );
  }

  async function renameKey(key: StudioMediaApiKey) {
    if (renaming) return;
    const cleanName = renameValue.trim();
    if (!cleanName) {
      Toast.show(t('studio.media_key_name_required', 'Le nom de la clé est requis.'), 'error');
      return;
    }
    setRenaming(true);
    setActionError(null);
    try {
      const res = await apiClient.updateMediaApiKey(mediaId, key.id, cleanName);
      if (!res.ok) {
        setActionError(res.error);
        Toast.show(res.error, 'error');
        return;
      }
      playHaptic('Success');
      Toast.show(t('studio.media_key_renamed', 'Nom de la clé mis à jour.'), 'success');
      setRenamingId(null);
      setRenameValue('');
      await refreshKeys();
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : t('studio.media_key_rename_error', 'Renommage impossible.');
      setActionError(message);
      Toast.show(message, 'error');
    } finally {
      setRenaming(false);
    }
  }

  function confirmRevoke(key: StudioMediaApiKey) {
    Alert.alert(
      t('studio.media_key_revoke_title', 'Révoquer la clé « {name} » ?', { name: key.name }),
      t(
        'studio.media_key_revoke_message',
        'Toute application qui utilise cette clé perdra immédiatement l’accès au média.'
      ),
      [
        { text: t('common.cancel', 'Annuler'), style: 'cancel' },
        {
          text: t('studio.media_key_revoke', 'Révoquer la clé'),
          style: 'destructive',
          onPress: () => void revokeKey(key),
        },
      ]
    );
  }

  async function revokeKey(key: StudioMediaApiKey) {
    if (busyKeyId) return;
    setBusyKeyId(key.id);
    setActionError(null);
    try {
      const res = await apiClient.revokeMediaApiKey(mediaId, key.id);
      if (!res.ok) {
        setActionError(res.error);
        Toast.show(res.error, 'error');
        return;
      }
      playHaptic('Success');
      Toast.show(t('studio.media_key_revoked_toast', 'Clé API révoquée.'), 'success');
      if (renamingId === key.id) setRenamingId(null);
      await refreshKeys();
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : t('studio.media_key_revoke_error', 'Révocation impossible.');
      setActionError(message);
      Toast.show(message, 'error');
    } finally {
      setBusyKeyId(null);
    }
  }

  if (!canManageApiKeys) {
    return (
      <NativeCard variant="outlined" padding="md" style={styles.card}>
        <NativeEmptyState
          compact
          title={t('studio.media_keys_restricted_title', 'Accès réservé')}
          message={t(
            'studio.media_keys_restricted_message',
            'La gestion des clés API demande la permission « Gérer les clés API ».'
          )}
        />
      </NativeCard>
    );
  }

  return (
    <>
      {secretInfo ? (
        <NativeCard variant="elevated" padding="md" style={styles.card}>
          <NativeText variant="heading">
            {secretInfo.mode === 'rotated'
              ? t('studio.media_key_rotated_title', 'Clé API régénérée')
              : t('studio.media_key_generated_title', 'Clé API générée')}
          </NativeText>
          <NativeText variant="footnote" tone="secondary">
            {secretInfo.mode === 'rotated'
              ? t(
                  'studio.media_key_rotated_help',
                  'L’ancien secret est désormais révoqué. Copiez cette nouvelle clé secrète maintenant : elle ne sera plus jamais réaffichée.'
                )
              : t(
                  'studio.media_key_generated_help',
                  'Copiez cette clé secrète dès maintenant. Pour des raisons de sécurité, elle ne sera plus jamais réaffichée.'
                )}
          </NativeText>
          <NativeText variant="callout">
            {t('studio.media_key_secret_name', 'Clé : {name}', { name: secretInfo.keyName })}
          </NativeText>
          <View style={[styles.secretBox, { backgroundColor: palette.surfaceElevated }]}>
            <NativeText variant="footnoteStrong" selectable style={styles.secretText}>
              {secretInfo.secret}
            </NativeText>
          </View>
          <NativeInlineMessage
            message={t(
              'studio.media_key_secret_warning',
              'Gardez cette clé confidentielle dans vos variables d’environnement serveur. Ne l’exposez jamais dans du code client ni sur un dépôt public.'
            )}
            tone="info"
          />
          <View style={styles.rowWrap}>
            <NativeButton
              label={t('studio.media_key_copy', 'Copier la clé')}
              size="sm"
              variant="secondary"
              onPress={() => void copySecret(secretInfo.secret)}
            />
            <NativeButton
              label={t('studio.media_key_secret_done', 'J’ai sauvegardé ma clé')}
              size="sm"
              onPress={() => setSecretInfo(null)}
            />
          </View>
        </NativeCard>
      ) : null}

      {actionError ? <NativeInlineMessage message={actionError} tone="danger" /> : null}

      <NativeCard variant="outlined" padding="md" style={styles.card}>
        <NativeText variant="heading">
          {t('studio.media_keys_create_title', 'Nouvelle clé API')}
        </NativeText>
        <NativeText variant="footnote" tone="secondary">
          {t(
            'studio.media_keys_create_help',
            'Ces clés agissent au nom du média. Choisissez uniquement les portées nécessaires (moindre privilège).'
          )}
        </NativeText>
        <NativeTextField
          label={t('studio.media_key_name', 'Nom de la clé')}
          value={name}
          onChangeText={(value) => {
            setName(value);
            setFormError(null);
          }}
          placeholder={t('studio.media_key_name_placeholder', 'Bot éditorial, import…')}
          maxLength={100}
          editable={!creating}
          error={formError}
          accessibilityLabel={t('studio.media_key_name', 'Nom de la clé')}
        />
        {API_SCOPES.map((scope) => (
          <NativeToggleRow
            key={scope}
            label={scope}
            description={scopeLabel(scope)}
            value={scopes.includes(scope)}
            onValueChange={() => toggleScope(scope)}
            disabled={creating}
          />
        ))}
        <NativeButton
          label={t('studio.media_key_create', 'Générer la clé API')}
          loading={creating}
          disabled={creating || keys.length >= 10}
          onPress={() => void createKey()}
          fullWidth
        />
        {keys.length >= 10 ? (
          <NativeText variant="caption" tone="secondary">
            {t('studio.media_key_limit', 'Limite de 10 clés API atteinte pour ce média.')}
          </NativeText>
        ) : null}
      </NativeCard>

      {keysQuery.isPending ? (
        <NativeLoadingState label={t('studio.media_keys_loading', 'Chargement des clés API…')} />
      ) : keysQuery.isError ? (
        <NativeErrorState
          message={
            keysQuery.error instanceof Error
              ? keysQuery.error.message
              : t('studio.media_keys_error', 'Impossible de charger les clés API.')
          }
          onRetry={() => void keysQuery.refetch()}
          retryLabel={t('studio.retry', 'Réessayer')}
        />
      ) : keys.length === 0 ? (
        <NativeEmptyState
          title={t('studio.media_keys_empty_title', 'Aucune clé API active')}
          message={t(
            'studio.media_keys_empty_message',
            'Générez une première clé API pour connecter vos scripts d’import ou vos intégrations automatisées.'
          )}
        />
      ) : (
        keys.map((key) => (
          <NativeCard key={key.id} variant="outlined" padding="md" style={styles.card}>
            <View style={styles.memberHeader}>
              <View style={styles.flex}>
                <NativeText variant="callout">{key.name}</NativeText>
                <NativeText variant="caption" tone="secondary">
                  {`${key.keyPrefix}••••••••••••`}
                </NativeText>
              </View>
              <View style={styles.inlineBadges}>
                {(key.scopes ?? []).map((scope) => (
                  <NativeBadge key={scope} label={scope} tone={scopeTone(scope)} size="sm" />
                ))}
              </View>
            </View>
            <NativeText variant="caption" tone="secondary">
              {t('studio.media_key_created_meta', 'Créée le {date} par {name}', {
                date: formatMediaDate(key.createdAt),
                name:
                  key.createdByName ||
                  key.createdByUsername ||
                  t('studio.media_key_creator_member', 'un membre'),
              })}
            </NativeText>
            <NativeText variant="caption" tone="tertiary">
              {key.lastUsedAt
                ? t('studio.media_key_last_used', 'Dernière utilisation : {date}', {
                    date: formatMediaDateTime(key.lastUsedAt),
                  })
                : t('studio.media_key_never_used', 'Jamais utilisée')}
            </NativeText>

            {renamingId === key.id ? (
              <View style={styles.renamePanel}>
                <NativeTextField
                  label={t('studio.media_key_rename_label', 'Nouveau nom')}
                  value={renameValue}
                  onChangeText={setRenameValue}
                  maxLength={100}
                  editable={!renaming}
                  accessibilityLabel={t('studio.media_key_rename_label', 'Nouveau nom')}
                />
                <View style={styles.rowWrap}>
                  <NativeButton
                    label={t('common.save', 'Enregistrer')}
                    size="sm"
                    loading={renaming}
                    disabled={renaming}
                    onPress={() => void renameKey(key)}
                  />
                  <NativeButton
                    label={t('common.cancel', 'Annuler')}
                    size="sm"
                    variant="ghost"
                    disabled={renaming}
                    onPress={() => {
                      setRenamingId(null);
                      setRenameValue('');
                    }}
                  />
                </View>
              </View>
            ) : (
              <View style={styles.rowWrap}>
                <NativeButton
                  label={t('studio.media_key_rename', 'Renommer')}
                  size="sm"
                  variant="secondary"
                  disabled={busyKeyId !== null || renaming}
                  onPress={() => {
                    setRenamingId(key.id);
                    setRenameValue(key.name);
                  }}
                />
                <NativeButton
                  label={t('studio.media_key_rotate_short', 'Faire tourner')}
                  size="sm"
                  variant="ghost"
                  disabled={busyKeyId !== null || renaming}
                  onPress={() => confirmRotate(key)}
                />
                <NativeButton
                  label={t('studio.media_key_revoke_short', 'Révoquer')}
                  size="sm"
                  variant="ghost"
                  loading={busyKeyId === key.id}
                  disabled={busyKeyId !== null || renaming}
                  onPress={() => confirmRevoke(key)}
                />
              </View>
            )}
          </NativeCard>
        ))
      )}
    </>
  );
}

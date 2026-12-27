import type { StudioOAuthClient } from '@qoe/sdk/mobile';
import { AppWindow, Check, Copy, Ellipsis, RefreshCw, Trash2 } from 'lucide-react-native';
import { Pressable, View } from 'react-native';

import {
  NativeBadge,
  NativeDropdownMenu,
  NativeEmptyState,
  NativeErrorState,
  NativeLoadingState,
  NativeText,
  useNativeTheme,
  type NativeMenuAction,
} from '@/components/ui';
import { t } from '@/lib/i18n';

import { formatStudioDateOrDash } from '../studio-format';

import { styles } from './developer-styles';

type DeveloperOAuthTabProps = {
  oauthClients: StudioOAuthClient[];
  isPending: boolean;
  isError: boolean;
  busyId: string | null;
  copiedKey: string | null;
  onRetry: () => void;
  onCreate: () => void;
  onCopy: (value: string, keyId: string, toastMessage: string) => void;
  onRotate: (client: StudioOAuthClient) => void;
  onRevoke: (client: StudioOAuthClient) => void;
};

export function DeveloperOAuthTab({
  oauthClients,
  isPending,
  isError,
  busyId,
  copiedKey,
  onRetry,
  onCreate,
  onCopy,
  onRotate,
  onRevoke,
}: DeveloperOAuthTabProps) {
  const { palette } = useNativeTheme();

  return (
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

      {isPending ? (
        <NativeLoadingState label={t('studio.dev_oauth_loading', 'Chargement des applications…')} />
      ) : isError ? (
        <NativeErrorState
          message={t('studio.dev_oauth_error', 'Impossible de charger les applications OAuth.')}
          onRetry={onRetry}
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
            onPress: onCreate,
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
                      <NativeText variant="bodyStrong" numberOfLines={1} style={styles.flexShrink}>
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
                        onCopy(
                          client.clientId,
                          `client-${client.id}`,
                          t('studio.dev_oauth_id_copied', 'Client ID copié.')
                        );
                      }
                      if (actionId === 'rotate') onRotate(client);
                      if (actionId === 'revoke') onRevoke(client);
                    }}
                  >
                    <View
                      style={[styles.moreButton, { backgroundColor: palette.surfaceElevated }]}
                      accessibilityRole="button"
                      accessibilityLabel={t('studio.dev_oauth_actions', 'Actions de l’application')}
                    >
                      <Ellipsis size={18} color={palette.textSecondary} strokeWidth={2} />
                    </View>
                  </NativeDropdownMenu>
                </View>

                <Pressable
                  onPress={() =>
                    onCopy(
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
  );
}

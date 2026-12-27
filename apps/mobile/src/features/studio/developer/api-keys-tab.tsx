import type { PersonalApiKey } from '@qoe/sdk/mobile';
import { Ellipsis, KeyRound, RefreshCw, Trash2 } from 'lucide-react-native';
import { View } from 'react-native';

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

import { scopeLabel } from './developer-helpers';
import { styles } from './developer-styles';

type DeveloperApiKeysTabProps = {
  apiKeys: PersonalApiKey[];
  isPending: boolean;
  isError: boolean;
  busyId: string | null;
  onRetry: () => void;
  onCreate: () => void;
  onRotate: (key: PersonalApiKey) => void;
  onRevoke: (key: PersonalApiKey) => void;
};

export function DeveloperApiKeysTab({
  apiKeys,
  isPending,
  isError,
  busyId,
  onRetry,
  onCreate,
  onRotate,
  onRevoke,
}: DeveloperApiKeysTabProps) {
  const { palette } = useNativeTheme();

  return (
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

      {isPending ? (
        <NativeLoadingState label={t('studio.dev_keys_loading', 'Chargement des clés…')} />
      ) : isError ? (
        <NativeErrorState
          message={t('studio.dev_keys_error', 'Impossible de charger vos clés API.')}
          onRetry={onRetry}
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
            onPress: onCreate,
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
                      if (actionId === 'rotate') onRotate(key);
                      if (actionId === 'revoke') onRevoke(key);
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
  );
}

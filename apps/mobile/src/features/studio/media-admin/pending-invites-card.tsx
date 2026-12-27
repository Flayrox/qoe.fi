import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';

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
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';
import type { StudioPendingMediaInvite } from '@qoe/sdk/mobile';

import { formatMediaDate, roleLabel, roleTone } from './media-admin-helpers';
import { styles } from './media-admin-styles';

export function PendingInvitesCard({
  workspaceType,
  mediaId,
  onRefreshWorkspaces,
}: {
  workspaceType: string;
  mediaId: string | null;
  onRefreshWorkspaces: () => Promise<void>;
}) {
  const queryClient = useQueryClient();
  const [acceptingId, setAcceptingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const pendingQuery = useQuery({
    queryKey: ['studio', 'media-admin', 'pending'],
    queryFn: async () => {
      const res = await apiClient.listPendingMediaInvites();
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
    staleTime: 15_000,
  });

  const items = pendingQuery.data?.items ?? [];

  async function acceptInvite(invite: StudioPendingMediaInvite) {
    if (acceptingId) return;
    setAcceptingId(invite.mediaId);
    setError(null);
    try {
      const res = await apiClient.acceptMediaInvite(invite.mediaId);
      if (!res.ok) {
        setError(res.error);
        Toast.show(res.error, 'error');
        return;
      }
      playHaptic('Success');
      Toast.show(
        t('studio.media_invite_accepted', 'Invitation acceptée : bienvenue dans {name}.', {
          name: invite.mediaName || t('studio.media_invite_default_name', 'le média'),
        }),
        'success'
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['studio', 'media-admin', 'pending'] }),
        queryClient.invalidateQueries({ queryKey: ['studio', 'workspaces'] }),
        onRefreshWorkspaces(),
      ]);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : t('studio.media_invite_accept_error', 'Acceptation impossible.');
      setError(message);
      Toast.show(message, 'error');
    } finally {
      setAcceptingId(null);
    }
  }

  if (pendingQuery.isPending) {
    if (!pendingQuery.isFetching) return null;
    if (workspaceType !== 'MEDIA' || !mediaId) {
      return (
        <NativeCard variant="outlined" padding="md" style={styles.card}>
          <NativeLoadingState
            inline
            label={t('studio.media_invites_loading', 'Chargement des invitations…')}
          />
        </NativeCard>
      );
    }
    return null;
  }

  if (pendingQuery.isError) {
    return (
      <NativeCard variant="outlined" padding="md" style={styles.card}>
        <NativeErrorState
          variant="inline"
          message={t('studio.media_invites_error', 'Impossible de charger vos invitations reçues.')}
          onRetry={() => void pendingQuery.refetch()}
          retryLabel={t('studio.retry', 'Réessayer')}
        />
      </NativeCard>
    );
  }

  if (items.length === 0) return null;

  return (
    <NativeCard variant="outlined" padding="md" style={styles.card}>
      <NativeText variant="heading">
        {t('studio.media_pending_invites_title', 'Invitations reçues')}
      </NativeText>
      <NativeText variant="footnote" tone="secondary">
        {t(
          'studio.media_pending_invites_help',
          'Vous avez été invité à rejoindre une équipe média. Acceptez l’invitation pour accéder à son studio.'
        )}
      </NativeText>
      {error ? <NativeInlineMessage message={error} tone="danger" /> : null}
      {items.map((invite, index) => (
        <View key={invite.mediaId}>
          {index > 0 ? <NativeListSeparator /> : null}
          <View style={styles.inviteRow}>
            <View style={styles.flex}>
              <NativeText variant="callout">{invite.mediaName}</NativeText>
              <NativeText variant="caption" tone="secondary">
                {t(
                  'studio.media_pending_invite_meta',
                  'Rôle : {role} · Invité par {name} · {date}',
                  {
                    role: roleLabel(invite.role),
                    name:
                      invite.inviterName ||
                      t('studio.media_pending_invite_unknown_inviter', 'un membre'),
                    date: formatMediaDate(invite.invitedAt),
                  }
                )}
              </NativeText>
            </View>
            <NativeButton
              label={t('studio.media_invite_accept', 'Accepter')}
              size="sm"
              loading={acceptingId === invite.mediaId}
              disabled={acceptingId !== null}
              onPress={() => void acceptInvite(invite)}
            />
          </View>
        </View>
      ))}
    </NativeCard>
  );
}

// ─── Onglet Équipe ───────────────────────────────────────────────────

// =====================================================================
// 🤝 pending-collaborations-card.tsx — Invitations de co-écriture reçues
// =====================================================================
// Ne rend RIEN quand il n'y a aucune invitation en attente (zéro bruit).
// Quand un créateur vous invite par @handle, une carte éditoriale calme
// permet d'accepter ou de refuser en un tap depuis l'accueil Studio.
// =====================================================================

import type { CollaborationRequest } from '@qoe/sdk/mobile';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  NATIVE_RADII,
  NATIVE_SPACING,
  NativeAvatar,
  NativeButton,
  NativeText,
  Toast,
  useNativeTheme,
} from '@/components/ui';
import { collaborationRoleLabel } from '@/features/join/join-helpers';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

export function PendingCollaborationsCard() {
  const { palette } = useNativeTheme();
  const queryClient = useQueryClient();
  const [busyId, setBusyId] = useState<string | null>(null);

  const collabQuery = useQuery({
    queryKey: ['studio', 'collaborations'],
    queryFn: async () => {
      const res = await apiClient.getCollaborations();
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
    staleTime: 30_000,
  });

  const pending: CollaborationRequest[] = (collabQuery.data?.received ?? []).filter(
    (req) => req.status === 'PENDING'
  );

  if (pending.length === 0) return null;

  async function respond(req: CollaborationRequest, accept: boolean) {
    if (busyId) return;
    setBusyId(req.id);
    try {
      const res = await apiClient.respondCollaboration(req.id, {
        accept,
        showOnPublicProfile: accept,
      });
      if (!res.ok) throw new Error(res.error);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['studio', 'collaborations'] }),
        queryClient.invalidateQueries({ queryKey: ['studio', 'articles'] }),
      ]);
      playHaptic('Success');
      Toast.show(
        accept
          ? t('studio.collab_accepted_ok', 'Invitation acceptée.')
          : t('studio.collab_declined_ok', 'Invitation refusée.'),
        'success'
      );
      if (accept && req.articleId) {
        router.push(`/studio/articles/${req.articleId}` as Href);
      }
    } catch (err) {
      Toast.show(
        err instanceof Error ? err.message : t('studio.collab_respond_error', 'Action impossible.'),
        'error'
      );
    } finally {
      setBusyId(null);
    }
  }

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: palette.creatorSurface, borderColor: palette.creatorBorder },
      ]}
    >
      <NativeText variant="caption" color={palette.primary} style={styles.eyebrow}>
        {t('studio.collab_incoming_title', 'Invitation(s) de collaboration ({count})', {
          count: pending.length,
        })}
      </NativeText>

      {pending.map((req, index) => {
        const inviterName =
          req.inviter?.name ||
          (req.inviter?.username
            ? `@${req.inviter.username}`
            : t('studio.collab_member', 'Membre'));
        const isBusy = busyId === req.id;
        return (
          <View
            key={req.id}
            style={[
              styles.item,
              index > 0
                ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.border }
                : null,
            ]}
          >
            <View style={styles.row}>
              <NativeAvatar
                size="sm"
                user={{
                  name: inviterName,
                  username: req.inviter?.username ?? null,
                  logoUrl: req.inviter?.logoUrl ?? null,
                }}
              />
              <View style={styles.meta}>
                <NativeText variant="footnoteStrong" numberOfLines={1}>
                  {req.article?.title || t('studio.untitled', 'Sans titre')}
                </NativeText>
                <NativeText variant="caption" tone="secondary" numberOfLines={1}>
                  {inviterName} · {collaborationRoleLabel(req.requestedRole)}
                </NativeText>
              </View>
            </View>
            <View style={styles.actions}>
              <View style={styles.actionBtn}>
                <NativeButton
                  label={t('studio.collab_decline', 'Refuser')}
                  variant="outline"
                  size="sm"
                  shape="pill"
                  fullWidth
                  disabled={Boolean(busyId)}
                  onPress={() => void respond(req, false)}
                />
              </View>
              <View style={styles.actionBtn}>
                <NativeButton
                  label={t('studio.collab_accept', 'Accepter')}
                  variant="primary"
                  size="sm"
                  shape="pill"
                  fullWidth
                  loading={isBusy}
                  disabled={Boolean(busyId)}
                  onPress={() => void respond(req, true)}
                />
              </View>
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: NATIVE_RADII.lg,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    padding: NATIVE_SPACING.md,
    gap: NATIVE_SPACING.sm,
  },
  eyebrow: {
    fontWeight: '600',
  },
  item: {
    gap: NATIVE_SPACING.sm,
    paddingTop: NATIVE_SPACING.xs,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: NATIVE_SPACING.sm,
  },
  meta: {
    flex: 1,
    gap: 1,
  },
  actions: {
    flexDirection: 'row',
    gap: NATIVE_SPACING.sm,
  },
  actionBtn: {
    flex: 1,
  },
});

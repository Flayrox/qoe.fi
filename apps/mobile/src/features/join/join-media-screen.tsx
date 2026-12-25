// =====================================================================
// 📰 JoinMediaScreen — Deep link `/join/media?token=...` (ou `mediaId`)
// =====================================================================
// Aperçu propre de la publication média (squircle `NativeAvatar`, nom,
// `NativeRoleBadge`), acceptation via `joinMediaInviteLink(token)` (ou
// `acceptMediaInvite(mediaId)` en repli), refus local propre, et gestion
// claire de l'état non connecté (lien `/login`) / lien expiré ou révoqué.
// =====================================================================

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, type Href } from 'expo-router';
import { AlertCircle, Check, Clock, LogIn, ShieldCheck, Users, X } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { formatInviteExpiry, formatInviteUsage, resolveInviteErrorMessage } from './join-helpers';
import { CustomSubHeader } from '@/components/header/CustomSubHeader';
import {
  NATIVE_RADII,
  NativeAvatar,
  NativeBadge,
  NativeButton,
  NativeEmptyState,
  NativeErrorState,
  NativeInlineMessage,
  NativeLoadingState,
  NativeRoleBadge,
  NativeScreen,
  NativeText,
  Toast,
  useNativeTheme,
} from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/features/auth/auth-provider';
import { useStudioWorkspace } from '@/features/studio/studio-context';
import { roleForBadge, workspaceRoleLabel } from '@/features/studio/studio-workspace-meta';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

export interface JoinMediaScreenProps {
  token?: string;
  mediaId?: string;
}

export function JoinMediaScreen({ token, mediaId }: JoinMediaScreenProps) {
  const { palette } = useNativeTheme();
  const { session } = useAuth();
  const queryClient = useQueryClient();
  const { selectWorkspace, refreshWorkspaces } = useStudioWorkspace();
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const hasToken = Boolean(token);
  const hasMediaId = Boolean(mediaId) && !hasToken;

  const linkPreviewQuery = useQuery({
    queryKey: ['join', 'media', 'link', token],
    enabled: Boolean(session) && hasToken,
    retry: false,
    queryFn: async () => {
      if (!token) throw new Error('token manquant');
      const res = await apiClient.getMediaInviteLinkPreview(token);
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
  });

  const pendingInviteQuery = useQuery({
    queryKey: ['join', 'media', 'pending', mediaId],
    enabled: Boolean(session) && hasMediaId,
    retry: false,
    queryFn: async () => {
      const res = await apiClient.listPendingMediaInvites();
      if (!res.ok) throw new Error(res.error);
      const found = (res.data.items ?? []).find((item) => item.mediaId === mediaId);
      if (!found) {
        throw new Error(t('join.media_invite_missing', 'Cette invitation n’est plus en attente.'));
      }
      return found;
    },
  });

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace('/(tabs)' as Href);
  };

  const handleDecline = () => {
    playHaptic('Light');
    Toast.show(t('join.media_declined', 'Invitation ignorée.'), 'info');
    handleBack();
  };

  const handleAccept = async () => {
    if (submitting) return;
    setActionError(null);
    setSubmitting(true);
    try {
      if (hasToken && token) {
        const res = await apiClient.joinMediaInviteLink(token);
        if (!res.ok) {
          setActionError(
            resolveInviteErrorMessage(
              res.error,
              t('join.media_join_error', 'Impossible de rejoindre cette publication.')
            )
          );
          playHaptic('Error');
          return;
        }
        playHaptic('Success');
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['studio', 'workspaces'] }),
          queryClient.invalidateQueries({ queryKey: ['studio', 'media-admin', 'pending'] }),
          refreshWorkspaces(),
        ]);
        const joinedMediaId = res.data.mediaId || linkPreviewQuery.data?.mediaId;
        if (joinedMediaId) selectWorkspace(joinedMediaId);
        Toast.show(
          t('join.media_joined', 'Bienvenue dans {name}.', {
            name: linkPreviewQuery.data?.name || t('join.media_default_name', 'la publication'),
          }),
          'success'
        );
        router.replace('/studio' as Href);
        return;
      }

      if (hasMediaId && mediaId) {
        const res = await apiClient.acceptMediaInvite(mediaId);
        if (!res.ok) {
          setActionError(
            resolveInviteErrorMessage(
              res.error,
              t('join.media_join_error', 'Impossible d’accepter cette invitation.')
            )
          );
          playHaptic('Error');
          return;
        }
        playHaptic('Success');
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['studio', 'workspaces'] }),
          queryClient.invalidateQueries({ queryKey: ['studio', 'media-admin', 'pending'] }),
          refreshWorkspaces(),
        ]);
        selectWorkspace(mediaId);
        Toast.show(
          t('join.media_joined', 'Bienvenue dans {name}.', {
            name:
              pendingInviteQuery.data?.mediaName || t('join.media_default_name', 'la publication'),
          }),
          'success'
        );
        router.replace('/studio' as Href);
      }
    } catch (err) {
      setActionError(
        resolveInviteErrorMessage(
          err instanceof Error ? err.message : undefined,
          t('join.media_join_error', 'Impossible de rejoindre cette publication.')
        )
      );
      playHaptic('Error');
    } finally {
      setSubmitting(false);
    }
  };

  const renderContent = () => {
    if (!hasToken && !hasMediaId) {
      return (
        <NativeErrorState
          message={t(
            'join.invalid_link',
            'Ce lien d’invitation est incomplet ou invalide. Vérifiez l’adresse reçue.'
          )}
          onRetry={handleBack}
          retryLabel={t('common.back', 'Retour')}
        />
      );
    }

    if (!session) {
      return (
        <NativeEmptyState
          icon={<LogIn size={26} color={palette.primary} strokeWidth={1.9} />}
          title={t('join.auth_required_title', 'Connexion requise')}
          message={t(
            'join.media_auth_required_message',
            'Connectez-vous à votre compte Qoe pour voir les détails de cette publication média et accepter l’invitation.'
          )}
          action={{
            label: t('join.sign_in', 'Se connecter'),
            onPress: () => {
              playHaptic('Light');
              router.push('/login' as Href);
            },
            variant: 'primary',
          }}
        />
      );
    }

    if (hasToken) {
      if (linkPreviewQuery.isPending) {
        return <NativeLoadingState label={t('join.loading', 'Vérification du lien…')} />;
      }
      if (linkPreviewQuery.isError || !linkPreviewQuery.data) {
        return (
          <NativeErrorState
            message={resolveInviteErrorMessage(
              linkPreviewQuery.error instanceof Error ? linkPreviewQuery.error.message : undefined,
              t('join.error_not_found', 'Ce lien d’invitation est introuvable ou invalide.')
            )}
            onRetry={() => void linkPreviewQuery.refetch()}
            retryLabel={t('common.retry', 'Réessayer')}
          />
        );
      }

      const preview = linkPreviewQuery.data;
      const roleKey = roleForBadge(preview.role);
      const roleLabel = workspaceRoleLabel(preview.role);
      const expiryLabel = formatInviteExpiry(preview.expiresAt);
      const inviterDisplay = preview.inviter?.name || preview.inviterName || null;

      return (
        <View style={styles.stack}>
          <View
            style={[
              styles.card,
              { backgroundColor: palette.creatorSurface, borderColor: palette.creatorBorder },
            ]}
          >
            <View style={styles.avatarHeader}>
              <NativeAvatar
                user={{
                  id: preview.mediaId,
                  name: preview.name,
                  username: preview.slug,
                  logoUrl: preview.logoUrl ?? null,
                  type: 'MEDIA',
                }}
                size="xl"
                type="MEDIA"
              />
              <View style={styles.identityBlock}>
                <NativeText variant="title" numberOfLines={2}>
                  {preview.name}
                </NativeText>
                {preview.slug ? (
                  <NativeText variant="footnote" tone="secondary" numberOfLines={1}>
                    @{preview.slug}
                  </NativeText>
                ) : null}
              </View>
            </View>

            {preview.heroText ? (
              <NativeText variant="footnote" tone="secondary">
                {preview.heroText}
              </NativeText>
            ) : null}

            <View style={[styles.divider, { backgroundColor: palette.creatorBorder }]} />

            <View style={styles.metaRow}>
              <NativeText variant="caption" tone="secondary">
                {t('join.proposed_role', 'Rôle proposé')}
              </NativeText>
              {roleKey ? (
                <NativeRoleBadge role={roleKey} label={roleLabel} />
              ) : (
                <NativeBadge label={roleLabel} tone="brand" />
              )}
            </View>

            {inviterDisplay ? (
              <View style={styles.metaRow}>
                <NativeText variant="caption" tone="secondary">
                  {t('join.invited_by', 'Invité par')}
                </NativeText>
                <NativeText variant="footnoteStrong" numberOfLines={1}>
                  {inviterDisplay}
                </NativeText>
              </View>
            ) : null}

            <View style={styles.metaRow}>
              <View style={styles.inlineMeta}>
                <Users size={14} color={palette.textTertiary} strokeWidth={1.9} />
                <NativeText variant="caption" tone="secondary" tabularNums>
                  {formatInviteUsage(preview.usedCount, preview.maxUses)}
                </NativeText>
              </View>
              {expiryLabel ? (
                <View style={styles.inlineMeta}>
                  <Clock size={14} color={palette.textTertiary} strokeWidth={1.9} />
                  <NativeText variant="caption" tone="secondary" tabularNums numberOfLines={1}>
                    {expiryLabel}
                  </NativeText>
                </View>
              ) : null}
            </View>

            {!preview.isValid ? (
              <NativeInlineMessage
                tone="danger"
                message={
                  preview.statusText ||
                  t('join.error_expired', 'Ce lien d’invitation n’est plus valide.')
                }
              />
            ) : null}
          </View>

          {actionError ? <NativeInlineMessage tone="danger" message={actionError} /> : null}

          <View style={styles.actions}>
            <NativeButton
              label={t('join.media_accept', 'Accepter l’invitation')}
              variant="primary"
              size="lg"
              fullWidth
              loading={submitting}
              disabled={!preview.isValid || submitting}
              icon={<Check size={18} color={palette.onPrimary} strokeWidth={2.2} />}
              onPress={() => void handleAccept()}
            />
            <NativeButton
              label={t('join.decline', 'Refuser')}
              variant="secondary"
              size="lg"
              fullWidth
              disabled={submitting}
              icon={<X size={18} color={palette.text} strokeWidth={2} />}
              onPress={handleDecline}
            />
          </View>

          <View style={styles.trustRow}>
            {preview.isValid ? (
              <ShieldCheck size={14} color={palette.textTertiary} strokeWidth={1.9} />
            ) : (
              <AlertCircle size={14} color={palette.destructive} strokeWidth={1.9} />
            )}
            <NativeText variant="caption" tone="tertiary">
              {t(
                'join.media_trust_note',
                'Vous pourrez quitter ou changer de publication à tout moment depuis l’Espace créateur.'
              )}
            </NativeText>
          </View>
        </View>
      );
    }

    // Repli direct par `mediaId` (invitation nominative en attente)
    if (pendingInviteQuery.isPending) {
      return <NativeLoadingState label={t('join.loading', 'Vérification du lien…')} />;
    }
    if (pendingInviteQuery.isError || !pendingInviteQuery.data) {
      return (
        <NativeErrorState
          message={resolveInviteErrorMessage(
            pendingInviteQuery.error instanceof Error
              ? pendingInviteQuery.error.message
              : undefined,
            t('join.media_invite_missing', 'Cette invitation n’est plus en attente.')
          )}
          onRetry={handleBack}
          retryLabel={t('common.back', 'Retour')}
        />
      );
    }

    const invite = pendingInviteQuery.data;
    const roleKey = roleForBadge(invite.role);
    const roleLabel = workspaceRoleLabel(invite.role);

    return (
      <View style={styles.stack}>
        <View
          style={[
            styles.card,
            { backgroundColor: palette.creatorSurface, borderColor: palette.creatorBorder },
          ]}
        >
          <View style={styles.avatarHeader}>
            <NativeAvatar
              user={{ id: invite.mediaId, name: invite.mediaName, type: 'MEDIA' }}
              size="xl"
              type="MEDIA"
            />
            <View style={styles.identityBlock}>
              <NativeText variant="title" numberOfLines={2}>
                {invite.mediaName}
              </NativeText>
              {invite.inviterName ? (
                <NativeText variant="footnote" tone="secondary" numberOfLines={1}>
                  {t('join.invited_by_inline', 'Par {name}', { name: invite.inviterName })}
                </NativeText>
              ) : null}
            </View>
          </View>

          <View style={[styles.divider, { backgroundColor: palette.creatorBorder }]} />

          <View style={styles.metaRow}>
            <NativeText variant="caption" tone="secondary">
              {t('join.proposed_role', 'Rôle proposé')}
            </NativeText>
            {roleKey ? (
              <NativeRoleBadge role={roleKey} label={roleLabel} />
            ) : (
              <NativeBadge label={roleLabel} tone="brand" />
            )}
          </View>
        </View>

        {actionError ? <NativeInlineMessage tone="danger" message={actionError} /> : null}

        <View style={styles.actions}>
          <NativeButton
            label={t('join.media_accept', 'Accepter l’invitation')}
            variant="primary"
            size="lg"
            fullWidth
            loading={submitting}
            disabled={submitting}
            icon={<Check size={18} color={palette.onPrimary} strokeWidth={2.2} />}
            onPress={() => void handleAccept()}
          />
          <NativeButton
            label={t('join.decline', 'Refuser')}
            variant="secondary"
            size="lg"
            fullWidth
            disabled={submitting}
            icon={<X size={18} color={palette.text} strokeWidth={2} />}
            onPress={handleDecline}
          />
        </View>
      </View>
    );
  };

  return (
    <View style={[styles.root, { backgroundColor: palette.background }]}>
      <NativeScreen
        scroll
        edges={['bottom']}
        padded
        style={{ backgroundColor: palette.background }}
        contentContainerStyle={styles.content}
      >
        {renderContent()}
      </NativeScreen>
      <CustomSubHeader title={t('join.media_title', 'Invitation média')} onBackPress={handleBack} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  content: {
    paddingTop: 108,
    paddingBottom: 48,
    gap: Spacing.md,
  },
  stack: {
    gap: Spacing.md,
  },
  card: {
    padding: 20,
    gap: 14,
    borderRadius: NATIVE_RADII.xl,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
  },
  avatarHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  identityBlock: {
    flex: 1,
    gap: 3,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  inlineMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  actions: {
    gap: 10,
  },
  trustRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 4,
  },
});

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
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
import type { StudioMediaDetail, StudioMediaInviteLink, StudioMediaMember } from '@qoe/sdk/mobile';

import {
  ASSIGNABLE_ROLES,
  formatMediaDate,
  formatMediaDateTime,
  inviteLinkStatus,
  inviteLinkUrl,
  memberDisplayName,
  roleLabel,
  roleTone,
  type AssignableRole,
} from './media-admin-helpers';
import { styles } from './media-admin-styles';

export function InvitesTab({
  mediaId,
  detail,
  canManageMembers,
  onChanged,
}: {
  mediaId: string;
  detail: StudioMediaDetail;
  canManageMembers: boolean;
  onChanged: () => Promise<void>;
}) {
  const queryClient = useQueryClient();
  const [username, setUsername] = useState('');
  const [inviteRole, setInviteRole] = useState<AssignableRole>('writer');
  const [inviting, setInviting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyMemberId, setBusyMemberId] = useState<string | null>(null);

  const [linkRole, setLinkRole] = useState<AssignableRole>('writer');
  const [linkExpiresIn, setLinkExpiresIn] = useState(24);
  const [linkMaxUses, setLinkMaxUses] = useState(1);
  const [creatingLink, setCreatingLink] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [busyLinkId, setBusyLinkId] = useState<string | null>(null);

  const pendingMembers = useMemo(
    () => detail.members.filter((member) => member.status !== 'active'),
    [detail.members]
  );

  const linksQuery = useQuery({
    queryKey: ['studio', 'media-admin', 'links', mediaId],
    enabled: canManageMembers,
    queryFn: async () => {
      const res = await apiClient.listMediaInviteLinks(mediaId);
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
  });
  const links = linksQuery.data?.links ?? [];

  async function sendInvite() {
    if (inviting || !canManageMembers) return;
    const clean = username.trim().replace(/^@/, '');
    if (!clean) {
      setFormError(t('studio.media_invite_username_required', 'Entrez un nom d’utilisateur.'));
      return;
    }
    setInviting(true);
    setFormError(null);
    setActionError(null);
    try {
      const res = await apiClient.inviteMediaMember(mediaId, clean, inviteRole);
      if (!res.ok) {
        setFormError(res.error);
        Toast.show(res.error, 'error');
        return;
      }
      playHaptic('Success');
      Toast.show(
        res.data.alreadyMember
          ? t('studio.media_invite_role_updated', 'Rôle du membre mis à jour.')
          : t('studio.media_invite_sent', 'Invitation envoyée.'),
        'success'
      );
      setUsername('');
      await Promise.all([
        onChanged(),
        queryClient.invalidateQueries({ queryKey: ['studio', 'media-admin', 'audit', mediaId] }),
      ]);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : t('studio.media_invite_error', 'Envoi de l’invitation impossible.');
      setFormError(message);
      Toast.show(message, 'error');
    } finally {
      setInviting(false);
    }
  }

  async function resendInvite(member: StudioMediaMember) {
    if (busyMemberId) return;
    const targetUsername = member.user.username;
    if (!targetUsername) {
      setActionError(
        t(
          'studio.media_invite_resend_no_username',
          'Ce compte n’a pas de nom d’utilisateur à réinviter.'
        )
      );
      return;
    }
    setBusyMemberId(member.user.id);
    setActionError(null);
    try {
      const res = await apiClient.inviteMediaMember(mediaId, targetUsername, member.role);
      if (!res.ok) {
        setActionError(res.error);
        Toast.show(res.error, 'error');
        return;
      }
      playHaptic('Success');
      Toast.show(t('studio.media_invite_resent', 'Invitation renvoyée.'), 'success');
      await onChanged();
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : t('studio.media_invite_resend_error', 'Renvoi impossible.');
      setActionError(message);
      Toast.show(message, 'error');
    } finally {
      setBusyMemberId(null);
    }
  }

  function confirmRevokeInvite(member: StudioMediaMember) {
    const name = memberDisplayName(member);
    Alert.alert(
      t('studio.media_invite_revoke_title', 'Révoquer l’invitation de {name} ?', { name }),
      t(
        'studio.media_invite_revoke_message',
        'L’invitation sera annulée et ce compte ne pourra plus rejoindre le média avec cette invitation.'
      ),
      [
        { text: t('common.cancel', 'Annuler'), style: 'cancel' },
        {
          text: t('studio.media_invite_revoke', 'Révoquer'),
          style: 'destructive',
          onPress: () => void revokeInvite(member),
        },
      ]
    );
  }

  async function revokeInvite(member: StudioMediaMember) {
    if (busyMemberId) return;
    setBusyMemberId(member.user.id);
    setActionError(null);
    try {
      const res = await apiClient.removeMediaMember(mediaId, member.user.id);
      if (!res.ok) {
        setActionError(res.error);
        Toast.show(res.error, 'error');
        return;
      }
      playHaptic('Success');
      Toast.show(t('studio.media_invite_revoked', 'Invitation révoquée.'), 'success');
      await onChanged();
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : t('studio.media_invite_revoke_error', 'Révocation impossible.');
      setActionError(message);
      Toast.show(message, 'error');
    } finally {
      setBusyMemberId(null);
    }
  }

  async function createLink() {
    if (creatingLink || !canManageMembers) return;
    setCreatingLink(true);
    setLinkError(null);
    try {
      const res = await apiClient.createMediaInviteLink(mediaId, {
        role: linkRole,
        expiresInHours: linkExpiresIn,
        maxUses: linkMaxUses,
      });
      if (!res.ok) {
        setLinkError(res.error);
        Toast.show(res.error, 'error');
        return;
      }
      playHaptic('Success');
      Toast.show(t('studio.media_link_created', 'Lien d’invitation généré.'), 'success');
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ['studio', 'media-admin', 'links', mediaId],
        }),
        onChanged(),
      ]);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : t('studio.media_link_create_error', 'Création du lien impossible.');
      setLinkError(message);
      Toast.show(message, 'error');
    } finally {
      setCreatingLink(false);
    }
  }

  async function copyLink(link: StudioMediaInviteLink) {
    const copied = await copyText(inviteLinkUrl(link));
    playHaptic('Light');
    Toast.show(
      copied
        ? t('studio.media_link_copied', 'Lien copié dans le presse-papiers.')
        : t('studio.media_link_shared', 'Lien prêt à être partagé.'),
      'success'
    );
  }

  function confirmRevokeLink(link: StudioMediaInviteLink) {
    Alert.alert(
      t('studio.media_link_revoke_title', 'Révoquer ce lien d’invitation ?'),
      t(
        'studio.media_link_revoke_message',
        'Toute personne qui possède ce lien ne pourra plus rejoindre le média.'
      ),
      [
        { text: t('common.cancel', 'Annuler'), style: 'cancel' },
        {
          text: t('studio.media_link_revoke', 'Révoquer le lien'),
          style: 'destructive',
          onPress: () => void revokeLink(link),
        },
      ]
    );
  }

  async function revokeLink(link: StudioMediaInviteLink) {
    if (busyLinkId) return;
    setBusyLinkId(link.id);
    setLinkError(null);
    try {
      const res = await apiClient.revokeMediaInviteLink(mediaId, link.id);
      if (!res.ok) {
        setLinkError(res.error);
        Toast.show(res.error, 'error');
        return;
      }
      playHaptic('Success');
      Toast.show(t('studio.media_link_revoked_toast', 'Lien d’invitation révoqué.'), 'success');
      await queryClient.invalidateQueries({
        queryKey: ['studio', 'media-admin', 'links', mediaId],
      });
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : t('studio.media_link_revoke_error', 'Révocation impossible.');
      setLinkError(message);
      Toast.show(message, 'error');
    } finally {
      setBusyLinkId(null);
    }
  }

  return (
    <>
      {actionError ? <NativeInlineMessage message={actionError} tone="danger" /> : null}

      {canManageMembers ? (
        <NativeCard variant="outlined" padding="md" style={styles.card}>
          <NativeText variant="heading">
            {t('studio.media_invite_new_title', 'Inviter un collaborateur')}
          </NativeText>
          <NativeText variant="footnote" tone="secondary">
            {t(
              'studio.media_invite_new_help',
              'Recherchez un compte par son @nom d’utilisateur public. Aucun e-mail n’est requis.'
            )}
          </NativeText>
          <NativeTextField
            label={t('studio.media_invite_username', 'Nom d’utilisateur')}
            value={username}
            onChangeText={(value) => {
              setUsername(value);
              setFormError(null);
            }}
            placeholder="@alice"
            autoCapitalize="none"
            autoCorrect={false}
            editable={!inviting}
            error={formError}
            accessibilityLabel={t('studio.media_invite_username', 'Nom d’utilisateur')}
          />
          <NativeText variant="caption" tone="secondary">
            {t('studio.media_invite_role_label', 'Rôle à accorder')}
          </NativeText>
          <View style={styles.rowWrap}>
            {ASSIGNABLE_ROLES.map((role) => (
              <NativeButton
                key={role}
                label={roleLabel(role)}
                size="sm"
                variant={inviteRole === role ? 'primary' : 'outline'}
                disabled={inviting}
                onPress={() => setInviteRole(role)}
              />
            ))}
          </View>
          <NativeButton
            label={t('studio.media_invite_send', 'Envoyer l’invitation')}
            loading={inviting}
            disabled={inviting || !username.trim()}
            onPress={() => void sendInvite()}
            fullWidth
          />
        </NativeCard>
      ) : (
        <NativeInlineMessage
          message={t(
            'studio.media_members_restricted',
            'Seuls les membres autorisés à gérer l’équipe peuvent inviter ou modifier les rôles.'
          )}
        />
      )}

      <NativeCard variant="outlined" padding="md" style={styles.card}>
        <NativeText variant="heading">
          {t('studio.media_pending_members_title', 'Invitations en attente')}
        </NativeText>
        {pendingMembers.length === 0 ? (
          <NativeText variant="footnote" tone="secondary">
            {t('studio.media_pending_members_empty', 'Aucune invitation en attente.')}
          </NativeText>
        ) : (
          pendingMembers.map((member, index) => (
            <View key={member.id}>
              {index > 0 ? <NativeListSeparator /> : null}
              <View style={styles.pendingMemberRow}>
                <View style={styles.flex}>
                  <NativeText variant="callout">{memberDisplayName(member)}</NativeText>
                  <NativeText variant="caption" tone="secondary">
                    {member.user.username
                      ? t('studio.media_username_handle', '@{username}', {
                          username: member.user.username,
                        })
                      : t('studio.media_member_unknown_handle', 'Sans identifiant public')}
                  </NativeText>
                  <View style={styles.inlineBadges}>
                    <NativeBadge label={roleLabel(member.role)} tone={roleTone(member.role)} />
                    <NativeBadge
                      label={t('studio.media_invite_status_pending', 'En attente')}
                      tone="warning"
                    />
                  </View>
                  <NativeText variant="caption" tone="tertiary">
                    {t('studio.media_invite_sent_on', 'Invité le {date}', {
                      date: formatMediaDate(member.joinedAt),
                    })}
                  </NativeText>
                </View>
                {canManageMembers ? (
                  <View style={styles.pendingActions}>
                    <NativeButton
                      label={t('studio.media_invite_resend', 'Renvoyer')}
                      size="sm"
                      variant="secondary"
                      loading={busyMemberId === member.user.id}
                      disabled={busyMemberId !== null}
                      onPress={() => void resendInvite(member)}
                    />
                    <NativeButton
                      label={t('studio.media_invite_revoke', 'Révoquer')}
                      size="sm"
                      variant="ghost"
                      disabled={busyMemberId !== null}
                      onPress={() => confirmRevokeInvite(member)}
                    />
                  </View>
                ) : null}
              </View>
            </View>
          ))
        )}
      </NativeCard>

      {canManageMembers ? (
        <NativeCard variant="outlined" padding="md" style={styles.card}>
          <NativeText variant="heading">
            {t('studio.media_link_section_title', 'Liens d’invitation d’équipe')}
          </NativeText>
          <NativeText variant="footnote" tone="secondary">
            {t(
              'studio.media_link_section_help',
              'Un lien accorde automatiquement un rôle. Choisissez sa durée de validité et son nombre d’utilisations.'
            )}
          </NativeText>

          <NativeText variant="caption" tone="secondary">
            {t('studio.media_link_role_label', 'Rôle accordé')}
          </NativeText>
          <View style={styles.rowWrap}>
            {ASSIGNABLE_ROLES.map((role) => (
              <NativeButton
                key={role}
                label={roleLabel(role)}
                size="sm"
                variant={linkRole === role ? 'primary' : 'outline'}
                disabled={creatingLink}
                onPress={() => setLinkRole(role)}
              />
            ))}
          </View>

          <NativeText variant="caption" tone="secondary">
            {t('studio.media_link_duration_label', 'Durée de validité')}
          </NativeText>
          <View style={styles.rowWrap}>
            {[
              { hours: 24, label: t('studio.media_link_duration_24h', '24 heures') },
              { hours: 168, label: t('studio.media_link_duration_7d', '7 jours') },
              { hours: 720, label: t('studio.media_link_duration_30d', '30 jours') },
              { hours: 0, label: t('studio.media_link_duration_forever', 'Permanent') },
            ].map((option) => (
              <NativeButton
                key={option.hours}
                label={option.label}
                size="sm"
                variant={linkExpiresIn === option.hours ? 'primary' : 'outline'}
                disabled={creatingLink}
                onPress={() => setLinkExpiresIn(option.hours)}
              />
            ))}
          </View>

          <NativeText variant="caption" tone="secondary">
            {t('studio.media_link_uses_label', 'Utilisations max')}
          </NativeText>
          <View style={styles.rowWrap}>
            {[
              { uses: 1, label: t('studio.media_link_uses_1', '1 seule fois') },
              { uses: 5, label: t('studio.media_link_uses_5', '5 utilisations') },
              { uses: 10, label: t('studio.media_link_uses_10', '10 utilisations') },
              { uses: 0, label: t('studio.media_link_uses_unlimited', 'Illimité') },
            ].map((option) => (
              <NativeButton
                key={option.uses}
                label={option.label}
                size="sm"
                variant={linkMaxUses === option.uses ? 'primary' : 'outline'}
                disabled={creatingLink}
                onPress={() => setLinkMaxUses(option.uses)}
              />
            ))}
          </View>

          {linkError ? <NativeInlineMessage message={linkError} tone="danger" /> : null}
          <NativeButton
            label={t('studio.media_link_create', 'Générer le lien d’invitation')}
            loading={creatingLink}
            disabled={creatingLink}
            onPress={() => void createLink()}
            fullWidth
          />

          <NativeText variant="callout" style={styles.subheading}>
            {t('studio.media_links_existing_title', 'Liens du média')}
          </NativeText>
          {linksQuery.isPending ? (
            <NativeLoadingState
              inline
              label={t('studio.media_links_loading', 'Chargement des liens…')}
            />
          ) : linksQuery.isError ? (
            <NativeErrorState
              variant="inline"
              message={
                linksQuery.error instanceof Error
                  ? linksQuery.error.message
                  : t('studio.media_links_error', 'Impossible de charger les liens d’invitation.')
              }
              onRetry={() => void linksQuery.refetch()}
              retryLabel={t('studio.retry', 'Réessayer')}
            />
          ) : links.length === 0 ? (
            <NativeText variant="footnote" tone="secondary">
              {t('studio.media_links_empty', 'Aucun lien d’invitation généré pour ce média.')}
            </NativeText>
          ) : (
            links.map((link, index) => {
              const status = inviteLinkStatus(link);
              return (
                <View key={link.id}>
                  {index > 0 ? <NativeListSeparator /> : null}
                  <View style={styles.linkRow}>
                    <View style={styles.flex}>
                      <View style={styles.inlineBadges}>
                        <NativeBadge label={roleLabel(link.role)} tone={roleTone(link.role)} />
                        <NativeBadge label={status.label} tone={status.tone} />
                      </View>
                      <NativeText variant="caption" tone="secondary">
                        {t('studio.media_link_uses_count', 'Utilisations : {used} / {max}', {
                          used: String(link.usedCount),
                          max: link.maxUses > 0 ? String(link.maxUses) : '∞',
                        })}
                      </NativeText>
                      <NativeText variant="caption" tone="tertiary">
                        {link.expiresAt
                          ? t('studio.media_link_expires_on', 'Expire le {date}', {
                              date: formatMediaDate(link.expiresAt),
                            })
                          : t('studio.media_link_no_expiry', 'Sans expiration')}
                      </NativeText>
                    </View>
                    <View style={styles.pendingActions}>
                      <NativeButton
                        label={t('studio.media_link_copy', 'Copier')}
                        size="sm"
                        variant="secondary"
                        disabled={status.tone !== 'success'}
                        onPress={() => void copyLink(link)}
                      />
                      {!link.isRevoked ? (
                        <NativeButton
                          label={t('studio.media_link_revoke_short', 'Révoquer')}
                          size="sm"
                          variant="ghost"
                          loading={busyLinkId === link.id}
                          disabled={busyLinkId !== null}
                          onPress={() => confirmRevokeLink(link)}
                        />
                      ) : null}
                    </View>
                  </View>
                </View>
              );
            })
          )}
        </NativeCard>
      ) : null}
    </>
  );
}

// ─── Onglet Clés API ─────────────────────────────────────────────────

// =====================================================================
// 👥 article-collaborators-sheet.tsx — Co-auteurs & liens d'invitation
// =====================================================================
// Sheet volontairement simple : inviter par @handle, voir/retirer les
// collaborateurs de cet article, créer/partager/révoquer un lien d'accès.
// =====================================================================

import type { ArticleCollaborationLink, CollaborationRequest } from '@qoe/sdk/mobile';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Link2, Share2, Trash2, UserPlus, Users } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Alert, Share, StyleSheet, View } from 'react-native';

import {
  NATIVE_SPACING,
  NativeAvatar,
  NativeBadge,
  NativeButton,
  NativeEmptyState,
  NativeInlineMessage,
  NativeLoadingState,
  NativeSheet,
  NativeText,
  NativeTextField,
  Toast,
  useNativeTheme,
} from '@/components/ui';
import { collaborationRoleLabel } from '@/features/join/join-helpers';
import { formatStudioDateTime } from '@/features/studio/studio-format';
import { apiClient } from '@/lib/api';
import { copyText } from '@/lib/clipboard';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

import { collaborationInviteUrl } from './article-editor-helpers';

export interface ArticleCollaboratorsSheetProps {
  visible: boolean;
  articleId: string;
  currentUserId?: string | null;
  bottomInset: number;
  onClose: () => void;
}

function requestStatusMeta(status: string): {
  label: string;
  tone: 'success' | 'warning' | 'danger' | 'neutral';
} {
  switch (status) {
    case 'ACCEPTED':
      return { label: t('studio.collab_status_accepted', 'Accepté'), tone: 'success' };
    case 'PENDING':
      return { label: t('studio.collab_status_pending', 'En attente'), tone: 'warning' };
    case 'DECLINED':
    case 'REJECTED':
      return { label: t('studio.collab_status_declined', 'Refusé'), tone: 'danger' };
    default:
      return { label: status, tone: 'neutral' };
  }
}

export function ArticleCollaboratorsSheet({
  visible,
  articleId,
  currentUserId,
  bottomInset,
  onClose,
}: ArticleCollaboratorsSheetProps) {
  const { palette } = useNativeTheme();
  const queryClient = useQueryClient();
  const [username, setUsername] = useState('');
  const [inviting, setInviting] = useState(false);
  const [creatingLink, setCreatingLink] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const collabQuery = useQuery({
    queryKey: ['studio', 'collaborations'],
    enabled: visible,
    queryFn: async () => {
      const res = await apiClient.getCollaborations();
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
  });

  const linksQuery = useQuery({
    queryKey: ['studio', 'article', articleId, 'collab-links'],
    enabled: visible && Boolean(articleId),
    queryFn: async () => {
      const res = await apiClient.listArticleCollaborationLinks(articleId);
      if (!res.ok) throw new Error(res.error);
      return res.data?.links ?? [];
    },
  });

  const articleRequests = useMemo<CollaborationRequest[]>(() => {
    const data = collabQuery.data;
    if (!data) return [];
    const seen = new Set<string>();
    const combined = [...(data.sent ?? []), ...(data.received ?? [])];
    return combined.filter((req) => {
      if (req.articleId !== articleId || seen.has(req.id)) return false;
      seen.add(req.id);
      return true;
    });
  }, [collabQuery.data, articleId]);

  const activeLinks = useMemo<ArticleCollaborationLink[]>(() => {
    return (linksQuery.data ?? []).filter((link) => !link.isRevoked);
  }, [linksQuery.data]);

  async function refreshAll() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['studio', 'collaborations'] }),
      queryClient.invalidateQueries({
        queryKey: ['studio', 'article', articleId, 'collab-links'],
      }),
    ]);
  }

  async function handleInvite() {
    if (inviting) return;
    const clean = username.trim().replace(/^@/, '');
    if (!clean) {
      setError(t('studio.collab_username_required', 'Saisissez un @utilisateur.'));
      return;
    }
    setInviting(true);
    setError(null);
    try {
      const res = await apiClient.inviteArticleCollaboratorByUsername(articleId, clean);
      if (!res.ok) throw new Error(res.error);
      setUsername('');
      await refreshAll();
      playHaptic('Success');
      Toast.show(
        t('studio.collab_invited_ok', 'Invitation envoyée à @{username}.', { username: clean }),
        'success'
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t('studio.collab_invite_error', 'Invitation impossible.')
      );
    } finally {
      setInviting(false);
    }
  }

  function confirmRemove(request: CollaborationRequest, isSelfInvitee: boolean) {
    const person = isSelfInvitee ? request.inviter : request.invitee;
    const targetId = person?.id;
    if (!isSelfInvitee && !targetId) return;

    Alert.alert(
      isSelfInvitee
        ? t('studio.collab_withdraw_title', 'Retirer votre nom de cet article ?')
        : t('studio.collab_remove_title', 'Retirer ce collaborateur ?'),
      isSelfInvitee
        ? t(
            'studio.collab_withdraw_message',
            'Votre consentement sera retiré et une sauvegarde sera créée.'
          )
        : t('studio.collab_remove_message', 'Il n’apparaîtra plus comme co-auteur.'),
      [
        { text: t('common.cancel', 'Annuler'), style: 'cancel' },
        {
          text: isSelfInvitee
            ? t('studio.collab_withdraw_cta', 'Me retirer')
            : t('studio.collab_remove_cta', 'Retirer'),
          style: 'destructive',
          onPress: () => void runRemove(request.id, isSelfInvitee, targetId),
        },
      ]
    );
  }

  async function runRemove(requestId: string, isSelfInvitee: boolean, contributorId?: string) {
    setBusyId(requestId);
    setError(null);
    try {
      const res = isSelfInvitee
        ? await apiClient.withdrawArticleCollaboration(articleId)
        : await apiClient.removeArticleCollaborator(articleId, contributorId!);
      if (!res.ok) throw new Error(res.error);
      await refreshAll();
      playHaptic('Success');
      Toast.show(t('studio.collab_removed_ok', 'Collaborateur mis à jour.'), 'success');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t('studio.collab_remove_error', 'Action impossible.')
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleCreateLink() {
    if (creatingLink) return;
    setCreatingLink(true);
    setError(null);
    try {
      const res = await apiClient.createCollaborationLink({
        articleId,
        role: 'CO_AUTHOR',
        expiresInHours: 24,
        maxUses: 1,
      });
      if (!res.ok) throw new Error(res.error);
      await refreshAll();
      playHaptic('Success');
      const createdUrl = res.data?.link?.token ? collaborationInviteUrl(res.data.link.token) : null;
      if (createdUrl) {
        await copyText(createdUrl);
        Toast.show(
          t('studio.collab_link_created_copied', 'Lien créé et copié (24 h · 1 usage).'),
          'success'
        );
      } else {
        Toast.show(t('studio.collab_link_created', 'Lien d’invitation créé.'), 'success');
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t('studio.collab_link_error', 'Création du lien impossible.')
      );
    } finally {
      setCreatingLink(false);
    }
  }

  async function handleCopyLink(link: ArticleCollaborationLink) {
    playHaptic('Light');
    await copyText(collaborationInviteUrl(link.token));
    Toast.show(t('studio.collab_link_copied', 'Lien copié.'), 'success');
  }

  async function handleShareLink(link: ArticleCollaborationLink) {
    playHaptic('Light');
    const url = collaborationInviteUrl(link.token);
    try {
      await Share.share({
        message: t(
          'studio.collab_share_message',
          'Rejoignez-moi pour co-écrire cet article : {url}',
          {
            url,
          }
        ),
        url,
      });
    } catch {
      // Annulation du partage système
    }
  }

  async function handleRevokeLink(link: ArticleCollaborationLink) {
    setBusyId(link.id);
    setError(null);
    try {
      const res = await apiClient.revokeCollaborationLink(link.id);
      if (!res.ok) throw new Error(res.error);
      await refreshAll();
      playHaptic('Success');
      Toast.show(t('studio.collab_link_revoked', 'Lien révoqué.'), 'success');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t('studio.collab_link_revoke_error', 'Révocation impossible.')
      );
    } finally {
      setBusyId(null);
    }
  }

  const loading = collabQuery.isPending || linksQuery.isPending;

  return (
    <NativeSheet
      visible={visible}
      onClose={onClose}
      title={t('studio.collab_title', 'Collaborateurs')}
      bottomInset={bottomInset}
      cancelLabel={t('common.cancel', 'Annuler')}
      closeAccessibilityLabel={t('common.close', 'Fermer')}
    >
      <View style={styles.container}>
        {error ? <NativeInlineMessage message={error} tone="danger" /> : null}

        {/* ─── Inviter par @handle ─── */}
        <View style={styles.section}>
          <NativeText variant="footnoteStrong">
            {t('studio.collab_invite_heading', 'Inviter un co-auteur')}
          </NativeText>
          <View style={styles.inviteRow}>
            <View style={styles.inviteInput}>
              <NativeTextField
                value={username}
                onChangeText={(value) => {
                  setUsername(value);
                  if (error) setError(null);
                }}
                placeholder={t('studio.collab_username_placeholder', '@utilisateur')}
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="send"
                onSubmitEditing={() => void handleInvite()}
                editable={!inviting}
              />
            </View>
            <NativeButton
              label={t('studio.collab_invite_cta', 'Inviter')}
              variant="primary"
              size="md"
              shape="pill"
              loading={inviting}
              disabled={inviting}
              icon={<UserPlus size={15} color={palette.onPrimary} strokeWidth={2} />}
              onPress={() => void handleInvite()}
            />
          </View>
        </View>

        {/* ─── Personnes & demandes ─── */}
        <View style={styles.section}>
          <NativeText variant="footnoteStrong">
            {t('studio.collab_list_heading', 'Équipe sur cet article')}
          </NativeText>

          {loading ? (
            <NativeLoadingState label={t('studio.collab_loading', 'Chargement…')} />
          ) : articleRequests.length === 0 ? (
            <NativeEmptyState
              icon={<Users size={20} color={palette.textTertiary} strokeWidth={1.8} />}
              title={t('studio.collab_empty_title', 'Vous écrivez seul')}
              message={t(
                'studio.collab_empty_message',
                'Invitez un co-auteur par @utilisateur ou partagez un lien temporaire.'
              )}
            />
          ) : (
            <View style={[styles.list, { borderColor: palette.border }]}>
              {articleRequests.map((req, index) => {
                const isSelfInvitee = Boolean(
                  currentUserId && req.invitee?.id && req.invitee.id === currentUserId
                );
                const person = isSelfInvitee ? req.inviter : req.invitee;
                const displayName =
                  person?.name ||
                  (person?.username ? `@${person.username}` : t('studio.collab_member', 'Membre'));
                const status = requestStatusMeta(req.status);
                const canAct =
                  (isSelfInvitee && req.status === 'ACCEPTED') ||
                  (!isSelfInvitee && (req.status === 'ACCEPTED' || req.status === 'PENDING'));

                return (
                  <View
                    key={req.id}
                    style={[
                      styles.personRow,
                      index > 0
                        ? {
                            borderTopWidth: StyleSheet.hairlineWidth,
                            borderTopColor: palette.border,
                          }
                        : null,
                    ]}
                  >
                    <NativeAvatar
                      size="sm"
                      user={{
                        name: displayName,
                        username: person?.username ?? null,
                        logoUrl: person?.logoUrl ?? null,
                      }}
                    />
                    <View style={styles.personMeta}>
                      <NativeText variant="footnoteStrong" numberOfLines={1}>
                        {displayName}
                      </NativeText>
                      <NativeText variant="caption" tone="secondary" numberOfLines={1}>
                        {collaborationRoleLabel(req.requestedRole)}
                        {person?.username ? ` · @${person.username}` : ''}
                      </NativeText>
                    </View>
                    <NativeBadge label={status.label} tone={status.tone} size="sm" />
                    {canAct ? (
                      <NativeButton
                        label={
                          isSelfInvitee
                            ? t('studio.collab_withdraw_short', 'Partir')
                            : t('studio.collab_remove_cta', 'Retirer')
                        }
                        variant="ghost"
                        size="sm"
                        loading={busyId === req.id}
                        disabled={Boolean(busyId)}
                        onPress={() => confirmRemove(req, isSelfInvitee)}
                      />
                    ) : null}
                  </View>
                );
              })}
            </View>
          )}
        </View>

        {/* ─── Liens temporaires ─── */}
        <View style={styles.section}>
          <View style={styles.linksHeader}>
            <NativeText variant="footnoteStrong">
              {t('studio.collab_links_heading', 'Lien temporaire')}
            </NativeText>
            <NativeButton
              label={t('studio.collab_link_create', 'Créer un lien')}
              variant="secondary"
              size="sm"
              shape="pill"
              loading={creatingLink}
              disabled={creatingLink}
              icon={<Link2 size={14} color={palette.text} strokeWidth={2} />}
              onPress={() => void handleCreateLink()}
            />
          </View>
          <NativeText variant="caption" tone="tertiary">
            {t('studio.collab_link_hint', 'Valable 24 heures · 1 usage unique · révocable.')}
          </NativeText>

          {activeLinks.length > 0 ? (
            <View style={[styles.list, { borderColor: palette.border }]}>
              {activeLinks.map((link, index) => (
                <View
                  key={link.id}
                  style={[
                    styles.linkRow,
                    index > 0
                      ? {
                          borderTopWidth: StyleSheet.hairlineWidth,
                          borderTopColor: palette.border,
                        }
                      : null,
                  ]}
                >
                  <View style={styles.linkMeta}>
                    <NativeText variant="footnoteStrong" numberOfLines={1}>
                      {collaborationRoleLabel(link.role)} · {link.usedCount}/{link.maxUses}
                    </NativeText>
                    <NativeText variant="caption" tone="secondary" numberOfLines={1}>
                      {link.expiresAt
                        ? t('studio.collab_link_expires', 'Expire le {date}', {
                            date: formatStudioDateTime(link.expiresAt),
                          })
                        : t('studio.collab_link_no_expiry', 'Sans expiration')}
                    </NativeText>
                  </View>
                  <View style={styles.linkActions}>
                    <NativeButton
                      label={t('studio.collab_copy', 'Copier')}
                      variant="ghost"
                      size="sm"
                      icon={<Copy size={14} color={palette.text} strokeWidth={2} />}
                      onPress={() => void handleCopyLink(link)}
                    />
                    <NativeButton
                      label={t('studio.collab_share', 'Partager')}
                      variant="ghost"
                      size="sm"
                      icon={<Share2 size={14} color={palette.text} strokeWidth={2} />}
                      onPress={() => void handleShareLink(link)}
                    />
                    <NativeButton
                      label={t('studio.collab_revoke', 'Révoquer')}
                      variant="ghost"
                      size="sm"
                      loading={busyId === link.id}
                      disabled={Boolean(busyId)}
                      icon={<Trash2 size={14} color={palette.destructive} strokeWidth={2} />}
                      onPress={() => void handleRevokeLink(link)}
                    />
                  </View>
                </View>
              ))}
            </View>
          ) : null}
        </View>
      </View>
    </NativeSheet>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: NATIVE_SPACING.lg,
  },
  section: {
    gap: NATIVE_SPACING.sm,
  },
  inviteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: NATIVE_SPACING.sm,
  },
  inviteInput: {
    flex: 1,
  },
  list: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  personRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: NATIVE_SPACING.sm,
    paddingVertical: NATIVE_SPACING.sm + 2,
  },
  personMeta: {
    flex: 1,
    gap: 1,
  },
  linksHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: NATIVE_SPACING.sm,
  },
  linkRow: {
    paddingVertical: NATIVE_SPACING.sm + 2,
    gap: NATIVE_SPACING.xs,
  },
  linkMeta: {
    gap: 1,
  },
  linkActions: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: NATIVE_SPACING.xs,
  },
});

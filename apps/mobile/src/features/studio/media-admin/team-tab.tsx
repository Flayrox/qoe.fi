import { useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';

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
import { roleForBadge } from '@/features/studio/studio-workspace-meta';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';
import type { StudioMediaDetail, StudioMediaMember } from '@qoe/sdk/mobile';

import {
  ALL_MEDIA_PERMISSIONS,
  ASSIGNABLE_ROLES,
  ROLE_DEFAULT_PERMS,
  ROLE_ICONS,
  effectivePermissions,
  formatMediaDate,
  memberDisplayName,
  permissionLabel,
  roleLabel,
  roleTone,
  type AssignableRole,
} from './media-admin-helpers';
import { styles } from './media-admin-styles';

export function TeamTab({
  mediaId,
  detail,
  canManageMembers,
  myUserId,
  onChanged,
}: {
  mediaId: string;
  detail: StudioMediaDetail;
  canManageMembers: boolean;
  myUserId: string | null;
  onChanged: () => Promise<void>;
}) {
  const { palette } = useNativeTheme();
  const [roleTarget, setRoleTarget] = useState<StudioMediaMember | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [permTargetId, setPermTargetId] = useState<string | null>(null);
  const [permDraft, setPermDraft] = useState<string[]>([]);
  const [savingPerms, setSavingPerms] = useState(false);

  const activeMembers = useMemo(
    () => detail.members.filter((member) => member.status === 'active'),
    [detail.members]
  );

  async function changeRole(member: StudioMediaMember, role: AssignableRole) {
    if (busyId) return;
    setBusyId(member.user.id);
    setError(null);
    try {
      const res = await apiClient.updateMediaMemberRole(mediaId, member.user.id, role);
      if (!res.ok) {
        setError(res.error);
        Toast.show(res.error, 'error');
        return;
      }
      playHaptic('Success');
      Toast.show(t('studio.media_role_updated', 'Rôle mis à jour.'), 'success');
      await onChanged();
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : t('studio.media_role_update_error', 'Échec de la mise à jour du rôle.');
      setError(message);
      Toast.show(message, 'error');
    } finally {
      setBusyId(null);
    }
  }

  function confirmRemove(member: StudioMediaMember) {
    const name = memberDisplayName(member);
    Alert.alert(
      t('studio.media_remove_member_title', 'Retirer {name} du média ?', { name }),
      t(
        'studio.media_remove_member_message',
        'Ce membre perdra immédiatement l’accès au média et à ses contenus.'
      ),
      [
        { text: t('common.cancel', 'Annuler'), style: 'cancel' },
        {
          text: t('studio.media_remove_member', 'Retirer'),
          style: 'destructive',
          onPress: () => void removeMember(member),
        },
      ]
    );
  }

  async function removeMember(member: StudioMediaMember) {
    if (busyId) return;
    setBusyId(member.user.id);
    setError(null);
    try {
      const res = await apiClient.removeMediaMember(mediaId, member.user.id);
      if (!res.ok) {
        setError(res.error);
        Toast.show(res.error, 'error');
        return;
      }
      if (permTargetId === member.user.id) setPermTargetId(null);
      playHaptic('Success');
      Toast.show(t('studio.media_member_removed', 'Membre retiré du média.'), 'success');
      await onChanged();
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : t('studio.media_remove_member_error', 'Retrait impossible.');
      setError(message);
      Toast.show(message, 'error');
    } finally {
      setBusyId(null);
    }
  }

  function openPermissions(member: StudioMediaMember) {
    if (permTargetId === member.user.id) {
      setPermTargetId(null);
      return;
    }
    setPermTargetId(member.user.id);
    setPermDraft(effectivePermissions(member));
  }

  async function savePermissions(member: StudioMediaMember) {
    if (savingPerms) return;
    setSavingPerms(true);
    setError(null);
    const base = ROLE_DEFAULT_PERMS[member.role] ?? [];
    const overrides = ALL_MEDIA_PERMISSIONS.flatMap((permission) => {
      const desired = permDraft.includes(permission);
      const baseHas = base.includes(permission);
      if (desired === baseHas) return [];
      return [desired ? permission : `-${permission}`];
    });
    try {
      const res = await apiClient.updateMediaMemberPermissions(mediaId, member.user.id, overrides);
      if (!res.ok) {
        setError(res.error);
        Toast.show(res.error, 'error');
        return;
      }
      playHaptic('Success');
      Toast.show(t('studio.media_permissions_updated', 'Permissions mises à jour.'), 'success');
      setPermTargetId(null);
      await onChanged();
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : t('studio.media_permissions_update_error', 'Mise à jour des permissions impossible.');
      setError(message);
      Toast.show(message, 'error');
    } finally {
      setSavingPerms(false);
    }
  }

  return (
    <>
      {error ? <NativeInlineMessage message={error} tone="danger" /> : null}
      {activeMembers.length === 0 ? (
        <NativeEmptyState
          title={t('studio.media_team_empty_title', 'Aucun membre actif')}
          message={t(
            'studio.media_team_empty_message',
            'Invitez des collaborateurs par leur nom d’utilisateur depuis l’onglet Invitations.'
          )}
        />
      ) : (
        activeMembers.map((member) => {
          const perms = effectivePermissions(member);
          const isOwner = member.role === 'owner';
          const isSelf = Boolean(myUserId && member.user.id === myUserId);
          const permOpen = permTargetId === member.user.id;
          return (
            <NativeCard key={member.id} variant="outlined" padding="md" style={styles.card}>
              <View style={styles.memberHeader}>
                <NativeAvatar
                  user={{
                    id: member.user.id,
                    name: memberDisplayName(member),
                    username: member.user.username ?? null,
                    logoUrl: member.user.logoUrl ?? null,
                  }}
                  size="sm"
                />
                <View style={styles.flex}>
                  <View style={styles.nameLine}>
                    <NativeUserHandle
                      user={{
                        id: member.user.id,
                        name: memberDisplayName(member),
                        username: member.user.username ?? null,
                      }}
                      size="sm"
                      handle="inline"
                    />
                    {isSelf ? (
                      <NativeBadge label={t('studio.media_member_you', 'Vous')} tone="outline" />
                    ) : null}
                  </View>
                </View>
                {roleForBadge(member.role) ? (
                  <NativeRoleBadge
                    role={roleForBadge(member.role)!}
                    label={roleLabel(member.role)}
                  />
                ) : (
                  <NativeBadge label={roleLabel(member.role)} tone={roleTone(member.role)} />
                )}
              </View>

              <NativeText variant="caption" tone="secondary">
                {t('studio.media_member_joined', 'Arrivé le {date}', {
                  date: formatMediaDate(member.joinedAt),
                })}
              </NativeText>
              <NativeText variant="caption" tone="secondary">
                {t('studio.media_member_permissions', 'Permissions : {permissions}', {
                  permissions:
                    perms.length > 0
                      ? perms.map(permissionLabel).join(', ')
                      : t('studio.media_member_no_permissions', 'aucune'),
                })}
              </NativeText>

              {canManageMembers && !isOwner ? (
                <View style={styles.rowWrap}>
                  <NativeButton
                    label={t('studio.media_change_role', 'Changer le rôle')}
                    size="sm"
                    variant="secondary"
                    disabled={busyId !== null || savingPerms}
                    onPress={() => setRoleTarget(member)}
                  />
                  <NativeButton
                    label={t('studio.media_permissions_button', 'Permissions fines')}
                    size="sm"
                    variant="ghost"
                    disabled={busyId !== null || savingPerms}
                    onPress={() => openPermissions(member)}
                  />
                  <NativeButton
                    label={t('studio.media_remove_member', 'Retirer')}
                    size="sm"
                    variant="ghost"
                    loading={busyId === member.user.id}
                    disabled={busyId !== null || savingPerms}
                    onPress={() => confirmRemove(member)}
                  />
                </View>
              ) : isOwner ? (
                <NativeText variant="caption" tone="tertiary">
                  {t(
                    'studio.media_owner_locked',
                    'Le propriétaire ne peut pas être retiré ni rétrogradé depuis cet écran.'
                  )}
                </NativeText>
              ) : null}

              {permOpen ? (
                <View style={[styles.permPanel, { borderTopColor: palette.border }]}>
                  <NativeText variant="callout">
                    {t('studio.media_permissions_title', 'Permissions fines')}
                  </NativeText>
                  <NativeText variant="caption" tone="secondary">
                    {t(
                      'studio.media_permissions_help',
                      'Ajustez les droits de ce membre. Les écarts par rapport au rôle sont enregistrés côté serveur.'
                    )}
                  </NativeText>
                  {ALL_MEDIA_PERMISSIONS.map((permission) => (
                    <NativeToggleRow
                      key={permission}
                      label={permissionLabel(permission)}
                      value={permDraft.includes(permission)}
                      onValueChange={(next) => {
                        setPermDraft((current) =>
                          next
                            ? [...new Set([...current, permission])]
                            : current.filter((item) => item !== permission)
                        );
                      }}
                      disabled={savingPerms}
                    />
                  ))}
                  <View style={styles.rowWrap}>
                    <NativeButton
                      label={t('studio.media_permissions_save', 'Enregistrer les permissions')}
                      size="sm"
                      loading={savingPerms}
                      disabled={savingPerms || busyId !== null}
                      onPress={() => void savePermissions(member)}
                    />
                    <NativeButton
                      label={t('common.cancel', 'Annuler')}
                      size="sm"
                      variant="ghost"
                      disabled={savingPerms}
                      onPress={() => setPermTargetId(null)}
                    />
                  </View>
                </View>
              ) : null}
            </NativeCard>
          );
        })
      )}

      <NativeCard variant="outlined" padding="md" style={styles.card}>
        <NativeText variant="callout">
          {t('studio.media_role_guide_title', 'Ce que chaque rôle peut faire')}
        </NativeText>
        {ASSIGNABLE_ROLES.map((role) => (
          <View key={role} style={styles.roleGuideRow}>
            <NativeBadge label={roleLabel(role)} tone={roleTone(role)} />
            <NativeText variant="caption" tone="secondary" style={styles.flex}>
              {(ROLE_DEFAULT_PERMS[role] ?? []).length > 0
                ? (ROLE_DEFAULT_PERMS[role] ?? []).map(permissionLabel).join(' · ')
                : t('studio.media_role_viewer_none', 'Lecture seule du média')}
            </NativeText>
          </View>
        ))}
      </NativeCard>

      <NativeSheet
        visible={Boolean(roleTarget)}
        title={
          roleTarget
            ? t('studio.media_change_role_title', 'Rôle de {name}', {
                name: memberDisplayName(roleTarget),
              })
            : undefined
        }
        onClose={() => setRoleTarget(null)}
        cancelLabel={t('common.cancel', 'Annuler')}
        closeAccessibilityLabel={t('common.close', 'Fermer')}
        showCancel
        groups={[
          {
            items: ASSIGNABLE_ROLES.map((role) => ({
              key: role,
              label: roleLabel(role),
              icon: ROLE_ICONS[role],
              onPress: () => {
                const target = roleTarget;
                setRoleTarget(null);
                if (target) void changeRole(target, role);
              },
            })),
          },
        ]}
      />
    </>
  );
}

// ─── Onglet Invitations ──────────────────────────────────────────────

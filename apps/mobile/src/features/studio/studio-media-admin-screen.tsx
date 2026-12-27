// =====================================================================
// 👥 StudioMediaAdminScreen — équipe, invitations, clés API et audit média
// =====================================================================
// Coquille mince : chaque onglet vit dans .
// =====================================================================

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';

import {
  NativeButton,
  NativeCard,
  NativeEmptyState,
  NativeErrorState,
  NativeFilterChip,
  NativeLoadingState,
  NativeRoleBadge,
  NativeText,
  useNativeTheme,
} from '@/components/ui';
import { useAuth } from '@/features/auth/auth-provider';
import { useStudioWorkspace } from '@/features/studio/studio-context';
import { roleForBadge } from '@/features/studio/studio-workspace-meta';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';
import type { StudioMediaDetailResponse } from '@qoe/sdk/mobile';

import { ActivityTab } from './media-admin/activity-tab';
import { ApiKeysTab } from './media-admin/api-keys-tab';
import { InvitesTab } from './media-admin/invites-tab';
import {
  ROLE_DEFAULT_PERMS,
  effectivePermissions,
  roleLabel,
} from './media-admin/media-admin-helpers';
import { styles } from './media-admin/media-admin-styles';
import { PendingInvitesCard } from './media-admin/pending-invites-card';
import { TeamTab } from './media-admin/team-tab';
import { StudioScreenShell } from './studio-shell';

function StudioShell({ children }: { children: ReactNode }) {
  return (
    <StudioScreenShell
      title={t('studio.media_admin_title', 'Équipe & accès')}
      subtitle={t('studio.media_admin_subtitle', 'Gestion du média')}
    >
      {children}
    </StudioScreenShell>
  );
}

// ─── Invitations reçues (toujours accessibles, même hors média) ──────

type MediaAdminTab = 'team' | 'invites' | 'api-keys' | 'activity';

export function StudioMediaAdminScreen() {
  const { palette } = useNativeTheme();
  const queryClient = useQueryClient();
  const { session } = useAuth();
  const { mediaId, workspaceType, refreshWorkspaces } = useStudioWorkspace();
  const isMediaWorkspace = workspaceType === 'MEDIA' && Boolean(mediaId);
  const params = useLocalSearchParams<{ tab?: string }>();
  const requestedTab: MediaAdminTab =
    params.tab === 'invites' || params.tab === 'api-keys' || params.tab === 'activity'
      ? params.tab
      : 'team';
  const [tab, setTab] = useState<MediaAdminTab>(requestedTab);

  useEffect(() => {
    if (
      params.tab === 'team' ||
      params.tab === 'invites' ||
      params.tab === 'api-keys' ||
      params.tab === 'activity'
    ) {
      setTab(params.tab);
    }
  }, [params.tab]);
  const [refreshing, setRefreshing] = useState(false);

  const mediaQuery = useQuery({
    queryKey: ['studio', 'media-admin', 'detail', mediaId],
    enabled: isMediaWorkspace && Boolean(mediaId),
    queryFn: async () => {
      const res = await apiClient.getMedia(mediaId as string);
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
  });

  const myUserId = session?.user?.id ?? null;
  const detailResponse: StudioMediaDetailResponse | undefined = mediaQuery.data;
  const detail = detailResponse?.media;
  const myRole =
    detailResponse?.myRole ?? detail?.members.find((m) => m.user.id === myUserId)?.role ?? '';
  const canManageApiKeys = Boolean(detailResponse?.canManageApiKeys);
  const canViewAudit = Boolean(detailResponse?.canViewAudit);
  const ownMember = detail?.members.find((member) => member.user.id === myUserId);
  const ownPermissions = ownMember
    ? effectivePermissions(ownMember)
    : (ROLE_DEFAULT_PERMS[myRole] ?? []);
  const canManageMembers =
    Boolean(detail) &&
    (myRole === 'owner' ||
      (ownMember?.status === 'active' && ownPermissions.includes('media:manage_members')));

  const availableTabs = useMemo<{ key: MediaAdminTab; label: string }[]>(() => {
    const tabs: { key: MediaAdminTab; label: string }[] = [
      { key: 'team', label: t('studio.media_tab_team', 'Équipe') },
      { key: 'invites', label: t('studio.media_tab_invites', 'Invitations') },
    ];
    if (canManageApiKeys) {
      tabs.push({ key: 'api-keys', label: t('studio.media_tab_api_keys', 'Clés API') });
    }
    if (canViewAudit) {
      tabs.push({ key: 'activity', label: t('studio.media_tab_activity', 'Activité') });
    }
    return tabs;
  }, [canManageApiKeys, canViewAudit]);

  const activeTab = availableTabs.some((item) => item.key === tab) ? tab : 'team';

  async function refreshAll() {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['studio', 'media-admin'] }),
        refreshWorkspaces(),
      ]);
      playHaptic('Light');
    } finally {
      setRefreshing(false);
    }
  }

  async function onChanged() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['studio', 'media-admin', 'detail', mediaId] }),
      queryClient.invalidateQueries({ queryKey: ['studio', 'media-admin', 'audit', mediaId] }),
    ]);
  }

  return (
    <StudioShell>
      <PendingInvitesCard
        workspaceType={workspaceType}
        mediaId={mediaId}
        onRefreshWorkspaces={refreshWorkspaces}
      />

      {!isMediaWorkspace || !mediaId ? (
        <NativeCard variant="outlined" padding="md" style={styles.card}>
          <NativeEmptyState
            title={t('studio.media_admin_personal_title', 'Sélectionnez un média')}
            message={t(
              'studio.media_admin_personal_message',
              'L’équipe, les invitations, les clés API et le journal d’activité concernent un média. Choisissez un espace média dans le studio ou créez-en un.'
            )}
            action={{
              label: t('studio.shortcut_media_create', 'Créer un média'),
              onPress: () => router.push('/studio/media-create' as Href),
              variant: 'secondary',
            }}
          />
          <NativeButton
            label={t('studio.media_admin_back', 'Retour au studio')}
            variant="ghost"
            onPress={() => router.push('/studio' as Href)}
            fullWidth
          />
        </NativeCard>
      ) : mediaQuery.isPending ? (
        <NativeLoadingState label={t('studio.media_admin_loading', 'Chargement du média…')} />
      ) : mediaQuery.isError || !detail || !detailResponse ? (
        <NativeErrorState
          message={
            mediaQuery.error instanceof Error
              ? mediaQuery.error.message
              : t('studio.media_admin_error', 'Impossible de charger ce média.')
          }
          onRetry={() => void mediaQuery.refetch()}
          retryLabel={t('studio.retry', 'Réessayer')}
        />
      ) : (
        <>
          <View
            style={[
              styles.summaryCard,
              { backgroundColor: palette.creatorSurface, borderColor: palette.creatorBorder },
            ]}
          >
            <View style={styles.memberHeader}>
              <View style={styles.flex}>
                <NativeText variant="heading">{detail.publisher.name}</NativeText>
                <NativeText variant="footnote" tone="secondary">
                  {t(
                    'studio.media_admin_summary',
                    'Votre rôle : {role} · {members} membre(s) · {articles} article(s)',
                    {
                      role: roleLabel(myRole),
                      members: String(detail.members.length),
                      articles: String(detail.publisher._count?.articles ?? 0),
                    }
                  )}
                </NativeText>
              </View>
            </View>
            <View style={styles.rowWrap}>
              <NativeButton
                label={t('studio.media_admin_refresh', 'Actualiser')}
                size="sm"
                variant="outline"
                loading={refreshing}
                disabled={refreshing}
                onPress={() => void refreshAll()}
              />
              <NativeButton
                label={t('studio.media_admin_settings', 'Réglages du média')}
                size="sm"
                variant="ghost"
                onPress={() => router.push('/studio/settings' as Href)}
              />
            </View>
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityRole="tablist">
            <View style={styles.rowChips}>
              {availableTabs.map((item) => (
                <NativeFilterChip
                  key={item.key}
                  label={item.label}
                  selected={activeTab === item.key}
                  tone="monochrome"
                  onPress={() => {
                    playHaptic('Selection');
                    setTab(item.key);
                  }}
                />
              ))}
            </View>
          </ScrollView>

          {activeTab === 'team' ? (
            <TeamTab
              mediaId={detail.id}
              detail={detail}
              canManageMembers={canManageMembers}
              myUserId={myUserId}
              onChanged={onChanged}
            />
          ) : null}
          {activeTab === 'invites' ? (
            <InvitesTab
              mediaId={detail.id}
              detail={detail}
              canManageMembers={canManageMembers}
              onChanged={onChanged}
            />
          ) : null}
          {activeTab === 'api-keys' ? (
            <ApiKeysTab
              mediaId={detail.id}
              canManageApiKeys={canManageApiKeys}
              onChanged={onChanged}
            />
          ) : null}
          {activeTab === 'activity' ? (
            <ActivityTab mediaId={detail.id} canViewAudit={canViewAudit} />
          ) : null}
        </>
      )}
    </StudioShell>
  );
}

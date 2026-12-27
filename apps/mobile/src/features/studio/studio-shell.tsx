// =====================================================================
// 🎛️ Hub Créateur mobile — coquille unifiée (sans indigo, sans 2e Drawer)
// =====================================================================
// La facette Créateur vit dans la MÊME app Qoe que la lecture : même fond
// OLED (`#000` / `#FFF`), même accent vermillon, même `CustomSubHeader`
// en verre avec retour natif (swipe-back / Predictive Back). Le sélecteur
// d'espace de travail (`CreatorWorkspacePill`) ouvre une `NativeSheet`
// 100 % Lucide listant profil personnel, médias (avec `NativeRoleBadge`),
// invitations reçues et « + Créer une publication média ».
// =====================================================================

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useSegments, type Href } from 'expo-router';
import { Check, ChevronDown, Plus, Sparkles } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useDrawer } from '@/components/drawer/drawer-context';
import { CustomSubHeader } from '@/components/header/CustomSubHeader';
import { isStudioRootRoute } from '@/components/navigation/bottom-chrome-policy';
import {
  NATIVE_RADII,
  NativeAvatar,
  NativeButton,
  NativeGlassSurface,
  NativeRoleBadge,
  NativeScreen,
  NativeSheet,
  NativeText,
  Toast,
  useNativeTheme,
} from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useStudioWorkspace, type StudioWorkspaceItem } from '@/features/studio/studio-context';
import {
  roleForBadge,
  workspaceRoleLabel,
  workspaceUser,
} from '@/features/studio/studio-workspace-meta';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';
import type { StudioPendingMediaInvite } from '@qoe/sdk/mobile';

export interface StudioScreenShellProps {
  title: string;
  subtitle?: string;
  children: ReactNode;
  /** Désactive le scroll interne (écrans avec leur propre liste). */
  scroll?: boolean;
  headerRight?: ReactNode;
  /** Remplace le titre centré par un composant libre (ex. `CreatorWorkspacePill`). */
  centerComponent?: ReactNode;
  /** Affiche `CreatorWorkspacePill` dans l'en-tête à la place du titre texte. */
  useWorkspacePill?: boolean;
  /** Callback retour personnalisé (sinon `router.back()` / `backTo`). */
  onBackPress?: () => void;
  /** Route de repli si la pile de navigation ne peut pas reculer. */
  backTo?: Href;
  contentContainerStyle?: { paddingTop?: number; paddingBottom?: number; gap?: number };
  keyboardShouldPersistTaps?: 'always' | 'never' | 'handled';
}

export function CreatorWorkspacePill() {
  const { palette, scheme } = useNativeTheme();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { me, workspaces, selectedWorkspace, selectWorkspace, refreshWorkspaces } =
    useStudioWorkspace();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [acceptingId, setAcceptingId] = useState<string | null>(null);

  const invitesQuery = useQuery({
    queryKey: ['studio', 'media-admin', 'pending'],
    enabled: sheetOpen,
    staleTime: 15_000,
    queryFn: async () => {
      const res = await apiClient.listPendingMediaInvites();
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
  });

  const pendingInvites = invitesQuery.data?.items ?? [];

  const workspaceLabel =
    selectedWorkspace?.name ||
    selectedWorkspace?.slug ||
    me?.name ||
    t('studio.workspace_default', 'Ma publication');

  const switchWorkspace = (workspace: StudioWorkspaceItem) => {
    playHaptic('Selection');
    selectWorkspace(workspace.id);
    setSheetOpen(false);
  };

  const acceptInvite = async (invite: StudioPendingMediaInvite) => {
    if (acceptingId) return;
    setAcceptingId(invite.mediaId);
    try {
      const res = await apiClient.acceptMediaInvite(invite.mediaId);
      if (!res.ok) {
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
        refreshWorkspaces(),
      ]);
      selectWorkspace(invite.mediaId);
      setSheetOpen(false);
    } catch (err) {
      Toast.show(
        err instanceof Error
          ? err.message
          : t('studio.media_invite_accept_error', 'Impossible d’accepter cette invitation.'),
        'error'
      );
    } finally {
      setAcceptingId(null);
    }
  };

  return (
    <>
      <Pressable
        onPress={() => {
          playHaptic('Light');
          setSheetOpen(true);
        }}
        accessibilityRole="button"
        accessibilityLabel={t('studio.workspace_switch', 'Changer d’espace de travail')}
        style={({ pressed }) => [styles.pillPressable, pressed ? { opacity: 0.78 } : null]}
      >
        <NativeGlassSurface
          tier="chrome"
          borderRadius={NATIVE_RADII.pill}
          colorScheme={scheme}
          interactive
          style={styles.pillSurface}
        >
          <NativeAvatar
            user={workspaceUser(selectedWorkspace, me?.name ?? undefined)}
            size="tab"
            type={selectedWorkspace?.type ?? 'PERSONAL'}
          />
          <NativeText variant="footnoteStrong" numberOfLines={1} style={styles.pillText}>
            {workspaceLabel}
          </NativeText>
          <ChevronDown size={14} color={palette.textSecondary} strokeWidth={2.2} />
        </NativeGlassSurface>
      </Pressable>

      <NativeSheet
        visible={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title={t('studio.workspace_title', 'Espace de publication')}
        subtitle={t(
          'studio.workspace_sheet_subtitle',
          'Basculez entre votre profil personnel et vos médias'
        )}
        bottomInset={insets.bottom}
        cancelLabel={t('common.cancel', 'Annuler')}
        closeAccessibilityLabel={t('common.close', 'Fermer')}
        showCancel
      >
        <View
          style={[styles.sheetCard, { backgroundColor: palette.card, borderColor: palette.border }]}
        >
          {workspaces.map((workspace, index) => {
            const active = workspace.id === selectedWorkspace?.id;
            const role = workspace.type === 'MEDIA' ? roleForBadge(workspace.role) : null;
            const label =
              workspace.name || workspace.slug || t('studio.workspace_default', 'Ma publication');
            return (
              <View key={workspace.id}>
                {index > 0 ? (
                  <View style={[styles.sheetDivider, { backgroundColor: palette.border }]} />
                ) : null}
                <Pressable
                  onPress={() => switchWorkspace(workspace)}
                  android_ripple={{ color: palette.scrim, borderless: false }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={label}
                  style={({ pressed }) => [
                    styles.workspaceRow,
                    pressed ? { backgroundColor: palette.surfaceSelected } : null,
                  ]}
                >
                  <NativeAvatar
                    user={workspaceUser(workspace, me?.name ?? undefined)}
                    size="sm"
                    type={workspace.type}
                  />
                  <View style={styles.workspaceInfo}>
                    <NativeText variant="callout" numberOfLines={1}>
                      {label}
                    </NativeText>
                    <View style={styles.workspaceMeta}>
                      <NativeText variant="caption" tone="secondary" numberOfLines={1}>
                        {workspace.type === 'MEDIA'
                          ? workspaceRoleLabel(workspace.role)
                          : t('studio.workspace_personal', 'Profil personnel')}
                      </NativeText>
                      {role ? (
                        <NativeRoleBadge role={role} label={workspaceRoleLabel(workspace.role)} />
                      ) : null}
                    </View>
                  </View>
                  {active ? <Check size={18} color={palette.primary} strokeWidth={2.4} /> : null}
                </Pressable>
              </View>
            );
          })}
        </View>

        {pendingInvites.length > 0 ? (
          <View style={styles.invitesSection}>
            <NativeText variant="overline" tone="secondary" style={styles.sectionLabel}>
              {t('studio.workspace_pending_invites', 'Invitations reçues').toLocaleUpperCase()}
            </NativeText>
            <View
              style={[
                styles.sheetCard,
                { backgroundColor: palette.creatorSurface, borderColor: palette.creatorBorder },
              ]}
            >
              {pendingInvites.map((invite, index) => (
                <View key={invite.mediaId}>
                  {index > 0 ? (
                    <View
                      style={[styles.sheetDivider, { backgroundColor: palette.creatorBorder }]}
                    />
                  ) : null}
                  <View style={styles.inviteRow}>
                    <Sparkles size={16} color={palette.primary} strokeWidth={2} />
                    <View style={styles.workspaceInfo}>
                      <NativeText variant="footnoteStrong" numberOfLines={1}>
                        {invite.mediaName ||
                          t('studio.media_invite_default_name', 'Publication média')}
                      </NativeText>
                      <NativeText variant="caption" tone="secondary" numberOfLines={1}>
                        {workspaceRoleLabel(invite.role)}
                      </NativeText>
                    </View>
                    <NativeButton
                      label={t('studio.media_invite_accept', 'Accepter')}
                      size="sm"
                      variant="primary"
                      loading={acceptingId === invite.mediaId}
                      disabled={Boolean(acceptingId)}
                      onPress={() => void acceptInvite(invite)}
                    />
                  </View>
                </View>
              ))}
            </View>
          </View>
        ) : null}

        <Pressable
          onPress={() => {
            setSheetOpen(false);
            router.push('/studio/media-create' as Href);
          }}
          accessibilityRole="button"
          accessibilityLabel={t('studio.workspace_create_media', 'Créer une publication média')}
          style={({ pressed }) => [
            styles.createMediaRow,
            {
              backgroundColor: pressed ? palette.surfaceSelected : palette.card,
              borderColor: palette.border,
            },
          ]}
        >
          <View style={[styles.createIcon, { backgroundColor: palette.primarySoft }]}>
            <Plus size={16} color={palette.primary} strokeWidth={2.3} />
          </View>
          <NativeText variant="callout" color={palette.primary}>
            {t('studio.workspace_create_media', 'Créer une publication média')}
          </NativeText>
        </Pressable>
      </NativeSheet>
    </>
  );
}

export function StudioScreenShell({
  title,
  subtitle,
  children,
  scroll = true,
  headerRight,
  centerComponent,
  useWorkspacePill = false,
  onBackPress,
  backTo,
  contentContainerStyle,
  keyboardShouldPersistTaps = 'handled',
}: StudioScreenShellProps) {
  const { palette } = useNativeTheme();
  const insets = useSafeAreaInsets();
  const segments = useSegments();
  const { openDrawer } = useDrawer();
  const { me, selectedWorkspace } = useStudioWorkspace();
  const isRootTab = isStudioRootRoute(segments);
  const headerOffset = insets.top + 62;

  const handleBack = () => {
    if (onBackPress) {
      onBackPress();
      return;
    }
    if (router.canGoBack()) {
      router.back();
      return;
    }
    if (backTo) {
      router.replace(backTo);
      return;
    }
    router.replace('/(tabs)/profile' as Href);
  };

  return (
    <View style={[styles.root, { backgroundColor: palette.background }]}>
      <NativeScreen
        scroll={scroll}
        edges={['bottom']}
        padded
        style={{ backgroundColor: palette.background }}
        contentContainerStyle={[
          styles.content,
          { paddingTop: contentContainerStyle?.paddingTop ?? headerOffset },
          scroll
            ? { paddingBottom: contentContainerStyle?.paddingBottom ?? (isRootTab ? 116 : 96) }
            : null,
          contentContainerStyle?.gap !== undefined ? { gap: contentContainerStyle.gap } : null,
        ]}
        scrollProps={{ keyboardShouldPersistTaps }}
      >
        {children}
      </NativeScreen>

      <CustomSubHeader
        title={useWorkspacePill ? undefined : title}
        subtitle={useWorkspacePill ? undefined : subtitle}
        hideBackButton={isRootTab && !onBackPress}
        leftComponent={
          isRootTab && !onBackPress ? (
            <Pressable
              onPress={openDrawer}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={t('tabs.menu', 'Ouvrir le menu')}
              style={({ pressed }) => [pressed ? { opacity: 0.78 } : null]}
            >
              <NativeAvatar
                user={workspaceUser(selectedWorkspace, me?.name ?? undefined)}
                size="sm"
                type={selectedWorkspace?.type ?? 'PERSONAL'}
              />
            </Pressable>
          ) : undefined
        }
        centerComponent={
          centerComponent ?? (useWorkspacePill ? <CreatorWorkspacePill /> : undefined)
        }
        rightComponent={headerRight}
        onBackPress={handleBack}
      />
    </View>
  );
}

/** Alias cible V2 : la facette Créateur vit dans la même app Qoe. */
export const CreatorScreenShell = StudioScreenShell;

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  content: {
    gap: Spacing.md,
  },
  pillPressable: {
    maxWidth: 224,
  },
  pillSurface: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 40,
    paddingLeft: 6,
    paddingRight: 12,
  },
  pillText: {
    flexShrink: 1,
    maxWidth: 140,
  },
  sheetCard: {
    borderRadius: NATIVE_RADII.lg,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  sheetDivider: {
    height: StyleSheet.hairlineWidth,
    marginHorizontal: 14,
  },
  workspaceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 56,
  },
  workspaceInfo: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  workspaceMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  invitesSection: {
    gap: 6,
  },
  sectionLabel: {
    paddingHorizontal: 6,
  },
  inviteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  createMediaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: NATIVE_RADII.lg,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    minHeight: 52,
  },
  createIcon: {
    width: 28,
    height: 28,
    borderRadius: NATIVE_RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

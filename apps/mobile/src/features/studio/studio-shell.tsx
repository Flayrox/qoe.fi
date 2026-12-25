// =====================================================================
// 🎛️ Studio mobile — coquille dédiée (« une autre app »)
// =====================================================================
// Le mode studio a sa propre navigation : accent indigo, fond de canevas
// distinct, en-tête compact avec sélecteur d'espace de travail, et un tiroir
// studio complet (sections du studio web adaptées au mobile) + retour clair
// vers l'app de lecture. Les écrans studio ne déclarent plus leur propre
// en-tête ni leur propre liste de raccourcis : ils passent tous par ici.
// =====================================================================

import { router, useLocalSearchParams, usePathname, type Href } from 'expo-router';
import {
  ArrowLeft,
  BookOpen,
  Building2,
  CalendarDays,
  ChevronDown,
  FileText,
  FolderTree,
  Images,
  KeyRound,
  LayoutDashboard,
  Menu,
  MessageSquare,
  Settings,
  SquarePen,
  Users,
  UsersRound,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { LogoSymbol } from '@qoe/brand/native';
import {
  ActionSheet,
  NativeAccentProvider,
  NativeAvatar,
  NativeIconButton,
  NativeScreen,
  NativeText,
  NativeUserIdentity,
  useNativeTheme,
  type NativeRole,
} from '@/components/ui';
import { useStudioWorkspace, type StudioWorkspaceItem } from '@/features/studio/studio-context';
import {
  getStudioNavGroups,
  getStudioNavIconKey,
  isStudioNavItemActive,
  resolveStudioRoleKey,
  type StudioNavIconKey,
} from '@/features/studio/studio-nav';
import { t } from '@/lib/i18n';
import { Spacing } from '@/constants/theme';

const STUDIO_ICONS: Record<StudioNavIconKey, LucideIcon> = {
  LayoutDashboard,
  FileText,
  SquarePen,
  CalendarDays,
  Images,
  FolderTree,
  Users,
  Wallet,
  MessageSquare,
  UsersRound,
  KeyRound,
  Building2,
  Settings,
};

function workspaceUser(workspace: StudioWorkspaceItem | null, fallback?: string) {
  if (!workspace) {
    return { name: fallback ?? 'Studio', username: null, type: 'PERSONAL' };
  }
  return {
    id: workspace.id,
    name: workspace.name || workspace.slug || fallback || 'Studio',
    username: workspace.slug ?? null,
    logoUrl: workspace.logoUrl ?? null,
    type: workspace.type,
  };
}

function roleForBadge(role?: string | null): NativeRole | null {
  const key = resolveStudioRoleKey(role);
  if (!key) return null;
  // Le badge « admin » est réservé au superadmin ; un admin média est « Propriétaire ».
  return key === 'admin' ? 'owner' : key;
}

function workspaceRoleLabel(role?: string | null): string {
  switch (resolveStudioRoleKey(role)) {
    case 'owner':
      return t('studio.workspace_role_owner', 'Propriétaire');
    case 'admin':
      return t('studio.workspace_role_admin', 'Administrateur');
    case 'editor':
      return t('studio.workspace_role_editor', 'Éditeur');
    case 'writer':
      return t('studio.workspace_role_writer', 'Auteur');
    case 'viewer':
      return t('studio.workspace_role_viewer', 'Lecteur');
    default:
      return t('studio.workspace_media_short', 'Média');
  }
}

export interface StudioScreenShellProps {
  title: string;
  subtitle?: string;
  children: ReactNode;
  /** Désactive le scroll interne (écrans avec leur propre liste). */
  scroll?: boolean;
  headerRight?: ReactNode;
  /** Affiche un bouton retour vers cet écran (éditeur, sous-écrans). */
  backTo?: Href;
  contentContainerStyle?: { paddingTop?: number; paddingBottom?: number; gap?: number };
  keyboardShouldPersistTaps?: 'always' | 'never' | 'handled';
}

export function StudioScreenShell({
  title,
  subtitle,
  children,
  scroll = true,
  headerRight,
  backTo,
  contentContainerStyle,
  keyboardShouldPersistTaps = 'handled',
}: StudioScreenShellProps) {
  return (
    <NativeAccentProvider accent="studio">
      <StudioShellFrame
        title={title}
        subtitle={subtitle}
        scroll={scroll}
        headerRight={headerRight}
        backTo={backTo}
        contentContainerStyle={contentContainerStyle}
        keyboardShouldPersistTaps={keyboardShouldPersistTaps}
      >
        {children}
      </StudioShellFrame>
    </NativeAccentProvider>
  );
}

function StudioShellFrame({
  title,
  subtitle,
  children,
  scroll,
  headerRight,
  backTo,
  contentContainerStyle,
  keyboardShouldPersistTaps,
}: StudioScreenShellProps) {
  const { palette } = useNativeTheme();
  const pathname = usePathname();
  const params = useLocalSearchParams<{ tab?: string }>();
  const {
    me,
    workspaces,
    selectedWorkspace,
    selectWorkspace,
    workspaceType,
    isLoading,
    isCreator,
  } = useStudioWorkspace();
  const { width } = useWindowDimensions();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [workspaceOpen, setWorkspaceOpen] = useState(false);

  const activeTab = typeof params.tab === 'string' ? params.tab : null;
  const groups = getStudioNavGroups(workspaceType);
  const currentWorkspace = selectedWorkspace;
  const workspaceLabel =
    currentWorkspace?.name ||
    currentWorkspace?.slug ||
    t('studio.workspace_default', 'Ma publication');
  const drawerWidth = Math.min(344, Math.round(width * 0.86));

  const closeDrawer = () => setDrawerOpen(false);

  const goToReader = () => {
    closeDrawer();
    router.replace('/' as Href);
  };

  const goTo = (path: string) => {
    closeDrawer();
    router.push(path as Href);
  };

  const switchWorkspace = (workspace: StudioWorkspaceItem) => {
    selectWorkspace(workspace.id);
    setWorkspaceOpen(false);
  };

  return (
    <View style={[styles.root, { backgroundColor: palette.sidebar }]}>
      {/* ─── En-tête studio : compact, titre centré, sélecteur d'espace ─── */}
      <SafeAreaView edges={['top']} style={{ backgroundColor: palette.sidebar }}>
        <View
          style={[
            styles.topBar,
            {
              backgroundColor: palette.glass,
              borderBottomColor: palette.glassBorder,
            },
          ]}
        >
          {backTo ? (
            <NativeIconButton
              variant="glass"
              size="md"
              accessibilityLabel={t('common.back', 'Retour')}
              onPress={() => {
                if (router.canGoBack()) router.back();
                else router.replace(backTo);
              }}
              icon={<ArrowLeft size={20} color={palette.text} strokeWidth={2.1} />}
            />
          ) : (
            <NativeIconButton
              variant="glass"
              size="md"
              accessibilityLabel={t('studio.menu_open', 'Ouvrir le menu du studio')}
              onPress={() => setDrawerOpen(true)}
              icon={<Menu size={20} color={palette.text} strokeWidth={2.1} />}
            />
          )}

          <View style={styles.topCenter} pointerEvents="box-none">
            <NativeText variant="subheading" numberOfLines={1} align="center">
              {title}
            </NativeText>
            {subtitle ? (
              <NativeText variant="micro" tone="secondary" numberOfLines={1} align="center">
                {subtitle}
              </NativeText>
            ) : null}
          </View>

          <View style={styles.topRight}>
            {headerRight}
            {selectedWorkspace ? (
              <Pressable
                onPress={() => setWorkspaceOpen(true)}
                accessibilityRole="button"
                accessibilityLabel={t('studio.workspace_switch', 'Changer d’espace de travail')}
                style={({ pressed }) => [
                  styles.workspaceChip,
                  {
                    backgroundColor: palette.card,
                    borderColor: palette.border,
                    opacity: pressed ? 0.75 : 1,
                  },
                ]}
              >
                <NativeAvatar
                  user={workspaceUser(selectedWorkspace, me?.name ?? undefined)}
                  size="xs"
                  sizeNumber={26}
                  type={selectedWorkspace.type}
                />
                <NativeText
                  variant="footnoteStrong"
                  numberOfLines={1}
                  style={styles.workspaceChipText}
                >
                  {workspaceLabel}
                </NativeText>
                <ChevronDown size={14} color={palette.textSecondary} strokeWidth={2.2} />
              </Pressable>
            ) : workspaces.length > 0 ? null : null}
          </View>
        </View>
      </SafeAreaView>

      {/* ─── Contenu ─── */}
      <NativeScreen
        scroll={scroll}
        edges={['bottom']}
        padded
        style={{ backgroundColor: palette.sidebar }}
        contentContainerStyle={[
          styles.content,
          scroll ? { paddingBottom: 96 } : null,
          contentContainerStyle,
        ]}
        scrollProps={{ keyboardShouldPersistTaps }}
      >
        {children}
      </NativeScreen>

      {/* ─── Tiroir studio (autre app) ─── */}
      <Modal
        visible={drawerOpen}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={closeDrawer}
      >
        <View style={[styles.drawerOverlay, { backgroundColor: palette.overlay }]}>
          <Pressable
            style={styles.drawerBackdrop}
            onPress={closeDrawer}
            accessibilityLabel={t('studio.menu_close', 'Fermer le menu du studio')}
          />
          <SafeAreaView
            edges={['top', 'bottom']}
            style={[
              styles.drawerPanel,
              {
                width: drawerWidth,
                backgroundColor: palette.sidebar,
                borderRightColor: palette.border,
              },
            ]}
          >
            <View style={styles.drawerHeader}>
              <View style={styles.drawerBrand}>
                <LogoSymbol size={26} color={palette.primary} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <NativeText variant="overline" tone="brand" scale={false}>
                    QOE STUDIO
                  </NativeText>
                  <NativeText variant="caption" tone="secondary" numberOfLines={1}>
                    {t('studio.drawer_tagline', 'Gestion de publication')}
                  </NativeText>
                </View>
              </View>
              <NativeIconButton
                variant="filled"
                size="sm"
                accessibilityLabel={t('studio.menu_close', 'Fermer le menu du studio')}
                onPress={closeDrawer}
                icon={<X size={17} color={palette.text} strokeWidth={2.2} />}
              />
            </View>

            <ScrollView
              style={styles.drawerScroll}
              contentContainerStyle={styles.drawerScrollContent}
              showsVerticalScrollIndicator={false}
            >
              {/* Espace de travail courant */}
              {selectedWorkspace ? (
                <Pressable
                  onPress={() => setWorkspaceOpen(true)}
                  accessibilityRole="button"
                  accessibilityLabel={t('studio.workspace_switch', 'Changer d’espace de travail')}
                  style={({ pressed }) => [
                    styles.drawerWorkspace,
                    {
                      backgroundColor: pressed ? palette.backgroundSelected : palette.card,
                      borderColor: palette.border,
                    },
                  ]}
                >
                  <NativeUserIdentity
                    user={workspaceUser(selectedWorkspace, me?.name ?? undefined)}
                    size="sm"
                    handle="below"
                    verified={false}
                    role={roleForBadge(selectedWorkspace.role)}
                    roleLabel={
                      selectedWorkspace.type === 'MEDIA'
                        ? t('studio.workspace_media_badge', 'Membre du média')
                        : undefined
                    }
                    style={styles.workspaceIdentity}
                  />
                  <ChevronDown size={16} color={palette.textSecondary} strokeWidth={2} />
                </Pressable>
              ) : null}

              {/* Retour à l'app de lecture */}
              <Pressable
                onPress={goToReader}
                accessibilityRole="button"
                accessibilityLabel={t('studio.back_to_reader', 'Retour à l’app de lecture')}
                style={({ pressed }) => [
                  styles.readerRow,
                  {
                    backgroundColor: pressed ? palette.backgroundSelected : palette.card,
                    borderColor: palette.border,
                  },
                ]}
              >
                <View style={[styles.navIcon, { backgroundColor: palette.primarySoft }]}>
                  <BookOpen size={18} color={palette.primary} strokeWidth={2} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <NativeText variant="callout" numberOfLines={1}>
                    {t('studio.back_to_reader', 'Retour à l’app de lecture')}
                  </NativeText>
                  <NativeText variant="caption" tone="secondary" numberOfLines={1}>
                    {t('studio.back_to_reader_hint', 'Fil, profils et articles')}
                  </NativeText>
                </View>
                <ArrowLeft size={16} color={palette.textTertiary} strokeWidth={2} />
              </Pressable>

              {/* Sections studio */}
              {isCreator || isLoading ? (
                groups.map((group) => (
                  <View key={group.key} style={styles.navGroup}>
                    <NativeText variant="overline" tone="secondary" style={styles.navGroupTitle}>
                      {t(group.titleKey, group.titleFallback).toLocaleUpperCase('fr-FR')}
                    </NativeText>
                    {group.items.map((item) => {
                      const active = isStudioNavItemActive(item.path, pathname, activeTab);
                      const Icon = STUDIO_ICONS[getStudioNavIconKey(item.iconName)];
                      return (
                        <Pressable
                          key={item.id}
                          onPress={() => goTo(item.path)}
                          accessibilityRole="button"
                          accessibilityState={{ selected: active }}
                          accessibilityLabel={item.defaultLabel}
                          style={({ pressed }) => [
                            styles.navRow,
                            {
                              backgroundColor: active
                                ? palette.primarySoft
                                : pressed
                                  ? palette.scrim
                                  : 'transparent',
                            },
                          ]}
                        >
                          <View
                            style={[
                              styles.navIcon,
                              {
                                backgroundColor: active ? palette.card : palette.backgroundElement,
                              },
                            ]}
                          >
                            <Icon
                              size={18}
                              color={active ? palette.primary : palette.textSecondary}
                              strokeWidth={active ? 2.3 : 1.9}
                            />
                          </View>
                          <NativeText
                            variant={active ? 'callout' : 'footnote'}
                            color={active ? palette.primary : palette.text}
                            numberOfLines={1}
                            style={{ flex: 1 }}
                          >
                            {item.defaultLabel}
                          </NativeText>
                          {active ? (
                            <View
                              style={[styles.activeDot, { backgroundColor: palette.primary }]}
                            />
                          ) : null}
                        </Pressable>
                      );
                    })}
                  </View>
                ))
              ) : (
                <View
                  style={[
                    styles.restrictedCard,
                    { backgroundColor: palette.card, borderColor: palette.border },
                  ]}
                >
                  <NativeText variant="callout">
                    {t('studio.restricted_title', 'Espace auteur')}
                  </NativeText>
                  <NativeText variant="caption" tone="secondary">
                    {t(
                      'studio.restricted_message',
                      'Le studio est réservé aux comptes créateurs et administrateurs.'
                    )}
                  </NativeText>
                </View>
              )}
            </ScrollView>

            {/* Compte unifié */}
            {me ? (
              <Pressable
                onPress={() => {
                  closeDrawer();
                  router.push('/settings' as Href);
                }}
                accessibilityRole="button"
                accessibilityLabel={me.name || me.username || 'Compte'}
                style={({ pressed }) => [
                  styles.drawerAccount,
                  {
                    borderTopColor: palette.border,
                    backgroundColor: pressed ? palette.scrim : 'transparent',
                  },
                ]}
              >
                <NativeUserIdentity
                  user={{
                    id: me.id,
                    name: me.name,
                    username: me.username,
                    logoUrl: me.logoUrl,
                    isCertified: me.isCertified,
                    type: 'PERSONAL',
                  }}
                  size="sm"
                  handle="below"
                  role={
                    me.role === 'superadmin' || me.role === 'ADMIN'
                      ? 'admin'
                      : me.role === 'creator'
                        ? 'author'
                        : null
                  }
                  style={{ flex: 1 }}
                />
                <Settings size={16} color={palette.textTertiary} strokeWidth={2} />
              </Pressable>
            ) : null}
          </SafeAreaView>
        </View>
      </Modal>

      {/* ─── Sélecteur d'espace de travail ─── */}
      <ActionSheet
        visible={workspaceOpen}
        title={t('studio.workspace_title', 'Espace de travail')}
        onClose={() => setWorkspaceOpen(false)}
        groups={[
          {
            items: workspaces.map((workspace) => ({
              key: workspace.id,
              label:
                (workspace.name ||
                  workspace.slug ||
                  t('studio.workspace_default', 'Ma publication')) +
                (workspace.type === 'MEDIA' ? ` · ${workspaceRoleLabel(workspace.role)}` : ''),
              icon: { ios: 'building.2', android: 'business', web: 'business' } as const,
              onPress: () => switchWorkspace(workspace),
            })),
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 54,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  topCenter: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  topRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  workspaceChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 38,
    paddingLeft: 4,
    paddingRight: 9,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    maxWidth: 156,
  },
  workspaceChipText: {
    flexShrink: 1,
    maxWidth: 84,
  },
  content: {
    paddingTop: Spacing.sm,
    gap: Spacing.md,
  },
  drawerOverlay: {
    flex: 1,
    flexDirection: 'row',
  },
  drawerBackdrop: {
    flex: 1,
  },
  drawerPanel: {
    height: '100%',
    borderRightWidth: StyleSheet.hairlineWidth,
  },
  drawerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 14,
  },
  drawerBrand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    minWidth: 0,
  },
  drawerScroll: {
    flex: 1,
  },
  drawerScrollContent: {
    paddingHorizontal: 14,
    paddingBottom: 20,
    gap: 12,
  },
  drawerWorkspace: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
  },
  workspaceIdentity: {
    flex: 1,
  },
  readerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
  },
  navGroup: {
    gap: 2,
    paddingTop: 4,
  },
  navGroupTitle: {
    marginLeft: 10,
    marginBottom: 6,
  },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    minHeight: 46,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 14,
  },
  navIcon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  restrictedCard: {
    gap: 4,
    padding: 14,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
  },
  drawerAccount: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});

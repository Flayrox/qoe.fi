import { routes } from '@qoe/config/routes';
import type { SurfaceDescriptor } from '@qoe/config/surfaces';
import { router, usePathname, type Href } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import {
  ArrowLeft,
  Bell,
  Bookmark,
  ChartColumn,
  Check,
  ChevronRight,
  Circle,
  Clock,
  Compass,
  CreditCard,
  Ellipsis,
  History,
  Home,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Mail,
  Plus,
  Search,
  Settings,
  UserPlus,
  UserRound,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useDrawer } from '@/components/drawer/drawer-context';
import {
  NativeAvatar,
  NativeSheet,
  NativeText,
  NativeUserHandle,
  Toast,
  useNativeTheme,
  type NativeSheetGroup,
} from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { AddAccountModal } from '@/features/auth/add-account-modal';
import { useAuth } from '@/features/auth/auth-provider';
import { getMobileNavEntries } from '@/features/sidebar/mobile-nav';
import { useStudioWorkspace } from '@/features/studio/studio-context';
import { getCreatorHubPillars, getStudioNavIconKey } from '@/features/studio/studio-nav';
import { STUDIO_NAV_ICONS } from '@/features/studio/studio-nav-icons';
import { workspaceRoleLabel, workspaceUser } from '@/features/studio/studio-workspace-meta';
import { useMe } from '@/hooks/use-me';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

interface NavItem {
  key: string;
  label: string;
  surface: SurfaceDescriptor;
  icon: LucideIcon;
  onPress: () => void;
  badge?: string;
}

// 🎨 Présentation uniquement : le manifeste nomme l'icône, le mobile choisit
// son composant Lucide (même famille, même graisse partout). Aucun libellé ni
// chemin de navigation ne vit ici.
const MOBILE_NAV_ICONS: Record<string, LucideIcon> = {
  CircleUserRound: UserRound,
  BarChart3: ChartColumn,
  Bell,
  Bookmark,
  Clock,
  History,
  Compass,
  CreditCard,
  Home,
  LayoutDashboard,
  Mail,
  Search,
  Settings,
  Users,
  Wallet,
  LifeBuoy,
};

export function Sidebar() {
  const { palette } = useNativeTheme();
  const { workspaces, selectedWorkspace, selectWorkspace, isCreator } = useStudioWorkspace();
  const pathname = usePathname();
  const isInStudioFacet = pathname.startsWith('/studio');
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { closeDrawer } = useDrawer();
  const {
    session,
    signOut,
    signOutAll,
    savedAccounts,
    switchAccount,
    removeAccount,
    updateCurrentAccountMeta,
  } = useAuth();
  const { data: me } = useMe();

  const sidebarWidth = Math.min(width * 0.78, 340);

  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [addAccountModalOpen, setAddAccountModalOpen] = useState(false);
  const [addAccountMode, setAddAccountMode] = useState<'signin' | 'signup'>('signin');

  const user = session?.user;
  const currentUserId = user?.id;
  const fullName = me?.name || (user?.user_metadata?.full_name as string | undefined);
  const username = me?.username || (user?.user_metadata?.username as string | undefined);
  const profileHandle = username || me?.publisherId || user?.id || 'me';
  const displayHandle = username || user?.email?.split('@')[0] || 'me';
  const displayName = fullName || username || user?.email?.split('@')[0] || 'Utilisateur';

  useEffect(() => {
    if (me && session) {
      updateCurrentAccountMeta({
        name: me.name || undefined,
        username: me.username || undefined,
        avatarUrl: me.logoUrl || undefined,
        isCertified: me.isCertified,
      });
    }
  }, [me, session, updateCurrentAccountMeta]);

  const secondaryAccounts = savedAccounts.filter((a) => a.id !== currentUserId);
  const followingCount = me?.stats?.followingCount ?? 0;
  const followersCount = me?.stats?.followersCount ?? 0;
  const walletBalanceCents = me?.walletBalanceCents ?? 0;
  const walletBalanceEuros = (walletBalanceCents / 100).toFixed(2);

  const openProfile = () => {
    closeDrawer();
    // Navigue directement sur le vrai onglet Profil (pas de profil empilé en doublon).
    router.navigate('/(tabs)/profile' as Href);
  };

  const openFollowing = () => {
    closeDrawer();
    router.push({
      pathname: '/user/[username]/follow',
      params: { username: profileHandle, tab: 'following' },
    });
  };

  const openFollowers = () => {
    closeDrawer();
    router.push({
      pathname: '/user/[username]/follow',
      params: { username: profileHandle, tab: 'followers' },
    });
  };

  const handleSwitchAccount = async (targetId: string) => {
    playHaptic('Light');
    const success = await switchAccount(targetId);
    if (!success) {
      Toast.show(t('account.switch_error', 'Impossible de basculer sur ce compte'), 'error');
    }
  };

  const isSuperadmin = me?.role === 'superadmin' || me?.role === 'ADMIN';
  const isCreatorOrAdmin = isSuperadmin || me?.role === 'creator' || isCreator;

  const activeWorkspaceSubtitle =
    selectedWorkspace?.name ||
    selectedWorkspace?.slug ||
    t('studio.workspace_default', 'Ma publication');

  const navItems: NavItem[] = getMobileNavEntries(isCreatorOrAdmin).map(({ surface }) => ({
    key: surface.id,
    label: surface.defaultLabel,
    surface,
    icon: MOBILE_NAV_ICONS[surface.iconName] ?? LayoutDashboard,
    badge:
      surface.id === 'mobile.sidebar.billing' && walletBalanceCents > 0
        ? `${walletBalanceEuros} €`
        : undefined,
    onPress: () => {
      playHaptic('Light');
      closeDrawer();
      if (surface.external) {
        void WebBrowser.openBrowserAsync(surface.path);
        return;
      }
      router.push(surface.path as Href);
    },
  }));

  const creatorItems = navItems.filter((item) => item.surface.id === 'mobile.sidebar.creator');
  const mainItems = navItems.filter(
    (item) => item.surface.sidebarGroup !== 'bottom' && item.surface.id !== 'mobile.sidebar.creator'
  );
  const bottomItems = navItems.filter((item) => item.surface.sidebarGroup === 'bottom');

  const accountActionGroups = useMemo<NativeSheetGroup[]>(
    () => [
      {
        items: savedAccounts.map((acc) => {
          const isCurrent = acc.id === currentUserId;
          return {
            key: `acc_${acc.id}`,
            label: acc.name || `@${acc.username}`,
            description: `@${acc.username}`,
            icon: isCurrent ? Check : Circle,
            right: (
              <NativeAvatar
                user={{ name: acc.name, username: acc.username, logoUrl: acc.avatarUrl }}
                size="xs"
                ring={isCurrent ? 'selected' : 'none'}
              />
            ),
            onPress: () => {
              setAccountMenuOpen(false);
              if (!isCurrent) {
                void handleSwitchAccount(acc.id);
              }
            },
          };
        }),
      },
      {
        items: [
          {
            key: 'add_existing_account',
            label: t('account.add_existing_btn', 'Ajouter un compte existant'),
            icon: Plus,
            onPress: () => {
              setAccountMenuOpen(false);
              setAddAccountMode('signin');
              setAddAccountModalOpen(true);
            },
          },
          {
            key: 'create_new_account',
            label: t('account.create_new_btn', 'Créer un nouveau compte'),
            icon: UserPlus,
            onPress: () => {
              setAccountMenuOpen(false);
              setAddAccountMode('signup');
              setAddAccountModalOpen(true);
            },
          },
        ],
      },
      {
        items: [
          {
            key: 'sign_out_current',
            label: t('auth.sign_out_user', 'Se déconnecter de @{handle}', {
              handle: displayHandle,
            }),
            destructive: true,
            icon: LogOut,
            onPress: () => {
              setAccountMenuOpen(false);
              if (currentUserId) {
                void removeAccount(currentUserId);
              } else {
                void signOut();
              }
            },
          },
          ...(savedAccounts.length > 1
            ? [
                {
                  key: 'sign_out_all',
                  label: t('auth.sign_out_all', 'Se déconnecter de tous les comptes'),
                  destructive: true,
                  icon: LogOut,
                  onPress: () => {
                    setAccountMenuOpen(false);
                    closeDrawer();
                    void signOutAll();
                  },
                },
              ]
            : []),
        ],
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [savedAccounts, currentUserId, displayHandle]
  );

  const creatorPillars = useMemo(
    () =>
      getCreatorHubPillars({
        workspaceType: selectedWorkspace?.type ?? 'PERSONAL',
        role: selectedWorkspace?.role,
      }),
    [selectedWorkspace?.type, selectedWorkspace?.role]
  );

  const [workspaceSheetOpen, setWorkspaceSheetOpen] = useState(false);

  const workspaceActionGroups = useMemo<NativeSheetGroup[]>(
    () => [
      {
        items: workspaces.map((workspace) => {
          const active = workspace.id === selectedWorkspace?.id;
          const label =
            workspace.name || workspace.slug || t('studio.workspace_default', 'Ma publication');
          return {
            key: workspace.id,
            label,
            description:
              workspace.type === 'MEDIA'
                ? workspaceRoleLabel(workspace.role)
                : t('studio.workspace_personal', 'Profil personnel'),
            right: active ? (
              <Check size={18} color={palette.primary} strokeWidth={2.3} />
            ) : undefined,
            onPress: () => {
              playHaptic('Selection');
              selectWorkspace(workspace.id);
              setWorkspaceSheetOpen(false);
            },
          };
        }),
      },
      {
        items: [
          {
            key: 'create-media',
            label: t('studio.workspace_create_media', 'Créer une publication média'),
            icon: Plus,
            onPress: () => {
              setWorkspaceSheetOpen(false);
              closeDrawer();
              router.push(routes.mobile.creator.mediaCreate() as Href);
            },
          },
        ],
      },
    ],
    [workspaces, selectedWorkspace?.id, palette.primary, selectWorkspace, closeDrawer]
  );

  const openReaderApp = () => {
    closeDrawer();
    router.replace(routes.mobile.feed() as Href);
  };

  if (isInStudioFacet) {
    return (
      <SafeAreaView
        style={[styles.container, { backgroundColor: palette.sidebar, width: sidebarWidth }]}
      >
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
        >
          {/* ─── En-tête espace de travail dans la MÊME sidebar ─── */}
          <Pressable
            onPress={() => {
              playHaptic('Light');
              setWorkspaceSheetOpen(true);
            }}
            accessibilityRole="button"
            accessibilityLabel={t('studio.workspace_switch', 'Changer d’espace de travail')}
            style={({ pressed }) => [
              styles.creatorEntry,
              {
                backgroundColor: pressed ? palette.surfaceSelected : palette.creatorSurface,
                borderColor: palette.creatorBorder,
                marginTop: Spacing.two,
              },
            ]}
          >
            <NativeAvatar
              user={workspaceUser(selectedWorkspace, me?.name ?? undefined)}
              size="sm"
              type={selectedWorkspace?.type ?? 'PERSONAL'}
            />
            <View style={styles.creatorEntryText}>
              <NativeText variant="bodyStrong" numberOfLines={1}>
                {activeWorkspaceSubtitle}
              </NativeText>
              <NativeText variant="caption" tone="secondary" numberOfLines={1}>
                {selectedWorkspace?.type === 'MEDIA'
                  ? workspaceRoleLabel(selectedWorkspace.role)
                  : t('studio.workspace_personal', 'Profil personnel')}
              </NativeText>
            </View>
            <ChevronRight size={17} color={palette.textTertiary} strokeWidth={2} />
          </Pressable>

          {/* ─── 4 pôles Créateur filtrés RBAC ─── */}
          {creatorPillars.map((pillar) => (
            <View key={pillar.key} style={styles.studioPillarSection}>
              <NativeText variant="overline" tone="secondary" style={styles.studioPillarLabel}>
                {t(pillar.titleKey, pillar.titleFallback).toLocaleUpperCase()}
              </NativeText>
              <View style={styles.mainNav}>
                {pillar.items.map((surface) => {
                  const isDeveloperInMedia =
                    surface.path === '/studio/developer' && selectedWorkspace?.type === 'MEDIA';
                  const targetPath = isDeveloperInMedia
                    ? '/studio/media-admin?tab=api-keys'
                    : surface.path;
                  const isActive = pathname === surface.path || pathname === targetPath;
                  const Icon = STUDIO_NAV_ICONS[getStudioNavIconKey(surface.iconName)];
                  return (
                    <Pressable
                      key={surface.id}
                      onPress={() => {
                        playHaptic('Light');
                        closeDrawer();
                        router.push(targetPath as Href);
                      }}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isActive }}
                      accessibilityLabel={surface.defaultLabel}
                      style={({ pressed }) => [
                        styles.navItem,
                        {
                          backgroundColor: isActive
                            ? palette.primarySoft
                            : pressed
                              ? palette.surfaceSelected
                              : 'transparent',
                        },
                      ]}
                    >
                      <View style={styles.navIconContainer}>
                        <Icon
                          size={20}
                          color={isActive ? palette.primary : palette.text}
                          strokeWidth={isActive ? 2.2 : 1.85}
                        />
                      </View>
                      <NativeText
                        variant={isActive ? 'bodyStrong' : 'body'}
                        tone={isActive ? 'brand' : 'default'}
                        numberOfLines={1}
                        style={styles.navLabel}
                      >
                        {surface.defaultLabel}
                      </NativeText>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ))}

          <View style={[styles.divider, { backgroundColor: palette.border }]} />

          {/* ─── Retour fluide vers la facette Lecture ─── */}
          <Pressable
            onPress={openReaderApp}
            accessibilityRole="button"
            accessibilityLabel={t('studio.return_reader', 'Retour à la lecture')}
            style={({ pressed }) => [
              styles.bottomNavItem,
              { backgroundColor: pressed ? palette.surfaceSelected : 'transparent' },
            ]}
          >
            <View style={styles.navIconContainer}>
              <ArrowLeft size={20} color={palette.primary} strokeWidth={2.1} />
            </View>
            <NativeText
              variant="bodyStrong"
              tone="brand"
              numberOfLines={1}
              style={styles.bottomNavLabel}
            >
              {t('studio.return_reader', 'Retour à la lecture')}
            </NativeText>
          </Pressable>
        </ScrollView>

        <NativeSheet
          visible={workspaceSheetOpen}
          title={t('studio.workspace_title', 'Espace de publication')}
          onClose={() => setWorkspaceSheetOpen(false)}
          groups={workspaceActionGroups}
          bottomInset={insets.bottom}
        />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: palette.sidebar, width: sidebarWidth }]}
    >
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
        {/* ─── En-tête multi-comptes façon X (zéro double badge certifié sur l'avatar) ─── */}
        <View style={styles.topRow}>
          <Pressable
            onPress={openProfile}
            hitSlop={8}
            style={({ pressed }) => pressed && styles.pressed}
            accessibilityRole="button"
            accessibilityLabel={t('tabs.profile', 'Profil')}
          >
            <NativeAvatar
              user={{
                name: displayName,
                username: profileHandle,
                logoUrl: me?.logoUrl || (user?.user_metadata?.avatar_url as string | undefined),
              }}
              size="md"
            />
          </Pressable>

          <View style={styles.accountSwitchersRow}>
            {secondaryAccounts.slice(0, 2).map((acc) => (
              <Pressable
                key={acc.id}
                onPress={() => void handleSwitchAccount(acc.id)}
                style={({ pressed }) => [styles.secondaryAvatarWrap, pressed && styles.pressed]}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel={acc.name || acc.username}
              >
                <NativeAvatar
                  user={{
                    name: acc.name,
                    username: acc.username,
                    logoUrl: acc.avatarUrl,
                  }}
                  size="sm"
                />
              </Pressable>
            ))}

            <Pressable
              onPress={() => {
                playHaptic('Light');
                setAccountMenuOpen(true);
              }}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={t('account.accounts_title', 'Comptes')}
              style={({ pressed }) => [
                styles.optionsButton,
                {
                  backgroundColor: pressed ? palette.surfaceSelected : palette.surfaceElevated,
                },
              ]}
            >
              <Ellipsis size={18} color={palette.text} strokeWidth={2} />
            </Pressable>
          </View>
        </View>

        {/* ─── Identité unifiée : nom, unique badge vérifié, handle gris & rôle ─── */}
        <View style={styles.identitySection}>
          <NativeUserHandle
            user={{
              name: fullName ?? undefined,
              username: username ?? undefined,
              isCertified: me?.isCertified,
            }}
            fallbackName={displayName}
            size="md"
            handle="below"
            role={isSuperadmin ? 'admin' : me?.role === 'creator' ? 'author' : null}
            numberOfLines={1}
            onPress={openProfile}
            nameStyle={styles.displayName}
          />
        </View>

        {/* ─── Compteurs compacts façon X (`tabular-nums`) ─── */}
        <View style={styles.statsRow}>
          <Pressable
            onPress={openFollowing}
            hitSlop={6}
            style={({ pressed }) => [styles.statTouch, pressed && styles.pressed]}
          >
            <NativeText variant="bodyStrong" tabularNums>
              {followingCount}
            </NativeText>
            <NativeText variant="caption" tone="secondary">
              {t('profile.following_label', 'Abonnements')}
            </NativeText>
          </Pressable>

          <Pressable
            onPress={openFollowers}
            hitSlop={6}
            style={({ pressed }) => [styles.statTouch, pressed && styles.pressed]}
          >
            <NativeText variant="bodyStrong" tabularNums>
              {followersCount}
            </NativeText>
            <NativeText variant="caption" tone="secondary">
              {t('profile.followers_label', 'Abonnés')}
            </NativeText>
          </Pressable>
        </View>

        {/* ─── Facette Créateur unifiée (même accent Qoe, zéro indigo) ─── */}
        {creatorItems.map((item) => {
          const Icon = item.icon;
          return (
            <Pressable
              key={item.key}
              onPress={item.onPress}
              accessibilityRole="button"
              accessibilityLabel={item.label}
              style={({ pressed }) => [
                styles.creatorEntry,
                {
                  backgroundColor: pressed ? palette.surfaceSelected : palette.creatorSurface,
                  borderColor: palette.creatorBorder,
                },
              ]}
            >
              <View style={[styles.creatorEntryIcon, { backgroundColor: palette.primarySoft }]}>
                <Icon size={19} color={palette.primary} strokeWidth={2.1} />
              </View>
              <View style={styles.creatorEntryText}>
                <NativeText variant="bodyStrong" numberOfLines={1}>
                  {item.label}
                </NativeText>
                <NativeText variant="caption" tone="secondary" numberOfLines={1}>
                  {activeWorkspaceSubtitle}
                </NativeText>
              </View>
              <ChevronRight size={17} color={palette.textTertiary} strokeWidth={2.1} />
            </Pressable>
          );
        })}

        {/* ─── Navigation principale : Bibliothèque, Historique, Abonnements & Portefeuille ─── */}
        <View style={styles.mainNav}>
          {mainItems.map((item) => {
            const isActive = pathname === item.surface.path;
            const Icon = item.icon;
            return (
              <Pressable
                key={item.key}
                onPress={item.onPress}
                accessibilityRole="button"
                accessibilityState={{ selected: isActive }}
                accessibilityLabel={item.label}
                style={({ pressed }) => [
                  styles.navItem,
                  {
                    backgroundColor: isActive
                      ? palette.primarySoft
                      : pressed
                        ? palette.surfaceSelected
                        : 'transparent',
                  },
                ]}
              >
                <View style={styles.navIconContainer}>
                  <Icon
                    size={21}
                    color={isActive ? palette.primary : palette.text}
                    strokeWidth={isActive ? 2.25 : 1.85}
                  />
                </View>
                <NativeText
                  variant={isActive ? 'heading' : 'subheading'}
                  tone={isActive ? 'brand' : 'default'}
                  numberOfLines={1}
                  style={styles.navLabel}
                >
                  {item.label}
                </NativeText>
                {item.badge ? (
                  <View
                    style={[
                      styles.walletBadge,
                      {
                        backgroundColor: palette.surfaceElevated,
                        borderColor: palette.border,
                      },
                    ]}
                  >
                    <NativeText variant="micro" tone="secondary" tabularNums>
                      {item.badge}
                    </NativeText>
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </View>

        {/* ─── Séparateur Hairline ─── */}
        <View style={[styles.divider, { backgroundColor: palette.border }]} />

        {/* ─── Section basse : Paramètres & Aide, support & recours ─── */}
        <View style={styles.bottomNav}>
          {bottomItems.map((item) => {
            const Icon = item.icon;
            return (
              <Pressable
                key={item.key}
                onPress={item.onPress}
                accessibilityRole="button"
                accessibilityLabel={item.label}
                style={({ pressed }) => [
                  styles.bottomNavItem,
                  {
                    backgroundColor: pressed ? palette.surfaceSelected : 'transparent',
                  },
                ]}
              >
                <View style={styles.navIconContainer}>
                  <Icon size={20} color={palette.textSecondary} strokeWidth={1.85} />
                </View>
                <NativeText variant="body" numberOfLines={1} style={styles.bottomNavLabel}>
                  {item.label}
                </NativeText>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>

      {/* ─── NativeSheet : Gestion multi-comptes (100 % Lucide) ─── */}
      <NativeSheet
        visible={accountMenuOpen}
        title={t('account.accounts_title', 'Comptes')}
        onClose={() => setAccountMenuOpen(false)}
        groups={accountActionGroups}
        bottomInset={insets.bottom}
      />

      {/* ─── Modale d'ajout / création de compte ─── */}
      <AddAccountModal
        visible={addAccountModalOpen}
        initialMode={addAccountMode}
        onClose={() => setAddAccountModalOpen(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: 20,
    paddingTop: Spacing.two,
  },
  scrollContent: {
    paddingBottom: 28,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: Spacing.two,
    paddingBottom: Spacing.one,
  },
  accountSwitchersRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  secondaryAvatarWrap: {
    padding: 2,
  },
  pressed: {
    opacity: 0.65,
  },
  optionsButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  identitySection: {
    marginTop: 10,
  },
  displayName: {
    fontSize: 20,
    lineHeight: 25,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 16,
    marginTop: 12,
    marginBottom: 14,
  },
  statTouch: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 5,
  },
  creatorEntry: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 4,
    marginBottom: 6,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 16,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
  },
  creatorEntryIcon: {
    width: 36,
    height: 36,
    borderRadius: 11,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  creatorEntryText: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  mainNav: {
    marginTop: 8,
    gap: 4,
  },
  navItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderRadius: 12,
    borderCurve: 'continuous',
    gap: 14,
  },
  navIconContainer: {
    width: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navLabel: {
    flex: 1,
  },
  walletBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginTop: 18,
    marginBottom: 12,
    marginHorizontal: 4,
  },
  bottomNav: {
    gap: 4,
  },
  bottomNavItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderCurve: 'continuous',
    gap: 14,
  },
  bottomNavLabel: {
    flex: 1,
  },
  studioPillarSection: {
    marginTop: 14,
  },
  studioPillarLabel: {
    paddingHorizontal: 10,
    marginBottom: 4,
  },
});

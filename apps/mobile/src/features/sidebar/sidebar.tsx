import * as WebBrowser from 'expo-web-browser';
import { router, useLocalSearchParams, usePathname, type Href } from 'expo-router';
import {
  ArrowLeft,
  Bell,
  Bookmark,
  BookOpen,
  ChartColumn,
  ChevronDown,
  ChevronRight,
  Clock,
  Compass,
  CreditCard,
  Ellipsis,
  History,
  Home,
  LayoutDashboard,
  LifeBuoy,
  Mail,
  Search,
  Settings,
  UserRound,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { getMobileNavEntries } from '@/features/sidebar/mobile-nav';
import { routes } from '@qoe/config/routes';
import type { SurfaceDescriptor } from '@qoe/config/surfaces';
import { useDrawer } from '@/components/drawer/drawer-context';
import { ThemedText } from '@/components/themed-text';
import { Avatar } from '@/components/thought/avatar';
import { ActionSheet, type ActionSheetGroup } from '@/components/ui/action-sheet';
import {
  NativeAccentProvider,
  NativeAvatar,
  NativeRoleBadge,
  NativeUserHandle,
  useNativeTheme,
} from '@/components/ui';
import { Toast } from '@/components/ui/toast';
import { Spacing } from '@/constants/theme';
import { AddAccountModal } from '@/features/auth/add-account-modal';
import { useAuth } from '@/features/auth/auth-provider';
import { useStudioWorkspace } from '@/features/studio/studio-context';
import {
  getStudioNavGroups,
  getStudioNavIconKey,
  isStudioNavItemActive,
} from '@/features/studio/studio-nav';
import { STUDIO_NAV_ICONS } from '@/features/studio/studio-nav-icons';
import {
  roleForBadge,
  workspaceRoleLabel,
  workspaceUser,
} from '@/features/studio/studio-workspace-meta';
import { useMe } from '@/hooks/use-me';
import { useTheme } from '@/hooks/use-theme';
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
  const pathname = usePathname();
  const { isCreator } = useStudioWorkspace();
  const isStudioRoute = pathname === '/studio' || pathname.startsWith('/studio/');
  // Un rôle sans accès studio garde la sidebar lecteur, même sur /studio.
  const studioMode = isStudioRoute && isCreator;
  return (
    <NativeAccentProvider accent={studioMode ? 'studio' : 'reader'}>
      <SidebarContent studioMode={studioMode} />
    </NativeAccentProvider>
  );
}

function SidebarContent({ studioMode }: { studioMode: boolean }) {
  const theme = useTheme();
  const { palette } = useNativeTheme();
  const studio = useStudioWorkspace();
  const params = useLocalSearchParams<{ tab?: string }>();
  const activeTab = typeof params.tab === 'string' ? params.tab : null;
  const [workspaceSheetOpen, setWorkspaceSheetOpen] = useState(false);
  const studioGroups = studioMode ? getStudioNavGroups(studio.workspaceType) : [];
  const currentWorkspace = studio.selectedWorkspace;
  const workspaceRole = roleForBadge(currentWorkspace?.role);
  const pathname = usePathname();
  const { width } = useWindowDimensions();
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

  const sidebarWidth = width * 0.72;

  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [walletSheetOpen, setWalletSheetOpen] = useState(false);
  const [addAccountModalOpen, setAddAccountModalOpen] = useState(false);
  const [addAccountMode, setAddAccountMode] = useState<'signin' | 'signup'>('signin');

  const user = session?.user;
  const currentUserId = user?.id;
  const fullName = me?.name || (user?.user_metadata?.full_name as string | undefined);
  const username = me?.username || (user?.user_metadata?.username as string | undefined);
  const profileHandle = username || me?.publisherId || user?.id || 'me';
  const displayHandle = username || user?.email?.split('@')[0] || 'me';
  const displayName = fullName || username || user?.email?.split('@')[0] || 'Utilisateur';

  // Synchroniser les métadonnées complètes du compte actuel (avatar, certif, name)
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

  // Autres comptes enregistrés (excluant le compte actif)
  const secondaryAccounts = savedAccounts.filter((a) => a.id !== currentUserId);

  const followingCount = me?.stats?.followingCount ?? 0;
  const followersCount = me?.stats?.followersCount ?? 0;
  const walletBalanceEuros = ((me?.walletBalanceCents ?? 0) / 100).toFixed(2);

  const openProfile = () => {
    closeDrawer();
    const target =
      me?.username ||
      me?.publisherId ||
      user?.user_metadata?.username ||
      (user?.email ? user.email.split('@')[0] : 'admin');
    const profilePath = routes.mobile.user().replace('[username]', encodeURIComponent(target));
    router.push(profilePath as Href);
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
  const isCreatorOrAdmin = isSuperadmin || me?.role === 'creator';

  const navItems: NavItem[] = getMobileNavEntries(isCreatorOrAdmin).map(({ surface }) => ({
    key: surface.id,
    label: surface.defaultLabel,
    surface,
    icon: MOBILE_NAV_ICONS[surface.iconName] ?? LayoutDashboard,
    badge: surface.id === 'mobile.sidebar.wallet' ? `${walletBalanceEuros} €` : undefined,
    onPress: () => {
      if (surface.id === 'mobile.sidebar.wallet') {
        setWalletSheetOpen(true);
        return;
      }
      closeDrawer();
      if (surface.id === 'mobile.sidebar.profile') {
        openProfile();
        return;
      }
      if (surface.external) {
        void WebBrowser.openBrowserAsync(surface.path);
        return;
      }
      router.push(surface.path as Href);
    },
  }));

  const mainItems = navItems.filter((item) => item.surface.sidebarGroup !== 'bottom');
  const bottomItems = navItems.filter((item) => item.surface.sidebarGroup === 'bottom');

  // Groupes pour l'ActionSheet des comptes (style X)
  const accountActionGroups: ActionSheetGroup[] = [
    {
      // Liste de tous les comptes enregistrés
      items: savedAccounts.map((acc) => {
        const isCurrent = acc.id === currentUserId;
        return {
          key: `acc_${acc.id}`,
          label: `${acc.name} (@${acc.username})`,
          icon: {
            ios: isCurrent ? 'checkmark.circle.fill' : 'circle',
            android: isCurrent ? 'check_circle' : 'radio_button_unchecked',
            web: isCurrent ? 'check_circle' : 'radio_button_unchecked',
          },
          right: acc.avatarUrl ? (
            <Avatar
              user={{ name: acc.name, username: acc.username, logoUrl: acc.avatarUrl }}
              sizeNumber={24}
              showCertified={acc.isCertified}
            />
          ) : undefined,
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
          icon: { ios: 'plus', android: 'add', web: 'add' },
          onPress: () => {
            setAccountMenuOpen(false);
            setAddAccountMode('signin');
            setAddAccountModalOpen(true);
          },
        },
        {
          key: 'create_new_account',
          label: t('account.create_new_btn', 'Créer un nouveau compte'),
          icon: { ios: 'person.badge.plus', android: 'person_add', web: 'person_add' },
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
          icon: {
            ios: 'rectangle.portrait.and.arrow.right',
            android: 'logout',
            web: 'logout',
          } as const,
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
                icon: {
                  ios: 'rectangle.portrait.and.arrow.right',
                  android: 'logout',
                  web: 'logout',
                } as const,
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
  ];

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: theme.sidebar, width: sidebarWidth }]}
    >
      {studioMode ? (
        /* ─── Mode studio : même coquille, contenu et accent indigo ─── */
        <ScrollView
          style={styles.studioScrollView}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.studioScrollContent}
        >
          <View style={styles.studioBrandRow}>
            <ThemedText style={[styles.studioBrand, { color: palette.primary }]}>
              {t('studio.drawer_brand', 'QOE STUDIO')}
            </ThemedText>
          </View>

          <View style={styles.topRow}>
            <Pressable
              onPress={() => setWorkspaceSheetOpen(true)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={t('studio.workspace_switch', 'Changer d’espace de travail')}
            >
              <NativeAvatar
                user={workspaceUser(currentWorkspace, me?.name ?? undefined)}
                sizeNumber={44}
                type={currentWorkspace?.type}
              />
            </Pressable>

            <View style={styles.accountSwitchersRow}>
              <Pressable
                onPress={() => {
                  playHaptic('Light');
                  setAccountMenuOpen(true);
                }}
                hitSlop={8}
                style={({ pressed }) => [
                  styles.optionsButton,
                  { backgroundColor: pressed ? theme.backgroundSelected : theme.backgroundElement },
                ]}
              >
                <Ellipsis size={18} color={theme.text} strokeWidth={2} />
              </Pressable>
            </View>
          </View>

          <Pressable
            onPress={() => setWorkspaceSheetOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={t('studio.workspace_switch', 'Changer d’espace de travail')}
            style={styles.studioWorkspaceRow}
          >
            <View style={styles.studioWorkspaceIdentity}>
              <NativeUserHandle
                user={workspaceUser(currentWorkspace, me?.name ?? undefined)}
                fallbackName={
                  currentWorkspace?.name ?? t('studio.workspace_default', 'Ma publication')
                }
                size="md"
                handle="below"
                numberOfLines={1}
                nameStyle={styles.displayName}
              />
              {workspaceRole ? (
                <View style={styles.studioRoleRow}>
                  <NativeRoleBadge role={workspaceRole} />
                </View>
              ) : null}
            </View>
            <ChevronDown size={18} color={theme.textSecondary} strokeWidth={2} />
          </Pressable>

          <Pressable
            onPress={() => {
              closeDrawer();
              router.replace('/' as Href);
            }}
            accessibilityRole="button"
            accessibilityLabel={t('studio.back_to_reader', 'Retour à l’app de lecture')}
            style={({ pressed }) => [
              styles.studioReturnRow,
              {
                backgroundColor: pressed ? theme.backgroundSelected : theme.backgroundElement,
                borderColor: theme.border,
              },
            ]}
          >
            <View
              style={[
                styles.navIconContainer,
                styles.studioReturnIcon,
                { backgroundColor: palette.primarySoft },
              ]}
            >
              <BookOpen size={19} color={palette.primary} strokeWidth={2} />
            </View>
            <View style={styles.studioReturnText}>
              <ThemedText
                style={[styles.studioReturnLabel, { color: theme.text }]}
                numberOfLines={2}
              >
                {t('studio.back_to_reader', 'Retour à l’app de lecture')}
              </ThemedText>
              <ThemedText
                style={[styles.studioReturnHint, { color: theme.textSecondary }]}
                numberOfLines={1}
              >
                {t('studio.back_to_reader_hint', 'Fil, profils et articles')}
              </ThemedText>
            </View>
            <ArrowLeft size={16} color={palette.textTertiary} strokeWidth={2} />
          </Pressable>

          {studioGroups.map((group) => (
            <View key={group.key} style={styles.studioNavGroup}>
              <ThemedText style={[styles.studioGroupTitle, { color: theme.textSecondary }]}>
                {t(group.titleKey, group.titleFallback).toLocaleUpperCase('fr-FR')}
              </ThemedText>
              {group.items.map((item) => {
                const active = isStudioNavItemActive(item.path, pathname, activeTab);
                const Icon = STUDIO_NAV_ICONS[getStudioNavIconKey(item.iconName)];
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => {
                      closeDrawer();
                      router.push(item.path as Href);
                    }}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    accessibilityLabel={item.defaultLabel}
                    style={({ pressed }) => [
                      styles.navItem,
                      {
                        backgroundColor: active
                          ? palette.primarySoft
                          : pressed
                            ? theme.backgroundSelected
                            : 'transparent',
                      },
                    ]}
                  >
                    <View style={styles.navIconContainer}>
                      <Icon
                        size={21}
                        color={active ? palette.primary : theme.text}
                        strokeWidth={active ? 2.3 : 1.9}
                      />
                    </View>
                    <ThemedText
                      style={[
                        styles.navLabel,
                        styles.studioNavLabel,
                        { color: active ? palette.primary : theme.text },
                        active && styles.navLabelActive,
                      ]}
                      numberOfLines={1}
                    >
                      {item.defaultLabel}
                    </ThemedText>
                    {active ? (
                      <View
                        style={[styles.studioActiveDot, { backgroundColor: palette.primary }]}
                      />
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          ))}
        </ScrollView>
      ) : (
        <>
          {/* ─── En-tête : Avatar principal + Mini-avatars des autres comptes & bouton ⋯ (façon X) ─── */}
          <View style={styles.topRow}>
            <Pressable onPress={openProfile} hitSlop={8}>
              <Avatar
                user={{
                  name: displayName,
                  username: profileHandle,
                  logoUrl: me?.logoUrl || (user?.user_metadata?.avatar_url as string | undefined),
                }}
                sizeNumber={44}
                showCertified={me?.isCertified}
              />
            </Pressable>

            {/* Switchers rapides des comptes secondaires + Bouton menu ⋯ */}
            <View style={styles.accountSwitchersRow}>
              {secondaryAccounts.slice(0, 2).map((acc) => (
                <Pressable
                  key={acc.id}
                  onPress={() => handleSwitchAccount(acc.id)}
                  style={({ pressed }) => [
                    styles.secondaryAvatarWrap,
                    { opacity: pressed ? 0.6 : 1 },
                  ]}
                  hitSlop={6}
                >
                  <Avatar
                    user={{
                      name: acc.name,
                      username: acc.username,
                      logoUrl: acc.avatarUrl,
                    }}
                    sizeNumber={32}
                    showCertified={acc.isCertified}
                  />
                </Pressable>
              ))}

              {/* Bouton Options / Gestion des comptes ⋯ */}
              <Pressable
                onPress={() => {
                  playHaptic('Light');
                  setAccountMenuOpen(true);
                }}
                hitSlop={8}
                style={({ pressed }) => [
                  styles.optionsButton,
                  { backgroundColor: pressed ? theme.backgroundSelected : theme.backgroundElement },
                ]}
              >
                <Ellipsis size={18} color={theme.text} strokeWidth={2} />
              </Pressable>
            </View>
          </View>

          {/* ─── Identité unifiée : nom, badge vérifié, handle gris & rôle ─── */}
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

          {/* ─── Compteurs façon X : nombre en gras, libellé gris ─── */}
          <View style={styles.statsRow}>
            <Pressable onPress={openFollowing} hitSlop={6} style={styles.statTouch}>
              <ThemedText style={styles.statNumber}>{followingCount}</ThemedText>
              <ThemedText style={[styles.statLabel, { color: theme.textSecondary }]}>
                {t('profile.following_label', 'Abonnements')}
              </ThemedText>
            </Pressable>

            <Pressable onPress={openFollowers} hitSlop={6} style={styles.statTouch}>
              <ThemedText style={styles.statNumber}>{followersCount}</ThemedText>
              <ThemedText style={[styles.statLabel, { color: theme.textSecondary }]}>
                {t('profile.followers_label', 'Abonnés')}
              </ThemedText>
            </Pressable>
          </View>

          {/* ─── Entrée Studio : une autre app, accent indigo dédié ─── */}
          {mainItems
            .filter((item) => item.surface.id === 'mobile.sidebar.creator')
            .map((item) => (
              <Pressable
                key={item.key}
                onPress={item.onPress}
                accessibilityRole="button"
                accessibilityLabel={item.label}
                style={({ pressed }) => [
                  styles.studioEntry,
                  {
                    backgroundColor: pressed
                      ? 'rgba(99, 102, 241, 0.20)'
                      : 'rgba(99, 102, 241, 0.12)',
                    borderColor: 'rgba(99, 102, 241, 0.24)',
                  },
                ]}
              >
                <View style={styles.studioEntryIcon}>
                  <LayoutDashboard size={20} color="#6366f1" strokeWidth={2.2} />
                </View>
                <View style={styles.studioEntryText}>
                  <ThemedText
                    style={[styles.studioEntryLabel, { color: theme.text }]}
                    numberOfLines={1}
                  >
                    {item.label}
                  </ThemedText>
                  <ThemedText
                    style={[styles.studioEntryHint, { color: theme.textSecondary }]}
                    numberOfLines={1}
                  >
                    {t('sidebar.studio_entry_hint', 'Gérer la publication')}
                  </ThemedText>
                </View>
                <ChevronRight size={17} color="#6366f1" strokeWidth={2.2} />
              </Pressable>
            ))}

          {/* ─── Menu Principal : Profil, Bibliothèque, Portefeuille ─── */}
          <View style={styles.mainNav}>
            {mainItems
              .filter((item) => item.surface.id !== 'mobile.sidebar.creator')
              .map((item) => {
                const isActive = pathname === item.surface.path;
                const Icon = item.icon;
                return (
                  <Pressable
                    key={item.key}
                    onPress={item.onPress}
                    style={({ pressed }) => [
                      styles.navItem,
                      {
                        backgroundColor: isActive
                          ? palette.primarySoft
                          : pressed
                            ? theme.backgroundSelected
                            : 'transparent',
                        opacity: pressed ? 0.8 : 1,
                      },
                    ]}
                  >
                    <View style={styles.navIconContainer}>
                      <Icon
                        size={22}
                        color={isActive ? theme.primary : theme.text}
                        strokeWidth={isActive ? 2.3 : 1.9}
                      />
                    </View>
                    <ThemedText
                      style={[
                        styles.navLabel,
                        { color: isActive ? theme.primary : theme.text },
                        isActive && styles.navLabelActive,
                      ]}
                    >
                      {item.label}
                    </ThemedText>
                    {item.badge ? (
                      <View
                        style={[
                          styles.walletBadge,
                          {
                            backgroundColor: theme.backgroundElement,
                            borderColor: theme.border,
                          },
                        ]}
                      >
                        <ThemedText
                          style={[styles.walletBadgeText, { color: theme.textSecondary }]}
                        >
                          {item.badge}
                        </ThemedText>
                      </View>
                    ) : null}
                  </Pressable>
                );
              })}
          </View>

          {/* ─── Séparateur Hairline ─── */}
          <View style={[styles.divider, { backgroundColor: theme.border }]} />

          {/* ─── Section Basse : Paramètres & Support ─── */}
          <View style={styles.bottomNav}>
            {bottomItems.map((item) => {
              const Icon = item.icon;
              return (
                <Pressable
                  key={item.key}
                  onPress={item.onPress}
                  style={({ pressed }) => [
                    styles.bottomNavItem,
                    {
                      backgroundColor: pressed ? theme.backgroundSelected : 'transparent',
                      opacity: pressed ? 0.8 : 1,
                    },
                  ]}
                >
                  <View style={styles.navIconContainer}>
                    <Icon size={21} color={theme.textSecondary} strokeWidth={1.9} />
                  </View>
                  <ThemedText style={[styles.bottomNavLabel, { color: theme.text }]}>
                    {item.label}
                  </ThemedText>
                </Pressable>
              );
            })}
          </View>
        </>
      )}

      {/* ─── ActionSheet : Gestion de comptes façon X ─── */}
      <ActionSheet
        visible={accountMenuOpen}
        title={t('account.accounts_title', 'Comptes')}
        onClose={() => setAccountMenuOpen(false)}
        groups={accountActionGroups}
      />

      {/* ─── ActionSheet : Portefeuille ─── */}
      <ActionSheet
        visible={walletSheetOpen}
        title={t('wallet.title', 'Portefeuille Qoe')}
        onClose={() => setWalletSheetOpen(false)}
        groups={[
          {
            items: [
              {
                key: 'balance',
                label: `${t('wallet.current_balance', 'Solde disponible')} : ${walletBalanceEuros} €`,
                icon: { ios: 'banknote', android: 'payments', web: 'payments' },
                onPress: () => {},
              },
              {
                key: 'history',
                label: t('wallet.earnings_history', 'Historique & Rémunération créateur'),
                icon: { ios: 'clock.arrow.circlepath', android: 'history', web: 'history' },
                onPress: () => {
                  setWalletSheetOpen(false);
                  closeDrawer();
                  void WebBrowser.openBrowserAsync('https://qoe.fi/dashboard/wallet');
                },
              },
            ],
          },
        ]}
      />

      {/* ─── ActionSheet : Sélecteur d'espace de travail (mode studio) ─── */}
      <ActionSheet
        visible={workspaceSheetOpen}
        title={t('studio.workspace_title', 'Espace de travail')}
        onClose={() => setWorkspaceSheetOpen(false)}
        groups={[
          {
            items: studio.workspaces.map((workspace) => ({
              key: workspace.id,
              label:
                (workspace.name ||
                  workspace.slug ||
                  t('studio.workspace_default', 'Ma publication')) +
                (workspace.type === 'MEDIA' ? ` · ${workspaceRoleLabel(workspace.role)}` : ''),
              icon: { ios: 'building.2', android: 'business', web: 'business' } as const,
              onPress: () => {
                studio.selectWorkspace(workspace.id);
                setWorkspaceSheetOpen(false);
              },
            })),
          },
        ]}
      />

      {/* ─── Modale d'ajout de compte existant / création ─── */}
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
    paddingHorizontal: 22,
    paddingTop: Spacing.two,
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
  optionsButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  identitySection: {
    marginTop: 10,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  displayName: {
    fontSize: 21,
    lineHeight: 26,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 24,
    marginTop: 16,
    marginBottom: 12,
  },
  statTouch: {
    alignItems: 'flex-start',
    gap: 1,
  },
  statNumber: {
    fontSize: 15,
    fontWeight: '700',
  },
  statLabel: {
    fontSize: 12,
  },
  studioEntry: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
  },
  studioEntryIcon: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(99, 102, 241, 0.14)',
  },
  studioEntryText: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  studioEntryLabel: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.1,
  },
  studioEntryHint: {
    fontSize: 12,
  },
  mainNav: {
    marginTop: 14,
    gap: 4,
  },
  navItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderRadius: 12,
    gap: 14,
  },
  navIconContainer: {
    width: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navLabel: {
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: -0.2,
    flex: 1,
  },
  navLabelActive: {
    fontWeight: '800',
  },
  walletBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  walletBadgeText: {
    fontSize: 12,
    fontWeight: '600',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginTop: 20,
    marginBottom: 14,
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
    gap: 14,
  },
  bottomNavLabel: {
    fontSize: 15,
    fontWeight: '500',
  },
  studioScrollView: {
    flex: 1,
  },
  studioScrollContent: {
    paddingBottom: 28,
  },
  studioBrandRow: {
    paddingTop: 2,
    paddingBottom: 2,
  },
  studioBrand: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  studioWorkspaceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 8,
  },
  studioWorkspaceIdentity: {
    flex: 1,
    minWidth: 0,
  },
  studioRoleRow: {
    flexDirection: 'row',
    marginTop: 6,
  },
  studioReturnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 14,
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
  },
  studioReturnIcon: {
    width: 34,
    height: 34,
  },
  studioReturnText: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  studioReturnLabel: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.1,
    lineHeight: 19,
  },
  studioReturnHint: {
    fontSize: 12,
  },
  studioNavGroup: {
    marginTop: 16,
    gap: 2,
  },
  studioGroupTitle: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    marginLeft: 10,
    marginBottom: 4,
  },
  studioNavLabel: {
    fontSize: 16,
  },
  studioActiveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
});

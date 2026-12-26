// =====================================================================
// 🫧 ProfileBottomDock — Dock flottant sur le profil d'un tiers (façon X)
// =====================================================================
// Quand on consulte `/user/[username]`, la navigation principale ne
// disparaît plus : une pillule Liquid Glass reste ancrée en bas pour
// revenir en 1 tap vers Accueil / Explorer / Activité / Profil, et le
// FAB vermillon contextuel `@` ouvre `/compose` prérempli avec `@handle`.
// =====================================================================

import { router, type Href } from 'expo-router';
import { AtSign, Bell, Compass, House } from 'lucide-react-native';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { NativeAvatar, NativeGlassSurface, useNativeTheme } from '@/components/ui';
import { useAuth } from '@/features/auth/auth-provider';
import { useMe } from '@/hooks/use-me';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

const DOCK_HEIGHT = 54;
const FAB_SIZE = 49;
const HORIZONTAL_MARGIN = 18;
const DOCK_GAP = 10;

interface ProfileBottomDockProps {
  /** Handle public (sans `@`) pour préremplir la mention dans `/compose`. */
  handle: string;
}

export function ProfileBottomDock({ handle }: ProfileBottomDockProps) {
  const { palette, scheme } = useNativeTheme();
  const insets = useSafeAreaInsets();
  const { session } = useAuth();
  const { data: me } = useMe();

  const bottomOffset = Platform.OS === 'ios' ? (insets.bottom > 0 ? insets.bottom - 10 : 16) : 16;
  const resolvedVariant = scheme === 'dark' ? 'clear' : 'regular';

  const user = session?.user;
  const meAvatar = {
    name: me?.name || (user?.user_metadata?.full_name as string | undefined) || me?.username || '',
    username: me?.username || (user?.user_metadata?.username as string | undefined) || '',
    logoUrl: me?.logoUrl || (user?.user_metadata?.avatar_url as string | undefined),
  };

  const navigateTab = (href: Href) => {
    playHaptic('Light');
    router.navigate(href);
  };

  const openMentionCompose = () => {
    playHaptic('Medium');
    const cleanHandle = handle.replace(/^@/, '').trim();
    router.push({
      pathname: '/compose',
      params: cleanHandle ? { mention: cleanHandle } : undefined,
    } as Href);
  };

  return (
    <View style={[styles.wrapper, { bottom: bottomOffset }]} pointerEvents="box-none">
      <View style={styles.row} pointerEvents="box-none">
        <NativeGlassSurface
          tier="hero"
          variant={resolvedVariant}
          colorScheme={scheme}
          interactive={false}
          intensity={34}
          borderRadius={DOCK_HEIGHT / 2}
          containerStyle={styles.pillContainer}
          style={styles.pillInner}
        >
          <Pressable
            onPress={() => navigateTab('/(tabs)' as Href)}
            style={({ pressed }) => [styles.tabBtn, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={t('tabs.home', 'Accueil')}
          >
            <House size={22} color={palette.textSecondary} strokeWidth={1.9} />
          </Pressable>

          <Pressable
            onPress={() => navigateTab('/(tabs)/explore' as Href)}
            style={({ pressed }) => [styles.tabBtn, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={t('tabs.explore', 'Explorer')}
          >
            <Compass size={22} color={palette.textSecondary} strokeWidth={1.9} />
          </Pressable>

          <Pressable
            onPress={() => navigateTab('/(tabs)/notifications' as Href)}
            style={({ pressed }) => [styles.tabBtn, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={t('tabs.activity', 'Activité')}
          >
            <Bell size={22} color={palette.textSecondary} strokeWidth={1.9} />
          </Pressable>

          <Pressable
            onPress={() => navigateTab('/(tabs)/profile' as Href)}
            style={({ pressed }) => [styles.tabBtn, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={t('tabs.profile', 'Profil')}
          >
            <NativeAvatar user={meAvatar} size="tab" />
          </Pressable>
        </NativeGlassSurface>

        <Pressable
          onPress={openMentionCompose}
          style={({ pressed }) => [
            styles.mentionFab,
            {
              backgroundColor: palette.primary,
              shadowColor: palette.shadow,
            },
            pressed && styles.fabPressed,
          ]}
          accessibilityRole="button"
          accessibilityLabel={
            handle
              ? t('profile.mention_user', 'Mentionner @{handle}', {
                  handle: handle.replace(/^@/, ''),
                })
              : t('tabs.compose', 'Écrire une pensée')
          }
        >
          <AtSign size={22} color={palette.onPrimary} strokeWidth={2.3} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: HORIZONTAL_MARGIN,
    right: HORIZONTAL_MARGIN,
    alignItems: 'center',
    zIndex: 40,
  },
  row: {
    width: '100%',
    maxWidth: 404,
    flexDirection: 'row',
    alignItems: 'center',
    gap: DOCK_GAP,
  },
  pillContainer: {
    flex: 1,
    height: DOCK_HEIGHT,
  },
  pillInner: {
    width: '100%',
    height: DOCK_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingHorizontal: 6,
  },
  tabBtn: {
    flex: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.6,
  },
  mentionFab: {
    width: FAB_SIZE,
    height: FAB_SIZE,
    borderRadius: FAB_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.32,
    shadowRadius: 12,
    elevation: 8,
  },
  fabPressed: {
    opacity: 0.86,
    transform: [{ scale: 0.94 }],
  },
});

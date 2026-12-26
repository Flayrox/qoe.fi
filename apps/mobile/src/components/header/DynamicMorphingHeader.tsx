import { routes } from '@qoe/config/routes';
import { conversationKeys } from '@qoe/sdk/mobile';
import { useQuery } from '@tanstack/react-query';
import { router, type Href } from 'expo-router';
import { Check, ChevronDown, Circle, Send } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  Extrapolation,
  FadeIn,
  FadeOut,
  interpolate,
  useAnimatedStyle,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useDrawer } from '@/components/drawer/drawer-context';
import { QoeLogo } from '@/components/header/QoeLogo';
import { LiquidElasticButton } from '@/components/liquid-tab-bar/LiquidElasticButton';
import {
  CHROME_METRICS,
  SCROLL_CHROME_THRESHOLDS,
} from '@/components/navigation/bottom-chrome-policy';
import {
  NativeAvatar,
  NativeGlassSurface,
  NativeSheet,
  NativeText,
  Toast,
  useNativeTheme,
  type NativeSheetGroup,
} from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/features/auth/auth-provider';
import { useMe } from '@/hooks/use-me';
import { useReduceMotion } from '@/hooks/use-user-settings';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

export type FeedTab = 'for_you' | 'following';

interface DynamicMorphingHeaderProps {
  activeTab: FeedTab;
  onSelectTab: (tab: FeedTab) => void;
  scrollY: SharedValue<number>;
  isScrollingDown: SharedValue<boolean>;
  onPressNotifications?: () => void;
  onPressMessages?: () => void;
}

const HEADER_HEIGHT = 48;
const BUTTON_SIZE = CHROME_METRICS.buttonSize;

export function DynamicMorphingHeader({
  activeTab,
  onSelectTab,
  scrollY,
  isScrollingDown,
  onPressMessages,
}: DynamicMorphingHeaderProps) {
  const { palette, scheme } = useNativeTheme();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const { openDrawer } = useDrawer();
  const { session, savedAccounts, switchAccount } = useAuth();
  const { data: me } = useMe();

  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [accountSheetOpen, setAccountSheetOpen] = useState(false);

  // Vrai compteur de conversations non-lues (0 non-lu = 0 badge).
  const { data: unreadMessages = 0 } = useQuery({
    queryKey: conversationKeys.unreadCount(),
    queryFn: async () => {
      const res = await apiClient.getUnreadConversationCount();
      return res.ok ? res.data.count : 0;
    },
    enabled: Boolean(session),
    staleTime: 30_000,
    refetchInterval: 60_000,
  });

  const headerTop = insets.top + 6;
  const dropdownTop = headerTop + HEADER_HEIGHT + 8;

  const user = session?.user;
  const currentUserId = user?.id;
  const avatarUser = useMemo(
    () => ({
      name:
        me?.name ||
        (user?.user_metadata?.full_name as string | undefined) ||
        me?.username ||
        user?.email?.split('@')[0] ||
        '',
      username:
        me?.username ||
        (user?.user_metadata?.username as string | undefined) ||
        user?.email?.split('@')[0] ||
        '',
      logoUrl: me?.logoUrl || (user?.user_metadata?.avatar_url as string | undefined),
    }),
    [me, user]
  );

  const headerContainerAnimatedStyle = useAnimatedStyle(() => {
    const isAtTop = scrollY.value <= SCROLL_CHROME_THRESHOLDS.topRestoreY;
    const isVisible = isAtTop || !isScrollingDown.value;
    const moveDuration = reduceMotion
      ? 0
      : isVisible
        ? CHROME_METRICS.headerShowMs
        : CHROME_METRICS.headerHideMs;
    const fadeDuration = reduceMotion ? 0 : isVisible ? 240 : 260;

    return {
      transform: [
        {
          translateY: withTiming(isVisible ? 0 : -(HEADER_HEIGHT + 24), {
            duration: moveDuration,
            easing: Easing.bezier(0.22, 1, 0.36, 1),
          }),
        },
      ],
      opacity: withTiming(isVisible ? 1 : 0, {
        duration: fadeDuration,
        easing: Easing.bezier(0.22, 1, 0.36, 1),
      }),
    };
  });

  // Morphing piloté strictement par `scrollY` (zéro timer autoMorph, zéro pointerEvents).
  const logoAnimatedStyle = useAnimatedStyle(() => {
    const progress = interpolate(scrollY.value, [0, 36], [0, 1], Extrapolation.CLAMP);
    return {
      opacity: interpolate(progress, [0, 0.65], [1, 0], Extrapolation.CLAMP),
      transform: reduceMotion
        ? []
        : [
            { translateY: interpolate(progress, [0, 1], [0, -6], Extrapolation.CLAMP) },
            { scale: interpolate(progress, [0, 1], [1, 0.92], Extrapolation.CLAMP) },
          ],
    };
  });

  const tabsAnimatedStyle = useAnimatedStyle(() => {
    const progress = interpolate(scrollY.value, [0, 36], [0, 1], Extrapolation.CLAMP);
    return {
      opacity: interpolate(progress, [0.35, 1], [0, 1], Extrapolation.CLAMP),
      transform: reduceMotion
        ? []
        : [
            { translateY: interpolate(progress, [0, 1], [6, 0], Extrapolation.CLAMP) },
            { scale: interpolate(progress, [0, 1], [0.94, 1], Extrapolation.CLAMP) },
          ],
    };
  });

  const toggleDropdown = () => {
    playHaptic('Light');
    setIsDropdownOpen((prev) => !prev);
  };

  const handleSelectFeedOption = (tab: FeedTab) => {
    playHaptic('Selection');
    setIsDropdownOpen(false);
    if (tab !== activeTab) {
      onSelectTab(tab);
    }
  };

  const handleAvatarPress = () => {
    playHaptic('Light');
    openDrawer();
  };

  const handleAvatarLongPress = () => {
    playHaptic('Rigid');
    setAccountSheetOpen(true);
  };

  const handleMessagesPress = () => {
    if (Platform.OS === 'web' && onPressMessages) {
      onPressMessages();
      return;
    }
    router.push(routes.mobile.messages() as Href);
  };

  const accountGroups = useMemo<NativeSheetGroup[]>(
    () => [
      {
        items: savedAccounts.map((acc) => {
          const isCurrent = acc.id === currentUserId;
          return {
            key: `header_acc_${acc.id}`,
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
              setAccountSheetOpen(false);
              if (isCurrent) return;
              playHaptic('Light');
              void switchAccount(acc.id).then((ok) => {
                if (!ok) {
                  Toast.show(
                    t('account.switch_error', 'Impossible de basculer sur ce compte'),
                    'error'
                  );
                }
              });
            },
          };
        }),
      },
    ],
    [savedAccounts, currentUserId, switchAccount]
  );

  const currentTabLabel =
    activeTab === 'for_you'
      ? t('feed.tabs.for_you', 'Pour vous')
      : t('feed.tabs.following', 'Suivis');

  const unreadLabel = unreadMessages > 99 ? '99+' : String(unreadMessages);

  return (
    <>
      <Animated.View
        style={[styles.headerContainer, { top: headerTop }, headerContainerAnimatedStyle]}
        pointerEvents="box-none"
      >
        {/* ─── Gauche : Avatar (tap → Drawer, long-press → switch compte) ─── */}
        <View style={styles.sideSlot}>
          <Pressable
            onPress={handleAvatarPress}
            onLongPress={handleAvatarLongPress}
            delayLongPress={360}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={t('nav.open_menu', 'Ouvrir le menu')}
            accessibilityHint={t('nav.account_switch_hint', 'Appui long pour changer de compte')}
            style={({ pressed }) => [styles.avatarTrigger, pressed && styles.pressed]}
          >
            <NativeAvatar user={avatarUser} size="sm" />
          </Pressable>
        </View>

        {/* ─── Centre : Logo ↔ Pour vous ▾ (100 % cliquable sans pointerEvents animé) ─── */}
        <View style={styles.centerSection}>
          <Pressable
            onPress={toggleDropdown}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={currentTabLabel}
            accessibilityState={{ expanded: isDropdownOpen }}
            style={({ pressed }) => [styles.centerTrigger, pressed && styles.pressed]}
          >
            <Animated.View style={[styles.absoluteCenter, logoAnimatedStyle]} pointerEvents="none">
              <QoeLogo height={26} color={palette.text} />
            </Animated.View>

            <Animated.View style={[styles.absoluteCenter, tabsAnimatedStyle]} pointerEvents="none">
              <View style={styles.tabTextRow}>
                <NativeText variant="heading" style={styles.tabText}>
                  {currentTabLabel}
                </NativeText>
                <ChevronDown
                  size={15}
                  color={palette.text}
                  strokeWidth={2.25}
                  style={[styles.chevronIcon, isDropdownOpen && styles.chevronIconOpen]}
                />
              </View>
            </Animated.View>
          </Pressable>
        </View>

        {/* ─── Droite : Bouton verre Messages + vrai badge non-lu ─── */}
        <View style={styles.sideSlot}>
          <View style={styles.messagesWrap}>
            <LiquidElasticButton
              size={BUTTON_SIZE}
              borderRadius={BUTTON_SIZE / 2}
              onPress={handleMessagesPress}
              accessibilityLabel={
                unreadMessages > 0
                  ? t('nav.messages_unread', 'Messages ({count} non lus)', {
                      count: unreadMessages,
                    })
                  : t('nav.messages', 'Messages')
              }
              icon={<Send size={19} color={palette.text} strokeWidth={2} />}
            />
            {unreadMessages > 0 ? (
              <View
                pointerEvents="none"
                style={[
                  styles.unreadBadge,
                  {
                    backgroundColor: palette.primary,
                    borderColor: palette.background,
                  },
                ]}
              >
                <NativeText
                  variant="micro"
                  tone="onPrimary"
                  tabularNums
                  scale={false}
                  style={styles.unreadBadgeText}
                >
                  {unreadLabel}
                </NativeText>
              </View>
            ) : null}
          </View>
        </View>
      </Animated.View>

      {/* ─── Menu déroulant flottant Liquid Glass ancré dynamiquement ─── */}
      <Modal
        visible={isDropdownOpen}
        transparent
        animationType="none"
        onRequestClose={() => setIsDropdownOpen(false)}
      >
        <Pressable style={styles.modalOverlay} onPress={() => setIsDropdownOpen(false)}>
          <Animated.View
            entering={reduceMotion ? undefined : FadeIn.duration(160)}
            exiting={reduceMotion ? undefined : FadeOut.duration(120)}
            style={[styles.dropdownModalAnchor, { top: dropdownTop }]}
          >
            <NativeGlassSurface
              tier="chrome"
              borderRadius={22}
              colorScheme={scheme}
              style={styles.dropdownCard}
            >
              <Pressable
                onPress={() => handleSelectFeedOption('for_you')}
                accessibilityRole="button"
                accessibilityState={{ selected: activeTab === 'for_you' }}
                style={({ pressed }) => [
                  styles.dropdownOption,
                  pressed && { backgroundColor: palette.surfaceSelected },
                ]}
              >
                <NativeText
                  variant={activeTab === 'for_you' ? 'bodyStrong' : 'body'}
                  tone="default"
                >
                  {t('feed.tabs.for_you', 'Pour vous')}
                </NativeText>
                {activeTab === 'for_you' ? (
                  <Check size={17} color={palette.primary} strokeWidth={2.4} />
                ) : null}
              </Pressable>

              <View style={[styles.optionDivider, { backgroundColor: palette.border }]} />

              <Pressable
                onPress={() => handleSelectFeedOption('following')}
                accessibilityRole="button"
                accessibilityState={{ selected: activeTab === 'following' }}
                style={({ pressed }) => [
                  styles.dropdownOption,
                  pressed && { backgroundColor: palette.surfaceSelected },
                ]}
              >
                <NativeText
                  variant={activeTab === 'following' ? 'bodyStrong' : 'body'}
                  tone="default"
                >
                  {t('feed.tabs.following', 'Suivis')}
                </NativeText>
                {activeTab === 'following' ? (
                  <Check size={17} color={palette.primary} strokeWidth={2.4} />
                ) : null}
              </Pressable>
            </NativeGlassSurface>
          </Animated.View>
        </Pressable>
      </Modal>

      {/* ─── Switcher de compte rapide au long-press sur l'avatar ─── */}
      <NativeSheet
        visible={accountSheetOpen}
        onClose={() => setAccountSheetOpen(false)}
        title={t('account.accounts_title', 'Comptes')}
        groups={accountGroups}
        bottomInset={insets.bottom}
      />
    </>
  );
}

const styles = StyleSheet.create({
  headerContainer: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: HEADER_HEIGHT,
    paddingHorizontal: Spacing.four,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 100,
  },
  sideSlot: {
    width: BUTTON_SIZE,
    height: BUTTON_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarTrigger: {
    width: BUTTON_SIZE,
    height: BUTTON_SIZE,
    borderRadius: BUTTON_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerSection: {
    flex: 1,
    height: HEADER_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerTrigger: {
    minWidth: 140,
    height: BUTTON_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  absoluteCenter: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabTextRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  tabText: {
    letterSpacing: -0.35,
  },
  chevronIcon: {
    marginTop: 1,
  },
  chevronIconOpen: {
    transform: [{ rotate: '180deg' }],
  },
  pressed: {
    opacity: 0.72,
  },
  messagesWrap: {
    position: 'relative',
    width: BUTTON_SIZE,
    height: BUTTON_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadBadge: {
    position: 'absolute',
    top: -2,
    right: -3,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 20,
  },
  unreadBadgeText: {
    fontSize: 10,
    lineHeight: 12,
    fontWeight: '700',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  dropdownModalAnchor: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  dropdownCard: {
    width: 212,
    paddingVertical: 6,
    paddingHorizontal: 6,
  },
  dropdownOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 16,
  },
  optionDivider: {
    height: StyleSheet.hairlineWidth,
    marginHorizontal: 10,
    marginVertical: 2,
  },
});

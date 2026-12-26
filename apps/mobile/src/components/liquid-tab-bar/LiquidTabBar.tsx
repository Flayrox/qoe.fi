import { routes } from '@qoe/config/routes';
import { notificationKeys } from '@qoe/sdk/mobile';
import { useQuery } from '@tanstack/react-query';
import { router, type Href } from 'expo-router';
import {
  Bell,
  CalendarDays,
  Circle,
  Compass,
  Feather,
  FilePenLine,
  FileText,
  House,
  Plus,
  Send,
} from 'lucide-react-native';
import React, { useContext, useEffect, useMemo, useState } from 'react';
import { Platform, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withSpring,
  withTiming,
  type WithSpringConfig,
} from 'react-native-reanimated';

import { DrawerContext } from '@/components/drawer/drawer-context';
import { useScrollCoordination } from '@/components/scroll/scroll-context';
import {
  NativeAvatar,
  NativeGlassGroup,
  NativeGlassSurface,
  NativeSheet,
  useNativeTheme,
  type NativeSheetGroup,
} from '@/components/ui';
import { useAuth } from '@/features/auth/auth-provider';
import { useStudioWorkspace } from '@/features/studio/studio-context';
import { useMe } from '@/hooks/use-me';
import { useReduceMotion } from '@/hooks/use-user-settings';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';
import { SPRING_ELASTIC, SPRING_SNAPPY, TIMING_MICRO } from '@/lib/motion';

import type { LiquidTabBarProps, NavigationRoute, TabIconConfig } from './LiquidTabBar.types';

/** Libellés annoncés par le lecteur d'écran, par nom de route. */
const TAB_LABELS: Record<string, string> = {
  index: t('tabs.home', 'Accueil'),
  explore: t('tabs.explore', 'Explorer'),
  notifications: t('tabs.activity', 'Activité'),
  profile: t('tabs.profile', 'Profil'),
};

const COMPOSE_SIZE = 52;
const COMPOSE_GAP_ABOVE_BAR = 68;
const ISLAND_GAP = 10;
const HORIZONTAL_MARGIN = 16;
const DEFAULT_MAX_WIDTH = 324;
const TRACK_PADDING = 5;
const PILL_VERTICAL_PADDING = 4;
const DRAG_THRESHOLD = 5;
const BAR_RETRACT_Y = 74;
const FAB_RETRACT_Y = 56;

const computeBrakingBreach = (overdrag: number) => {
  'worklet';
  if (overdrag <= 14) return 0;
  const excess = overdrag - 14;
  return 4.5 * (excess / (excess + 42));
};

const springOrSnap = (value: number, config: WithSpringConfig, reduced: boolean) => {
  'worklet';
  return reduced ? value : withSpring(value, config);
};

interface TabAvatarProps {
  name: string;
  username: string;
  logoUrl?: string;
}

function TabIcon({
  name,
  isFocused,
  iconConfig,
  activeColor,
  inactiveColor,
  unreadNotifications,
  badgeColor,
  badgeBorderColor,
  userAvatar,
}: {
  name: string;
  isFocused: boolean;
  iconConfig?: TabIconConfig;
  activeColor: string;
  inactiveColor: string;
  unreadNotifications: number;
  badgeColor: string;
  badgeBorderColor: string;
  userAvatar: TabAvatarProps;
}) {
  const color = isFocused ? activeColor : inactiveColor;
  const strokeWidth = isFocused ? 2.25 : 1.85;

  if (iconConfig?.customRender) {
    return (
      <View style={styles.tabItem}>{iconConfig.customRender({ isFocused, color, size: 24 })}</View>
    );
  }

  let content: React.ReactNode;
  switch (name) {
    case 'index':
      content = (
        <House
          size={24}
          color={color}
          strokeWidth={strokeWidth}
          fill={isFocused ? color : 'none'}
        />
      );
      break;
    case 'explore':
      content = <Compass size={24} color={color} strokeWidth={strokeWidth} />;
      break;
    case 'notifications':
      content = (
        <View style={styles.iconWrapper}>
          <Bell
            size={24}
            color={color}
            strokeWidth={strokeWidth}
            fill={isFocused ? color : 'none'}
          />
          {unreadNotifications > 0 ? (
            <View
              style={[
                styles.unreadDot,
                { backgroundColor: badgeColor, borderColor: badgeBorderColor },
              ]}
            />
          ) : null}
        </View>
      );
      break;
    case 'profile':
      content = <NativeAvatar user={userAvatar} size="tab" ring={isFocused ? 'active' : 'none'} />;
      break;
    case 'messages':
      content = <Send size={22} color={color} strokeWidth={strokeWidth} />;
      break;
    default:
      content = <Circle size={22} color={color} strokeWidth={strokeWidth} />;
  }

  return <View style={styles.tabItem}>{content}</View>;
}

export function LiquidTabBar({
  state,
  navigation,
  insets,
  variant = 'regular',
  iconsMap,
  glassProps,
  activeTintColor,
  inactiveTintColor,
  glassTintColor,
  bottomOffset: customBottomOffset,
  maxWidth = DEFAULT_MAX_WIDTH,
  containerStyle,
}: LiquidTabBarProps) {
  const { palette, scheme } = useNativeTheme();
  const reduceMotion = useReduceMotion();
  const { width: screenWidth } = useWindowDimensions();

  const drawerProgress = useContext(DrawerContext)?.progress;
  const { scrollY, isScrollingDown, isDragging, hasTriggeredCompact, forceExpandTabBar } =
    useScrollCoordination();

  const { session } = useAuth();
  const { data: me } = useMe();
  const { isCreator } = useStudioWorkspace();
  const [quickCreateOpen, setQuickCreateOpen] = useState(false);

  // Vrai compteur de notifications non-lues (0 non-lu = 0 pastille).
  const { data: unreadNotifications = 0 } = useQuery({
    queryKey: notificationKeys.unreadCount(),
    queryFn: async () => {
      const res = await apiClient.getUnreadNotificationCount();
      return res.ok ? res.data.count : 0;
    },
    enabled: Boolean(session),
    staleTime: 30_000,
    refetchInterval: 60_000,
  });

  const bottomOffset =
    customBottomOffset ??
    (Platform.OS === 'ios' ? (insets?.bottom && insets.bottom > 0 ? insets.bottom - 14 : 14) : 16);

  const resolvedActiveColor = activeTintColor ?? palette.text;
  const resolvedInactiveColor = inactiveTintColor ?? palette.textSecondary;

  const user = session?.user;
  const userAvatar = useMemo<TabAvatarProps>(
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

  // 4 onglets natifs du manifeste : Accueil · Explorer · Activité · Profil.
  const visibleRoutes = useMemo(
    () => (state?.routes ?? []).filter((r) => r.name !== 'messages' && r.name !== 'search'),
    [state?.routes]
  );
  const tabCount = visibleRoutes.length;

  const currentVisibleIndex = Math.max(
    0,
    visibleRoutes.findIndex((r) => r.name === state?.routes?.[state.index]?.name)
  );

  // 4 onglets strictement égaux dans une pillule centrée et symétrique
  // (le FAB `+` flotte au-dessus à droite et ne rogne plus la largeur de la barre).
  const tabWidth = useMemo(() => {
    const barWidth = Math.max(0, Math.min(screenWidth - HORIZONTAL_MARGIN * 2, maxWidth));
    const trackWidth = Math.max(0, barWidth - TRACK_PADDING * 2);
    return trackWidth > 0 ? trackWidth / Math.max(1, tabCount) : 68;
  }, [screenWidth, maxWidth, tabCount]);

  const pillTranslateX = useSharedValue(currentVisibleIndex * tabWidth);
  const pillScale = useSharedValue(1);
  const pillOpacity = useSharedValue(0.86);
  const activeFocus = useSharedValue(0);
  const barScale = useSharedValue(1);
  const barTranslateX = useSharedValue(0);
  const barScaleX = useSharedValue(1);
  const composeTranslateX = useSharedValue(0);
  const composeTranslateY = useSharedValue(0);
  const composeScale = useSharedValue(1);
  const didComposeLongPress = useSharedValue(false);
  const hasCollidedBar = useSharedValue(false);
  const hasCollidedCompose = useSharedValue(false);
  const isInteracting = useSharedValue(false);
  const hasMoved = useSharedValue(false);
  const startX = useSharedValue(0);
  const activeHoverIndex = useSharedValue(currentVisibleIndex);

  const triggerSelectionHaptic = () => playHaptic('Selection');
  const triggerCollisionHaptic = () => playHaptic('Rigid');
  const triggerLightHaptic = () => playHaptic('Light');

  const openCompose = () => {
    playHaptic('Medium');
    router.push(routes.mobile.compose() as Href);
  };

  const openQuickCreate = () => {
    playHaptic('Rigid');
    setQuickCreateOpen(true);
  };

  const triggerNavigation = (targetIndex: number) => {
    forceExpandTabBar();
    const route = visibleRoutes[targetIndex];
    if (!route) return;
    const actualIndex = state.routes.findIndex((r) => r.name === route.name);
    if (actualIndex !== state.index) {
      playHaptic('Light');
      navigation.navigate(route.name);
    } else {
      navigation.emit?.({ type: 'tabPress', target: route.key, canPreventDefault: true });
    }
  };

  useEffect(() => {
    forceExpandTabBar();
    if (!isInteracting.value && state) {
      const targetOffset = currentVisibleIndex * tabWidth;
      pillTranslateX.value = reduceMotion
        ? withTiming(targetOffset, { duration: 0 })
        : withSpring(targetOffset, SPRING_SNAPPY);
    }
  }, [
    currentVisibleIndex,
    tabWidth,
    forceExpandTabBar,
    isInteracting,
    pillTranslateX,
    reduceMotion,
    state,
  ]);

  const panGesture = Gesture.Pan()
    .minDistance(0)
    .onTouchesDown((_event, manager) => {
      if (drawerProgress && drawerProgress.value > 0.05) manager.fail();
    })
    .onBegin((e) => {
      if (drawerProgress && drawerProgress.value > 0.05) return;
      activeFocus.value = 1;
      isInteracting.value = true;
      hasMoved.value = false;
      hasCollidedBar.value = false;
      startX.value = e.x;
      activeHoverIndex.value = currentVisibleIndex;
      if (!reduceMotion) {
        barScale.value = withSpring(1.025, SPRING_SNAPPY);
        pillScale.value = withSpring(1.03, SPRING_SNAPPY);
      }
      pillOpacity.value = withTiming(0.88, reduceMotion ? { duration: 0 } : TIMING_MICRO);
    })
    .onUpdate((e) => {
      if (drawerProgress && drawerProgress.value > 0.05) return;
      if (Math.abs(e.x - startX.value) > DRAG_THRESHOLD) hasMoved.value = true;
      if (!hasMoved.value || tabCount <= 0) return;

      const relativeX = e.x - TRACK_PADDING;
      const maxBound = (tabCount - 1) * tabWidth;
      const idealPillX = relativeX - tabWidth / 2;
      const hoveredIndex = Math.max(0, Math.min(tabCount - 1, Math.floor(relativeX / tabWidth)));

      if (idealPillX < 0) {
        const overdrag = Math.abs(idealPillX);
        pillTranslateX.value = springOrSnap(
          -computeBrakingBreach(overdrag),
          SPRING_SNAPPY,
          reduceMotion
        );
        barTranslateX.value = springOrSnap(
          -Math.pow(overdrag, 0.6) * 0.4,
          SPRING_SNAPPY,
          reduceMotion
        );
        barScaleX.value = springOrSnap(1 + (overdrag / 360) * 0.035, SPRING_SNAPPY, reduceMotion);
        composeTranslateX.value = springOrSnap(0, SPRING_SNAPPY, reduceMotion);
      } else if (idealPillX > maxBound) {
        const overdrag = idealPillX - maxBound;
        const barPush = reduceMotion ? 0 : Math.pow(overdrag, 0.6) * 0.4;
        pillTranslateX.value = springOrSnap(
          maxBound + computeBrakingBreach(overdrag),
          SPRING_SNAPPY,
          reduceMotion
        );
        barTranslateX.value = springOrSnap(barPush, SPRING_SNAPPY, reduceMotion);
        barScaleX.value = springOrSnap(1 + (overdrag / 360) * 0.035, SPRING_SNAPPY, reduceMotion);
        if (barPush > 6) {
          composeTranslateX.value = withSpring((barPush - 6) * 0.65, SPRING_SNAPPY);
          if (!hasCollidedBar.value) {
            hasCollidedBar.value = true;
            runOnJS(triggerCollisionHaptic)();
          }
        } else {
          composeTranslateX.value = springOrSnap(0, SPRING_SNAPPY, reduceMotion);
          hasCollidedBar.value = false;
        }
      } else {
        pillTranslateX.value = springOrSnap(idealPillX, SPRING_SNAPPY, reduceMotion);
        barTranslateX.value = springOrSnap(0, SPRING_SNAPPY, reduceMotion);
        barScaleX.value = springOrSnap(1, SPRING_SNAPPY, reduceMotion);
        composeTranslateX.value = springOrSnap(0, SPRING_SNAPPY, reduceMotion);
        hasCollidedBar.value = false;
      }

      if (hoveredIndex !== activeHoverIndex.value) {
        activeHoverIndex.value = hoveredIndex;
        runOnJS(triggerSelectionHaptic)();
      }
    })
    .onFinalize((e) => {
      if (drawerProgress && drawerProgress.value > 0.05) return;
      activeFocus.value = 0;
      isInteracting.value = false;
      barScale.value = springOrSnap(1, SPRING_SNAPPY, reduceMotion);
      barScaleX.value = springOrSnap(1, SPRING_SNAPPY, reduceMotion);
      pillScale.value = springOrSnap(1, SPRING_SNAPPY, reduceMotion);
      barTranslateX.value = springOrSnap(0, SPRING_SNAPPY, reduceMotion);
      composeTranslateX.value = springOrSnap(0, SPRING_SNAPPY, reduceMotion);
      pillOpacity.value = withTiming(0.86, reduceMotion ? { duration: 0 } : TIMING_MICRO);

      const releaseIndex = Math.max(
        0,
        Math.min(tabCount - 1, Math.floor((e.x - TRACK_PADDING) / Math.max(1, tabWidth)))
      );
      pillTranslateX.value = springOrSnap(releaseIndex * tabWidth, SPRING_SNAPPY, reduceMotion);
      runOnJS(triggerNavigation)(releaseIndex);
      hasMoved.value = false;
    });

  const composeLongPressGesture = Gesture.LongPress()
    .enabled(isCreator)
    .minDuration(380)
    .maxDistance(16)
    .onStart(() => {
      didComposeLongPress.value = true;
      runOnJS(openQuickCreate)();
    });

  const composePanGesture = Gesture.Pan()
    .minDistance(0)
    .onBegin(() => {
      activeFocus.value = 2;
      didComposeLongPress.value = false;
      hasCollidedCompose.value = false;
      composeScale.value = springOrSnap(1.06, SPRING_SNAPPY, reduceMotion);
      runOnJS(triggerLightHaptic)();
    })
    .onUpdate((e) => {
      if (reduceMotion) return;
      const dist = Math.sqrt(e.translationX * e.translationX + e.translationY * e.translationY);
      const factor = (1 / (1 + dist / 40)) * 0.65;
      const dx = e.translationX * factor;
      composeTranslateX.value = withSpring(dx, SPRING_SNAPPY);
      composeTranslateY.value = withSpring(e.translationY * factor, SPRING_SNAPPY);
      if (dx < -8) {
        barTranslateX.value = withSpring(-(Math.abs(dx) - 8) * 0.45, SPRING_SNAPPY);
        if (!hasCollidedCompose.value) {
          hasCollidedCompose.value = true;
          runOnJS(triggerCollisionHaptic)();
        }
      } else {
        barTranslateX.value = withSpring(0, SPRING_SNAPPY);
        hasCollidedCompose.value = false;
      }
    })
    .onFinalize((e) => {
      const dist = Math.sqrt(e.translationX * e.translationX + e.translationY * e.translationY);
      activeFocus.value = 0;
      composeTranslateX.value = springOrSnap(0, SPRING_ELASTIC, reduceMotion);
      composeTranslateY.value = springOrSnap(0, SPRING_ELASTIC, reduceMotion);
      composeScale.value = springOrSnap(1, SPRING_ELASTIC, reduceMotion);
      barTranslateX.value = springOrSnap(0, SPRING_ELASTIC, reduceMotion);
      if (!didComposeLongPress.value && dist < 38) runOnJS(openCompose)();
    });

  const composedActionGesture = Gesture.Simultaneous(composeLongPressGesture, composePanGesture);

  const retractProgress = useDerivedValue(() => {
    const interacting = isInteracting.value || activeFocus.value > 0;
    const shouldRetract =
      !interacting &&
      scrollY.value > 24 &&
      (isScrollingDown.value || (hasTriggeredCompact.value && isDragging.value));
    const target = shouldRetract ? 1 : 0;
    return reduceMotion ? target : withSpring(target, SPRING_SNAPPY);
  }, [reduceMotion]);

  const barContainerStyle = useAnimatedStyle(() => {
    const dp = drawerProgress ? drawerProgress.value : 0;
    const rp = retractProgress.value;

    const drawerOpacity = interpolate(dp, [0, 0.55], [1, 0], Extrapolation.CLAMP);
    const drawerScale = interpolate(dp, [0, 1], [1, 0.84], Extrapolation.CLAMP);
    const drawerX = interpolate(dp, [0, 1], [0, 28], Extrapolation.CLAMP);
    const drawerY = interpolate(dp, [0, 1], [0, 20], Extrapolation.CLAMP);

    const scrollOpacity = interpolate(rp, [0, 0.85], [1, 0], Extrapolation.CLAMP);
    const scrollScale = interpolate(rp, [0, 1], [1, 0.86], Extrapolation.CLAMP);
    const scrollYOffset = interpolate(rp, [0, 1], [0, BAR_RETRACT_Y], Extrapolation.CLAMP);

    return {
      zIndex: activeFocus.value === 1 ? 30 : 10,
      opacity: drawerOpacity * scrollOpacity,
      transform: [
        { translateX: barTranslateX.value + drawerX },
        { translateY: drawerY + scrollYOffset },
        { scale: barScale.value * drawerScale * scrollScale },
        { scaleX: barScaleX.value },
      ],
    };
  });

  const composeContainerStyle = useAnimatedStyle(() => {
    const dp = drawerProgress ? drawerProgress.value : 0;
    const rp = retractProgress.value;

    const drawerOpacity = interpolate(dp, [0, 0.5], [1, 0], Extrapolation.CLAMP);
    const drawerScale = interpolate(dp, [0, 1], [1, 0.55], Extrapolation.CLAMP);
    const drawerX = interpolate(dp, [0, 1], [0, 24], Extrapolation.CLAMP);

    const scrollYOffset = interpolate(rp, [0, 1], [0, FAB_RETRACT_Y], Extrapolation.CLAMP);
    const scrollScale = interpolate(rp, [0, 1], [1, 0.78], Extrapolation.CLAMP);
    const scrollOpacity = interpolate(rp, [0, 1], [1, 0.9], Extrapolation.CLAMP);

    return {
      zIndex: activeFocus.value === 2 ? 30 : 20,
      opacity: drawerOpacity * scrollOpacity,
      transform: [
        { translateX: composeTranslateX.value + drawerX },
        { translateY: composeTranslateY.value + scrollYOffset },
        { scale: composeScale.value * drawerScale * scrollScale },
      ],
    };
  });

  const pillAnimatedStyle = useAnimatedStyle(() => ({
    opacity: pillOpacity.value,
    width: tabWidth,
    transform: [{ translateX: pillTranslateX.value }, { scale: pillScale.value }],
  }));

  const resolvedGlassVariant = variant === 'regular' && scheme === 'dark' ? 'clear' : variant;

  const quickCreateGroups = useMemo<NativeSheetGroup[]>(() => {
    const go = (path: string) => {
      setQuickCreateOpen(false);
      playHaptic('Light');
      router.push(path as Href);
    };
    return [
      {
        items: [
          {
            key: 'thought',
            label: t('compose.quick_thought', 'Nouvelle pensée'),
            icon: Feather,
            onPress: () => go(routes.mobile.compose('thought')),
          },
          {
            key: 'article',
            label: t('compose.quick_article', 'Nouvel article'),
            icon: FileText,
            onPress: () => go(routes.mobile.creator.newArticle()),
          },
          {
            key: 'drafts',
            label: t('compose.quick_drafts', 'Mes brouillons'),
            icon: FilePenLine,
            onPress: () => go(routes.mobile.creator.articles()),
          },
          {
            key: 'agenda',
            label: t('compose.quick_agenda', 'Agenda éditorial'),
            icon: CalendarDays,
            onPress: () => go(routes.mobile.creator.agenda()),
          },
        ],
      },
    ];
  }, []);

  if (!state || !state.routes) return null;

  return (
    <>
      <View
        style={[styles.wrapper, { bottom: bottomOffset }, containerStyle]}
        pointerEvents="box-none"
      >
        <View style={styles.islandOuter} pointerEvents="box-none">
          <GestureDetector gesture={composedActionGesture}>
            <Animated.View
              style={[styles.composeButtonWrapper, styles.composeFloat, composeContainerStyle]}
              accessible
              accessibilityRole="button"
              accessibilityLabel={t('tabs.compose', 'Écrire une pensée')}
              accessibilityHint={
                isCreator
                  ? t(
                      'tabs.compose_creator_hint',
                      'Appui long pour créer un article ou ouvrir vos brouillons'
                    )
                  : undefined
              }
            >
              <View
                style={[
                  styles.composeFab,
                  {
                    backgroundColor: palette.primary,
                    shadowColor: palette.shadow,
                  },
                ]}
              >
                <Plus size={25} color={palette.onPrimary} strokeWidth={2.5} />
              </View>
            </Animated.View>
          </GestureDetector>

          <NativeGlassGroup spacing={ISLAND_GAP} style={styles.islandRow} pointerEvents="box-none">
            <GestureDetector gesture={panGesture}>
              <Animated.View style={[styles.mainBarWrapper, { maxWidth }, barContainerStyle]}>
                <NativeGlassSurface
                  tier="hero"
                  variant={resolvedGlassVariant}
                  colorScheme={scheme}
                  interactive={false}
                  intensity={34}
                  borderRadius={34}
                  tintColor={glassTintColor}
                  glassProps={glassProps}
                  style={styles.barSurface}
                >
                  <View style={styles.trackContainer}>
                    <Animated.View
                      style={[
                        styles.activePill,
                        { backgroundColor: palette.surfaceSelected },
                        pillAnimatedStyle,
                      ]}
                    />
                    <View style={styles.tabsRow}>
                      {visibleRoutes.map((route: NavigationRoute, index: number) => {
                        const isFocused = currentVisibleIndex === index;
                        return (
                          <View
                            key={route.key}
                            style={[styles.tabItemCell, { width: tabWidth }]}
                            accessible
                            accessibilityRole="button"
                            accessibilityLabel={TAB_LABELS[route.name] ?? route.name}
                            accessibilityState={{ selected: isFocused }}
                          >
                            <TabIcon
                              name={route.name}
                              isFocused={isFocused}
                              iconConfig={iconsMap?.[route.name]}
                              activeColor={resolvedActiveColor}
                              inactiveColor={resolvedInactiveColor}
                              unreadNotifications={unreadNotifications}
                              badgeColor={palette.primary}
                              badgeBorderColor={palette.background}
                              userAvatar={userAvatar}
                            />
                          </View>
                        );
                      })}
                    </View>
                  </View>
                </NativeGlassSurface>
              </Animated.View>
            </GestureDetector>
          </NativeGlassGroup>
        </View>
      </View>

      {isCreator ? (
        <NativeSheet
          visible={quickCreateOpen}
          onClose={() => setQuickCreateOpen(false)}
          title={t('compose.quick_title', 'Créer')}
          groups={quickCreateGroups}
          bottomInset={insets?.bottom ?? 16}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: HORIZONTAL_MARGIN,
    right: HORIZONTAL_MARGIN,
    alignItems: 'center',
  },
  islandOuter: { width: '100%', alignItems: 'center', position: 'relative' },
  islandRow: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  mainBarWrapper: { width: '100%', position: 'relative', alignSelf: 'center' },
  barSurface: { paddingHorizontal: TRACK_PADDING },
  trackContainer: {
    position: 'relative',
    width: '100%',
    borderRadius: 34,
    borderCurve: 'continuous',
  },
  activePill: {
    position: 'absolute',
    left: 0,
    top: PILL_VERTICAL_PADDING,
    bottom: PILL_VERTICAL_PADDING,
    borderRadius: 28,
    borderCurve: 'continuous',
    zIndex: 1,
  },
  tabsRow: { flexDirection: 'row', width: '100%', zIndex: 2 },
  tabItemCell: { alignItems: 'center', justifyContent: 'center' },
  tabItem: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 13,
    position: 'relative',
  },
  iconWrapper: { position: 'relative', alignItems: 'center', justifyContent: 'center' },
  unreadDot: {
    position: 'absolute',
    top: -1,
    right: -2,
    width: 8,
    height: 8,
    borderRadius: 4,
    borderWidth: 1.5,
  },
  composeButtonWrapper: { position: 'relative' },
  composeFloat: {
    position: 'absolute',
    right: 0,
    bottom: COMPOSE_GAP_ABOVE_BAR,
  },
  composeFab: {
    width: COMPOSE_SIZE,
    height: COMPOSE_SIZE,
    borderRadius: COMPOSE_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.34,
    shadowRadius: 12,
    elevation: 8,
  },
});

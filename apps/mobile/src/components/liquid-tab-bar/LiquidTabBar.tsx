import { routes } from '@qoe/config/routes';
import { notificationKeys } from '@qoe/sdk/mobile';
import { useQuery } from '@tanstack/react-query';
import { router, type Href } from 'expo-router';
import {
  AtSign,
  Bell,
  Bookmark,
  CalendarDays,
  ChartColumn,
  Circle,
  Compass,
  Feather,
  FilePenLine,
  FileText,
  House,
  LayoutDashboard,
  Plus,
  Send,
  Users,
} from 'lucide-react-native';
import React, { useContext, useEffect, useMemo, useState } from 'react';
import { Platform, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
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
  library: t('tabs.library', 'Bibliothèque'),
  notifications: t('tabs.activity', 'Activité'),
  profile: t('tabs.profile', 'Profil'),
  'studio-hub': t('studio.tab_hub', 'Studio'),
  'studio-articles': t('studio.tab_content', 'Articles'),
  'studio-analytics': t('studio.tab_analytics', 'Stats'),
  'studio-audience': t('studio.tab_audience', 'Audience'),
};

// Géométrie mesurée sur iOS 26 (430pt @3x) :
// - Pillule étendue : 60pt de haut, marges 18pt, 4 onglets égaux.
// - État réduit au scroll : cercle verre 49×49pt ancré en bas à gauche (onglet actif)
//   + FAB `+` 49×49pt qui descend s'aligner au pixel en bas à droite.
const EXPANDED_HEIGHT = 60;
const COLLAPSED_SIZE = 49;
const COMPOSE_SIZE = 49;
const FAB_ABOVE_GAP = 14;
const FAB_BASE_BOTTOM = EXPANDED_HEIGHT + FAB_ABOVE_GAP; // 74pt au-dessus du bas de la pillule
const ISLAND_GAP = 10;
const HORIZONTAL_MARGIN = 18;
const DEFAULT_MAX_WIDTH = 404;
const TRACK_PADDING = 5;
const PILL_VERTICAL_PADDING = 5;
const DRAG_THRESHOLD = 5;

const HIDE_SLIDE_Y = 96;
const VISIBILITY_EASING = Easing.bezier(0.22, 1, 0.36, 1);

// Ressort liquide amorti (~380ms, zéro rebond sec) fidèle à UITabBar iOS 26.
const SPRING_LIQUID_MORPH: WithSpringConfig = {
  mass: 0.9,
  damping: 24,
  stiffness: 205,
  overshootClamping: true,
};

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
  const strokeWidth = isFocused ? 2.45 : 1.8;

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
    case 'library':
      content = (
        <Bookmark
          size={23}
          color={color}
          strokeWidth={strokeWidth}
          fill={isFocused ? color : 'none'}
        />
      );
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
    case 'studio-hub':
      content = <LayoutDashboard size={22} color={color} strokeWidth={strokeWidth} />;
      break;
    case 'studio-articles':
      content = <FileText size={22} color={color} strokeWidth={strokeWidth} />;
      break;
    case 'studio-analytics':
      content = <ChartColumn size={22} color={color} strokeWidth={strokeWidth} />;
      break;
    case 'studio-audience':
      content = <Users size={22} color={color} strokeWidth={strokeWidth} />;
      break;
    default:
      content = <Circle size={22} color={color} strokeWidth={strokeWidth} />;
  }

  return (
    <View style={[styles.tabItem, !isFocused && name !== 'profile' && styles.tabItemInactive]}>
      {content}
    </View>
  );
}

/**
 * Cellule d'onglet animée pendant le morphing :
 * - Onglet actif : glisse au centre exact du cercle verre `49×49pt` et reste net.
 * - Autres onglets : s'effacent en douceur avant le passage du bord droit.
 */
function AnimatedTabCell({
  route,
  index,
  isFocused,
  tabWidth,
  morphProgress,
  iconConfig,
  activeColor,
  inactiveColor,
  unreadNotifications,
  badgeColor,
  badgeBorderColor,
  userAvatar,
}: {
  route: NavigationRoute;
  index: number;
  isFocused: boolean;
  tabWidth: number;
  morphProgress: SharedValue<number>;
  iconConfig?: TabIconConfig;
  activeColor: string;
  inactiveColor: string;
  unreadNotifications: number;
  badgeColor: string;
  badgeBorderColor: string;
  userAvatar: TabAvatarProps;
}) {
  // Décalage X pour centrer exactement cet onglet dans le cercle gauche `COLLAPSED_SIZE`.
  const expandedCenterX = TRACK_PADDING + index * tabWidth + tabWidth / 2;
  const collapseShiftX = COLLAPSED_SIZE / 2 - expandedCenterX;

  const cellStyle = useAnimatedStyle(() => {
    const mp = morphProgress.value;
    if (isFocused) {
      return {
        opacity: 1,
        transform: [
          { translateX: interpolate(mp, [0, 1], [0, collapseShiftX], Extrapolation.CLAMP) },
          { scale: interpolate(mp, [0, 1], [1, 0.92], Extrapolation.CLAMP) },
        ],
      };
    }

    return {
      opacity: interpolate(mp, [0, 0.42], [1, 0], Extrapolation.CLAMP),
      transform: [
        { translateX: interpolate(mp, [0, 0.5], [0, -14], Extrapolation.CLAMP) },
        { scale: interpolate(mp, [0, 0.5], [1, 0.72], Extrapolation.CLAMP) },
      ],
    };
  }, [isFocused, collapseShiftX]);

  return (
    <Animated.View
      style={[styles.tabItemCell, { width: tabWidth }, cellStyle]}
      accessible
      accessibilityRole="button"
      accessibilityLabel={TAB_LABELS[route.name] ?? route.name}
      accessibilityState={{ selected: isFocused }}
    >
      <TabIcon
        name={route.name}
        isFocused={isFocused}
        iconConfig={iconConfig}
        activeColor={activeColor}
        inactiveColor={inactiveColor}
        unreadNotifications={unreadNotifications}
        badgeColor={badgeColor}
        badgeBorderColor={badgeBorderColor}
        userAvatar={userAvatar}
      />
    </Animated.View>
  );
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
  visible = true,
  fabMode = 'compose',
  mentionHandle = '',
  isNestedOnStack = false,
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
    (Platform.OS === 'ios' ? (insets?.bottom && insets.bottom > 0 ? insets.bottom - 14 : 18) : 16);

  const resolvedActiveColor = activeTintColor ?? palette.text;
  const resolvedInactiveColor = inactiveTintColor ?? palette.text;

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

  // Largeur complète de la pillule (calibrée `screenWidth - 36pt`, plafonnée à `maxWidth`).
  const fullBarWidth = useMemo(
    () => Math.max(COLLAPSED_SIZE, Math.min(screenWidth - HORIZONTAL_MARGIN * 2, maxWidth)),
    [screenWidth, maxWidth]
  );

  const tabWidth = useMemo(() => {
    const trackWidth = Math.max(0, fullBarWidth - TRACK_PADDING * 2);
    return trackWidth > 0 ? trackWidth / Math.max(1, tabCount) : 68;
  }, [fullBarWidth, tabCount]);
  const tabWidthSV = useSharedValue(tabWidth);
  useEffect(() => {
    tabWidthSV.value = tabWidth;
  }, [tabWidth, tabWidthSV]);

  const pillTranslateX = useSharedValue(currentVisibleIndex * tabWidth);
  const pillScale = useSharedValue(1);
  const pillOpacity = useSharedValue(0);
  const activeFocus = useSharedValue(0);
  const barScale = useSharedValue(1);
  const barTranslateX = useSharedValue(0);
  const barScaleX = useSharedValue(1);
  const composeTranslateX = useSharedValue(0);
  const composeTranslateY = useSharedValue(0);
  const composeScale = useSharedValue(1);
  const didComposeLongPress = useSharedValue(false);
  const hasCollidedBar = useSharedValue(false);
  const isInteracting = useSharedValue(false);
  const hasMoved = useSharedValue(false);
  const startX = useSharedValue(0);
  const activeHoverIndex = useSharedValue(currentVisibleIndex);

  const triggerSelectionHaptic = () => playHaptic('Selection');
  const triggerCollisionHaptic = () => playHaptic('Rigid');
  const triggerLightHaptic = () => playHaptic('Light');

  const visibilityProgress = useSharedValue(visible ? 1 : 0);

  useEffect(() => {
    const target = visible ? 1 : 0;
    visibilityProgress.value = reduceMotion
      ? target
      : withTiming(target, {
          duration: visible ? 240 : 200,
          easing: VISIBILITY_EASING,
        });
  }, [visible, reduceMotion, visibilityProgress]);

  const openCompose = () => {
    playHaptic('Medium');
    if (fabMode === 'article') {
      router.push(routes.mobile.creator.newArticle() as Href);
      return;
    }
    if (fabMode === 'mention') {
      const cleanHandle = mentionHandle.replace(/^@/, '').trim();
      router.push({
        pathname: '/compose',
        params: cleanHandle ? { mention: cleanHandle } : undefined,
      } as Href);
      return;
    }
    router.push(routes.mobile.compose() as Href);
  };

  const openQuickCreate = () => {
    playHaptic('Rigid');
    setQuickCreateOpen(true);
  };

  const expandFromCollapsed = () => {
    playHaptic('Light');
    forceExpandTabBar();
  };

  const triggerNavigation = (targetIndex: number) => {
    forceExpandTabBar();
    const route = visibleRoutes[targetIndex];
    if (!route) return;
    const actualIndex = state.routes.findIndex((r) => r.name === route.name);

    // Sur un écran empilé au-dessus de `(tabs)` (ex. `/user/[username]`), on
    // bascule l'onglet sous-jacent puis on dépile proprement vers `(tabs)` :
    // une seule transition native, jamais d'empilement de faux onglet.
    if (isNestedOnStack) {
      playHaptic('Light');
      if (actualIndex !== state.index) {
        navigation.navigate(route.name);
      }
      if (router.canDismiss()) {
        router.dismissAll();
      } else if (router.canGoBack()) {
        router.back();
      }
      return;
    }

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

  // 0 = pillule complète + FAB au-dessus ; 1 = cercle verre gauche + FAB aligné en bas à droite.
  // Seule l'interaction sur la pillule (`activeFocus === 1`) suspend le morphing :
  // appuyer sur le FAB `+` (`activeFocus === 2`) ne doit jamais ré-étendre la barre.
  const morphProgress = useDerivedValue<number>(() => {
    const interacting = isInteracting.value || activeFocus.value === 1;
    const shouldCollapse =
      !interacting &&
      scrollY.value > 80 &&
      (isScrollingDown.value || (hasTriggeredCompact.value && isDragging.value));
    const target: number = shouldCollapse ? 1 : 0;
    return reduceMotion ? target : withSpring(target, SPRING_LIQUID_MORPH);
  }, [reduceMotion]);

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
      pillOpacity.value = withTiming(1, reduceMotion ? { duration: 0 } : TIMING_MICRO);
    })
    .onUpdate((e) => {
      if (drawerProgress && drawerProgress.value > 0.05) return;
      if (morphProgress.value > 0.5) return;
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
        if (barPush > 6 && !hasCollidedBar.value) {
          hasCollidedBar.value = true;
          runOnJS(triggerCollisionHaptic)();
        } else if (barPush <= 6) {
          hasCollidedBar.value = false;
        }
      } else {
        pillTranslateX.value = springOrSnap(idealPillX, SPRING_SNAPPY, reduceMotion);
        barTranslateX.value = springOrSnap(0, SPRING_SNAPPY, reduceMotion);
        barScaleX.value = springOrSnap(1, SPRING_SNAPPY, reduceMotion);
        hasCollidedBar.value = false;
      }

      if (hoveredIndex !== activeHoverIndex.value) {
        activeHoverIndex.value = hoveredIndex;
        runOnJS(triggerSelectionHaptic)();
      }
    })
    .onFinalize((e) => {
      if (drawerProgress && drawerProgress.value > 0.05) return;
      const wasCollapsed = morphProgress.value > 0.5;
      activeFocus.value = 0;
      isInteracting.value = false;
      barScale.value = springOrSnap(1, SPRING_SNAPPY, reduceMotion);
      barScaleX.value = springOrSnap(1, SPRING_SNAPPY, reduceMotion);
      pillScale.value = springOrSnap(1, SPRING_SNAPPY, reduceMotion);
      barTranslateX.value = springOrSnap(0, SPRING_SNAPPY, reduceMotion);
      pillOpacity.value = withTiming(
        0,
        reduceMotion ? { duration: 0 } : { duration: 220, easing: VISIBILITY_EASING }
      );

      // En mode réduit (cercle gauche), un tap ré-étend la barre en douceur.
      if (wasCollapsed) {
        runOnJS(expandFromCollapsed)();
        hasMoved.value = false;
        return;
      }

      const releaseIndex = Math.max(
        0,
        Math.min(tabCount - 1, Math.floor((e.x - TRACK_PADDING) / Math.max(1, tabWidth)))
      );
      pillTranslateX.value = springOrSnap(releaseIndex * tabWidth, SPRING_SNAPPY, reduceMotion);
      runOnJS(triggerNavigation)(releaseIndex);
      hasMoved.value = false;
    });

  const composeLongPressGesture = Gesture.LongPress()
    .enabled(isCreator && (fabMode === 'compose' || fabMode === 'article'))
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
      composeScale.value = springOrSnap(1.06, SPRING_SNAPPY, reduceMotion);
      runOnJS(triggerLightHaptic)();
    })
    .onUpdate((e) => {
      if (reduceMotion) return;
      const dist = Math.sqrt(e.translationX * e.translationX + e.translationY * e.translationY);
      const factor = (1 / (1 + dist / 40)) * 0.55;
      composeTranslateX.value = withSpring(e.translationX * factor, SPRING_SNAPPY);
      composeTranslateY.value = withSpring(e.translationY * factor, SPRING_SNAPPY);
    })
    .onFinalize((e) => {
      const dist = Math.sqrt(e.translationX * e.translationX + e.translationY * e.translationY);
      activeFocus.value = 0;
      composeTranslateX.value = springOrSnap(0, SPRING_ELASTIC, reduceMotion);
      composeTranslateY.value = springOrSnap(0, SPRING_ELASTIC, reduceMotion);
      composeScale.value = springOrSnap(1, SPRING_ELASTIC, reduceMotion);
      if (!didComposeLongPress.value && dist < 38) runOnJS(openCompose)();
    });

  const composedActionGesture = Gesture.Simultaneous(composeLongPressGesture, composePanGesture);

  // Morphing de la pillule : pleine largeur 60pt → cercle verre 49×49pt ancré à gauche.
  // À l'ouverture de la sidebar, la barre glisse avec le deck et s'estompe sur [0.15 → 0.85].
  const barContainerStyle = useAnimatedStyle(() => {
    const dp = drawerProgress ? drawerProgress.value : 0;
    const mp = morphProgress.value;
    const vp = visibilityProgress.value;

    const drawerOpacity = interpolate(dp, [0.15, 0.85], [1, 0], Extrapolation.CLAMP);
    const drawerScale = interpolate(dp, [0, 1], [1, 0.94], Extrapolation.CLAMP);
    const hideY = interpolate(vp, [0, 1], [HIDE_SLIDE_Y, 0], Extrapolation.CLAMP);

    const width = interpolate(mp, [0, 1], [fullBarWidth, COLLAPSED_SIZE], Extrapolation.CLAMP);
    const height = interpolate(mp, [0, 1], [EXPANDED_HEIGHT, COLLAPSED_SIZE], Extrapolation.CLAMP);

    return {
      zIndex: activeFocus.value === 1 ? 30 : 10,
      width,
      height,
      opacity: drawerOpacity * vp,
      transform: [
        { translateX: barTranslateX.value },
        { translateY: hideY },
        { scale: barScale.value * drawerScale },
        { scaleX: barScaleX.value },
      ],
    };
  }, [fullBarWidth]);

  // Le FAB ne disparaît jamais au scroll : il descend s'aligner au pixel avec le cercle gauche
  // et son icône bascule en place (`+` sur onglets, `@` sur profil tiers).
  const composeContainerStyle = useAnimatedStyle(() => {
    const dp = drawerProgress ? drawerProgress.value : 0;
    const mp = morphProgress.value;
    const vp = visibilityProgress.value;

    const drawerOpacity = interpolate(dp, [0.15, 0.85], [1, 0], Extrapolation.CLAMP);
    const drawerScale = interpolate(dp, [0, 1], [1, 0.86], Extrapolation.CLAMP);
    const hideY = interpolate(vp, [0, 1], [HIDE_SLIDE_Y, 0], Extrapolation.CLAMP);

    const morphY = interpolate(mp, [0, 1], [0, FAB_BASE_BOTTOM], Extrapolation.CLAMP);

    return {
      zIndex: activeFocus.value === 2 ? 30 : 20,
      opacity: drawerOpacity * vp,
      transform: [
        { translateX: composeTranslateX.value },
        { translateY: composeTranslateY.value + morphY + hideY },
        { scale: composeScale.value * drawerScale },
      ],
    };
  });

  // L'indicateur interne s'efface pendant la contraction : le cercle verre 49×49pt devient le cadre.
  const pillAnimatedStyle = useAnimatedStyle(() => {
    const mp = morphProgress.value;
    const morphFade = interpolate(mp, [0, 0.35], [1, 0], Extrapolation.CLAMP);
    return {
      opacity: pillOpacity.value * morphFade,
      width: tabWidthSV.value,
      transform: [{ translateX: pillTranslateX.value }, { scale: pillScale.value }],
    };
  });

  // Sur iOS 26/27, `UIGlassEffect(style: .regular)` donne déjà un verre fumé sombre.
  // Une teinte ultra-légère le cale sur le rendu X (obsidian doux en sombre,
  // cristal aérien en clair) sans étouffer le liseré spéculaire ni la réfraction.
  // Scopée à iOS afin de préserver les surfaces tonales Material 3 d'Android.
  const resolvedGlassTintColor =
    glassTintColor ??
    (Platform.OS === 'ios'
      ? scheme === 'dark'
        ? 'rgba(0, 0, 0, 0.14)'
        : 'rgba(255, 255, 255, 0.24)'
      : undefined);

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

  const cleanMentionHandle = mentionHandle.replace(/^@/, '').trim();
  const composeA11yLabel =
    fabMode === 'article'
      ? t('studio.new_article', 'Nouvel article')
      : fabMode === 'mention' && cleanMentionHandle
        ? t('profile.mention_user', 'Mentionner @{handle}', { handle: cleanMentionHandle })
        : t('tabs.compose', 'Écrire une pensée');

  return (
    <>
      <View
        style={[styles.wrapper, { bottom: bottomOffset }, containerStyle]}
        pointerEvents={visible ? 'box-none' : 'none'}
      >
        <View
          style={[styles.islandOuter, { maxWidth }]}
          pointerEvents={visible ? 'box-none' : 'none'}
        >
          {fabMode !== 'none' ? (
            <GestureDetector gesture={composedActionGesture}>
              <Animated.View
                style={[styles.composeFloat, composeContainerStyle]}
                accessible
                accessibilityRole="button"
                accessibilityLabel={composeA11yLabel}
                accessibilityHint={
                  isCreator && fabMode === 'compose'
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
                  {fabMode === 'mention' ? (
                    <AtSign size={22} color={palette.onPrimary} strokeWidth={2.3} />
                  ) : (
                    <Plus size={24} color={palette.onPrimary} strokeWidth={2.5} />
                  )}
                </View>
              </Animated.View>
            </GestureDetector>
          ) : null}

          <NativeGlassGroup spacing={ISLAND_GAP} style={styles.islandRow} pointerEvents="box-none">
            <GestureDetector gesture={panGesture}>
              <Animated.View style={[styles.mainBarWrapper, barContainerStyle]}>
                <NativeGlassSurface
                  tier="hero"
                  variant={variant}
                  colorScheme={scheme}
                  interactive={false}
                  intensity={34}
                  borderRadius={EXPANDED_HEIGHT / 2}
                  tintColor={resolvedGlassTintColor}
                  glassProps={glassProps}
                  containerStyle={styles.fillGlass}
                  style={styles.barSurface}
                >
                  <View style={styles.trackContainer}>
                    <Animated.View
                      style={[
                        styles.activePill,
                        { backgroundColor: palette.scrim },
                        pillAnimatedStyle,
                      ]}
                    />
                    <View
                      style={[
                        styles.tabsRow,
                        { width: Math.max(0, fullBarWidth - TRACK_PADDING * 2) },
                      ]}
                    >
                      {visibleRoutes.map((route: NavigationRoute, index: number) => (
                        <AnimatedTabCell
                          key={route.key}
                          route={route}
                          index={index}
                          isFocused={currentVisibleIndex === index}
                          tabWidth={tabWidth}
                          morphProgress={morphProgress}
                          iconConfig={iconsMap?.[route.name]}
                          activeColor={resolvedActiveColor}
                          inactiveColor={resolvedInactiveColor}
                          unreadNotifications={unreadNotifications}
                          badgeColor={palette.primary}
                          badgeBorderColor={palette.background}
                          userAvatar={userAvatar}
                        />
                      ))}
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
  islandOuter: {
    width: '100%',
    alignItems: 'flex-start',
    justifyContent: 'flex-end',
    position: 'relative',
  },
  islandRow: {
    width: '100%',
    alignItems: 'flex-start',
    justifyContent: 'flex-end',
  },
  mainBarWrapper: {
    position: 'relative',
    borderRadius: EXPANDED_HEIGHT / 2,
    borderCurve: 'continuous',
  },
  fillGlass: {
    width: '100%',
    height: '100%',
  },
  barSurface: {
    width: '100%',
    height: '100%',
    paddingHorizontal: TRACK_PADDING,
    justifyContent: 'center',
  },
  trackContainer: {
    position: 'relative',
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    borderRadius: (EXPANDED_HEIGHT - PILL_VERTICAL_PADDING * 2) / 2,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  activePill: {
    position: 'absolute',
    left: 0,
    top: PILL_VERTICAL_PADDING,
    bottom: PILL_VERTICAL_PADDING,
    borderRadius: (EXPANDED_HEIGHT - PILL_VERTICAL_PADDING * 2) / 2,
    borderCurve: 'continuous',
    zIndex: 1,
  },
  tabsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    height: '100%',
    zIndex: 2,
  },
  tabItemCell: {
    height: '100%',
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabItem: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  tabItemInactive: {
    opacity: 0.62,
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
  composeFloat: {
    position: 'absolute',
    right: 0,
    bottom: FAB_BASE_BOTTOM,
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

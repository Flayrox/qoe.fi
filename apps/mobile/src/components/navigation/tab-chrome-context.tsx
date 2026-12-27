// =====================================================================
// 🌉 TabChromeContext — Pont unique vers la LiquidTabBar persistante
// =====================================================================
// Permet à `AppTabs` (monté dans `(tabs)`) d'alimenter UNE SEULE instance
// de `LiquidTabBar` montée au niveau du shell racine (`AppDrawer`), afin
// que la barre reste physiquement identique et stable sur `(tabs)` ET sur
// `/user/[username]` (sans jamais dupliquer la barre ni créer de saut).
// =====================================================================

import { Tabs, router, useGlobalSearchParams, useSegments, type Href } from 'expo-router';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
} from 'react';
import { Platform } from 'react-native';

import { LiquidTabBar, type LiquidTabBarProps } from '@/components/liquid-tab-bar';
import {
  STUDIO_TAB_ROUTES,
  getBottomChromePolicy,
  resolveBottomChromeMode,
  resolveStudioTabIndex,
  type BottomFabMode,
} from '@/components/navigation/bottom-chrome-policy';

type TabBridgeSnapshot = Pick<LiquidTabBarProps, 'state' | 'navigation' | 'insets'>;
type ExpoRouterTabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

interface TabChromeContextValue {
  snapshot: TabBridgeSnapshot | null;
  syncSnapshot: (next: TabBridgeSnapshot) => void;
}

const TabChromeContext = createContext<TabChromeContextValue | null>(null);

export function TabChromeProvider({ children }: { children: React.ReactNode }) {
  const [snapshot, setSnapshot] = useState<TabBridgeSnapshot | null>(null);
  const sigRef = useRef('');

  const syncSnapshot = useCallback((next: TabBridgeSnapshot) => {
    const routeSig = next.state.routes.map((r) => r.key).join('|');
    const bottom = next.insets?.bottom ?? 0;
    const sig = `${next.state.index}:${routeSig}:${bottom}`;
    if (sigRef.current === sig) return;
    sigRef.current = sig;
    setSnapshot(next);
  }, []);

  const value = useMemo(() => ({ snapshot, syncSnapshot }), [snapshot, syncSnapshot]);

  return <TabChromeContext.Provider value={value}>{children}</TabChromeContext.Provider>;
}

/**
 * Pont invisible passé à `tabBar` de `<Tabs>` : ne rend rien localement,
 * synchronise l'état des onglets vers la `LiquidTabBar` unique du shell.
 * Compatible Expo Router 58 (`navigateToTab` / `emitter`) tout en conservant
 * l'interface `{ navigate, emit }` de `LiquidTabBar`.
 */
export function TabBarBridge(props: ExpoRouterTabBarProps) {
  const ctx = useContext(TabChromeContext);
  const syncSnapshot = ctx?.syncSnapshot;
  const { state, emitter, navigateToTab, insets } = props;
  const routeSig = state.routes.map((r) => r.key).join('|');
  const bottom = insets?.bottom ?? 0;

  useEffect(() => {
    const adapter: TabBridgeSnapshot['navigation'] = {
      navigate: (name: string) => {
        const target = state.routes.find((r) => r.name === name);
        if (target) {
          navigateToTab(target.key);
        }
      },
      emit: (options) =>
        emitter.emit({
          type: options.type,
          target: options.target,
          canPreventDefault: options.canPreventDefault,
        }),
    };
    syncSnapshot?.({
      state: {
        index: state.index,
        routes: state.routes.map((r) => ({ key: r.key, name: r.name, params: r.params })),
      },
      navigation: adapter,
      insets,
    });
    // Dépendances primitives stables : empêche tout re-render cyclique.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [syncSnapshot, state.index, routeSig, bottom]);

  return null;
}

/**
 * Unique `LiquidTabBar` montée une fois pour toute la session connectée.
 * Suit la politique `bottom-chrome-policy.ts` :
 * - Visible + morphing sur `(tabs)` (FAB `+`) et `/user/[username]` (FAB `@`).
 * - Figée calmement derrière `/compose` (modale native).
 * - Glisse hors champ en douceur sur `/thought/*`, `/article/*`, réglages, studio.
 */
export function PersistentLiquidTabBar() {
  const ctx = useContext(TabChromeContext);
  const segments = useSegments();
  const params = useGlobalSearchParams<{ username?: string }>();

  const lastLiveStateRef = useRef<{ visible: boolean; fabMode: BottomFabMode; mention: string }>({
    visible: true,
    fabMode: 'compose',
    mention: '',
  });

  if (Platform.OS === 'web' || !ctx?.snapshot) {
    return null;
  }

  const mode = resolveBottomChromeMode(segments);
  const policy = getBottomChromePolicy(mode);
  const isStudioMode = mode === 'studio-tabs';
  const studioTabIndex = Math.max(0, resolveStudioTabIndex(segments));
  const isNestedOnStack = segments[0] !== '(tabs)' && !isStudioMode && !policy.freezesTabBar;
  const rawUsername = typeof params.username === 'string' ? params.username : '';

  if (!policy.freezesTabBar) {
    lastLiveStateRef.current = {
      visible: policy.showsTabBar,
      fabMode: policy.fabMode,
      mention: mode === 'profile-dock' ? rawUsername : '',
    };
  }

  const effective = policy.freezesTabBar
    ? lastLiveStateRef.current
    : {
        visible: policy.showsTabBar,
        fabMode: policy.fabMode,
        mention: mode === 'profile-dock' ? rawUsername : '',
      };

  const studioNavAdapter: LiquidTabBarProps['navigation'] = {
    navigate: (name: string) => {
      const target = STUDIO_TAB_ROUTES.find((r) => r.name === name);
      if (target) {
        router.replace(target.path as Href);
      }
    },
    emit: () => undefined,
  };

  const activeState: LiquidTabBarProps['state'] = isStudioMode
    ? {
        index: studioTabIndex,
        routes: STUDIO_TAB_ROUTES.map((r) => ({ key: r.key, name: r.name })),
      }
    : ctx.snapshot.state;

  const activeNavigation = isStudioMode ? studioNavAdapter : ctx.snapshot.navigation;

  return (
    <LiquidTabBar
      state={activeState}
      navigation={activeNavigation}
      insets={ctx.snapshot.insets}
      visible={effective.visible}
      fabMode={effective.fabMode}
      mentionHandle={effective.mention}
      facet={isStudioMode ? 'creator' : 'reader'}
      isNestedOnStack={isNestedOnStack}
    />
  );
}

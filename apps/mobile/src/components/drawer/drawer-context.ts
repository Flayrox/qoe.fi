import { createContext, useContext, useMemo } from 'react';
import type { SharedValue } from 'react-native-reanimated';

export interface DrawerContextValue {
  openDrawer: () => void;
  closeDrawer: () => void;
  progress?: SharedValue<number>;
  /** Compteur partagé des ScrollViews horizontaux actifs (empêche le drawer de voler leur swipe). */
  horizontalLock?: SharedValue<number>;
}

const NOOP = () => {};

const FALLBACK_DRAWER_CONTEXT: DrawerContextValue = {
  openDrawer: NOOP,
  closeDrawer: NOOP,
};

export const drawerController: {
  openDrawer: () => void;
  closeDrawer: () => void;
} = {
  openDrawer: NOOP,
  closeDrawer: NOOP,
};

export const openGlobalDrawer = () => {
  drawerController.openDrawer();
};

export const closeGlobalDrawer = () => {
  drawerController.closeDrawer();
};

export const DrawerContext = createContext<DrawerContextValue | null>(null);

/**
 * Résilient hors `AppDrawer` (ex. routes poussées dans le Stack comme `/studio/*`) :
 * retourne un fallback no-op sûr sans jamais planter ni ouvrir un tiroir masqué.
 */
export function useDrawer(): DrawerContextValue {
  const context = useContext(DrawerContext);
  return context ?? FALLBACK_DRAWER_CONTEXT;
}

/**
 * Props à spreader sur un `<ScrollView horizontal>` situé sous `AppDrawer`
 * pour qu'un swipe droite ne déclenche jamais l'ouverture de la sidebar.
 */
export function useDrawerHorizontalScrollProps() {
  const horizontalLock = useContext(DrawerContext)?.horizontalLock;
  return useMemo(() => {
    if (!horizontalLock) return {};
    return {
      onTouchStart: () => {
        horizontalLock.value += 1;
      },
      onTouchEnd: () => {
        horizontalLock.value = Math.max(0, horizontalLock.value - 1);
      },
      onTouchCancel: () => {
        horizontalLock.value = Math.max(0, horizontalLock.value - 1);
      },
    };
  }, [horizontalLock]);
}

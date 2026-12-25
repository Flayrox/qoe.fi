import { createContext, useContext } from 'react';
import type { SharedValue } from 'react-native-reanimated';

export interface DrawerContextValue {
  openDrawer: () => void;
  closeDrawer: () => void;
  progress?: SharedValue<number>;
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

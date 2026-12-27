import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import type { NativeGlassViewProps } from '@qoe/ui/native';

export type GlassVariant = NonNullable<NativeGlassViewProps['variant']>;
export type LiquidGlassViewProps = NativeGlassViewProps;

export interface TabIconConfig {
  customRender?: (props: { isFocused: boolean; color: string; size: number }) => ReactNode;
}

export interface NavigationRoute {
  key: string;
  name: string;
  params?: object;
}

export interface NavigationState {
  index: number;
  routes: NavigationRoute[];
}

export interface NavigationHelpers {
  navigate: (name: string, params?: object) => void;
  goBack?: () => void;
  emit?: (options: { type: 'tabPress'; target?: string; canPreventDefault: true }) => unknown;
}

export type TabBarColorScheme = 'auto' | 'light' | 'dark';

export interface LiquidTabBarProps {
  state: NavigationState;
  navigation: NavigationHelpers;
  descriptors?: Record<string, unknown>;
  insets?: { top: number; right: number; bottom: number; left: number };
  colorScheme?: TabBarColorScheme;
  variant?: GlassVariant;
  iconsMap?: Record<string, TabIconConfig>;
  glassProps?: Partial<NativeGlassViewProps>;
  activeTintColor?: string;
  inactiveTintColor?: string;
  glassTintColor?: string;
  bottomOffset?: number;
  maxWidth?: number;
  containerStyle?: StyleProp<ViewStyle>;
  /** Affiche ou masque en douceur la barre persistante selon l'écran courant. */
  visible?: boolean;
  /** Mode contextuel du FAB flottant (`+` pensée, `@` mentionner, `+` article, ou masqué). */
  fabMode?: 'compose' | 'mention' | 'article' | 'none';
  /** Handle public ciblé lorsque `fabMode === 'mention'`. */
  mentionHandle?: string;
  /** Facette active (`reader` ou `creator` / Studio). */
  facet?: 'reader' | 'creator';
  /** Vrai lorsque la barre s'affiche au-dessus d'un écran poussé (ex. `/user/[username]`). */
  isNestedOnStack?: boolean;
}

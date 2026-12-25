// =====================================================================
// 🫥 EmptyState — adaptateur mobile de NativeEmptyState (@qoe/ui/native)
// =====================================================================
// Conserve l'API historique `{ icon, message, button }` le temps de la
// migration ; le rendu et les jetons vivent dans la couche partagée.
// =====================================================================

import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import type { ReactNode } from 'react';
import type { StyleProp, TextStyle, ViewStyle } from 'react-native';

import { NativeEmptyState, useNativeTheme } from '@qoe/ui/native';

export function EmptyState({
  icon = { ios: 'pencil.line', android: 'edit', web: 'edit' },
  title,
  message,
  style,
  textStyle,
  button,
}: {
  icon?: SymbolViewProps['name'] | null;
  title?: string;
  message: string;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  button?: { label: string; text: string; icon?: ReactNode; onPress: () => void };
}) {
  const { palette } = useNativeTheme();
  return (
    <NativeEmptyState
      icon={
        icon ? (
          <SymbolView name={icon} size={32} tintColor={palette.textSecondary} weight="regular" />
        ) : undefined
      }
      title={title}
      message={message}
      style={style}
      messageStyle={textStyle}
      action={
        button
          ? {
              label: button.text || button.label,
              onPress: button.onPress,
              icon: button.icon,
            }
          : undefined
      }
    />
  );
}

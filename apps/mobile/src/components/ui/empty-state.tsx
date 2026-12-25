// =====================================================================
// 🫥 EmptyState — adaptateur mobile 100 % Lucide de NativeEmptyState
// =====================================================================
// Conserve l'API `{ icon, title, message, button }` pour la transition
// Vagues 2–4 tout en rendant exclusivement des icônes Lucide sur les
// jetons `useNativeTheme()`. Zéro `SymbolView`, zéro hex brut.
// =====================================================================

import { PenLine } from 'lucide-react-native';
import type { ReactNode } from 'react';
import type { StyleProp, TextStyle, ViewStyle } from 'react-native';
import { NativeEmptyState, useNativeTheme } from '@qoe/ui/native';

import { renderCompatibleLucideIcon, type CompatibleIconInput } from './legacy-icon-map';

export function EmptyState({
  icon = PenLine,
  title,
  message,
  style,
  textStyle,
  button,
}: {
  icon?: CompatibleIconInput | null;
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
        icon
          ? renderCompatibleLucideIcon(icon, {
              size: 28,
              color: palette.primary,
              strokeWidth: 1.85,
              fallback: PenLine,
            })
          : undefined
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

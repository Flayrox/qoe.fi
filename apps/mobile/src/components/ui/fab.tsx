// =====================================================================
// 🔘 FAB — adaptateur mobile 100 % Lucide de NativeFAB (@qoe/ui/native)
// =====================================================================

import { Plus } from 'lucide-react-native';
import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { NativeFAB, NativeText, useNativeTheme } from '@qoe/ui/native';

import { t } from '@/lib/i18n';

export function FAB({
  onPress,
  icon,
  label,
  style,
}: {
  onPress: () => void;
  icon?: string | ReactNode;
  label?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const { palette } = useNativeTheme();
  const renderedIcon =
    icon === undefined ? (
      <Plus size={24} color={palette.onPrimary} strokeWidth={2.2} />
    ) : typeof icon === 'string' ? (
      <NativeText variant="subheading" tone="onPrimary">
        {icon}
      </NativeText>
    ) : (
      icon
    );

  return (
    <NativeFAB
      onPress={onPress}
      accessibilityLabel={label ?? t('compose.new_thought', 'Nouvelle pensée')}
      style={style}
      icon={renderedIcon}
    />
  );
}

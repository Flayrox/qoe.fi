// =====================================================================
// 🔘 FAB — adaptateur mobile de NativeFAB (@qoe/ui/native)
// =====================================================================

import type { StyleProp, ViewStyle } from 'react-native';

import { NativeFAB, NativeText } from '@qoe/ui/native';
import { t } from '@/lib/i18n';

export function FAB({
  onPress,
  icon = '✚',
  label,
  style,
}: {
  onPress: () => void;
  icon?: string;
  label?: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <NativeFAB
      onPress={onPress}
      accessibilityLabel={label ?? t('compose.new_thought', 'Nouvelle pensée')}
      style={style}
      icon={
        <NativeText variant="subheading" tone="onPrimary">
          {icon}
        </NativeText>
      }
    />
  );
}

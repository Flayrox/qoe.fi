// =====================================================================
// ⚠️ ErrorMessage — adaptateur mobile de NativeErrorBanner (@qoe/ui/native)
// =====================================================================

import type { StyleProp, ViewStyle } from 'react-native';

import { NativeErrorBanner } from '@qoe/ui/native';
import { t } from '@/lib/i18n';

export function ErrorMessage({
  message,
  onPressTryAgain,
  style,
}: {
  message: string;
  onPressTryAgain?: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <NativeErrorBanner
      message={message}
      onRetry={onPressTryAgain}
      retryLabel={t('common.retry', 'Réessayer')}
      style={style}
    />
  );
}

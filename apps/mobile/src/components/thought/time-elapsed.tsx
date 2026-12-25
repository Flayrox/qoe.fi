// =====================================================================
// 🕐 TimeElapsed — Adaptateur vers NativeTimestamp (format compact + tap)
// =====================================================================

import { getI18n } from '@qoe/i18n/core';
import { niceDate, timeAgoCompact } from '@qoe/formatters';

import { NativeTimestamp } from '@/components/ui';

export function TimeElapsed({
  timestamp,
  dot = false,
  onPress,
}: {
  timestamp: string;
  dot?: boolean;
  onPress?: () => void;
}) {
  const locale = getI18n().locale || 'fr';

  return (
    <NativeTimestamp
      timestamp={timestamp}
      dot={dot}
      locale={locale}
      formatRelative={(value, now, loc) => timeAgoCompact(value, { locale: loc, now })}
      formatAbsolute={(value) => niceDate(value)}
      onPress={onPress}
    />
  );
}

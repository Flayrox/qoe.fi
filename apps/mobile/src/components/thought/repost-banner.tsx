// =====================================================================
// 🔁 RepostBanner — Bannière « X a repartagé » (100 % Lucide)
// =====================================================================

import { Repeat2 } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { NativeText, useNativeTheme } from '@/components/ui';
import { t } from '@/lib/i18n';

export function RepostBanner({
  username,
  name,
  onPress,
}: {
  username?: string | null;
  name?: string | null;
  onPress?: () => void;
}) {
  const { palette } = useNativeTheme();
  const label = name || username || '…';

  return (
    <View style={styles.row}>
      <Repeat2 size={13} color={palette.textSecondary} strokeWidth={2} />
      <NativeText variant="caption" tone="secondary" numberOfLines={1} style={styles.label}>
        <NativeText variant="caption" tone="secondary" style={styles.strong} onPress={onPress}>
          {label}
        </NativeText>{' '}
        {t('feed.reposted', 'a repartagé')}
      </NativeText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  label: {
    flexShrink: 1,
  },
  strong: {
    fontWeight: '700',
  },
});

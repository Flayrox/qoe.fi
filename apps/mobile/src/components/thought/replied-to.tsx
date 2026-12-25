// =====================================================================
// ↩️ RepliedTo — Ligne « En réponse à @x » (100 % Lucide)
// =====================================================================

import { router } from 'expo-router';
import { CornerDownRight } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';

import { NativeText, useNativeTheme } from '@/components/ui';
import { useAuth } from '@/features/auth/auth-provider';
import { t } from '@/lib/i18n';

export function RepliedTo({
  handle,
  userId,
  isBlocked,
  isNotFound,
}: {
  handle?: string | null;
  userId?: string | null;
  isBlocked?: boolean;
  isNotFound?: boolean;
}) {
  const { palette } = useNativeTheme();
  const { session } = useAuth();
  const currentUserId = session?.user?.id;

  const isMe = !!(userId && currentUserId && userId === currentUserId);

  const openProfile = () => {
    if (handle) {
      router.push({ pathname: '/user/[username]', params: { username: handle } });
    } else if (userId) {
      router.push({ pathname: '/user/[username]', params: { username: userId } });
    }
  };

  let labelNode = null;
  if (isBlocked) {
    labelNode = (
      <NativeText variant="caption" tone="secondary" numberOfLines={1}>
        {t('feed.replied_blocked', 'En réponse à une pensée masquée')}
      </NativeText>
    );
  } else if (isNotFound) {
    labelNode = (
      <NativeText variant="caption" tone="secondary" numberOfLines={1}>
        {t('feed.replied_unknown', 'En réponse à une pensée')}
      </NativeText>
    );
  } else if (isMe) {
    labelNode = (
      <NativeText variant="caption" tone="secondary" numberOfLines={1}>
        {t('feed.replied_to_you', 'En réponse à votre pensée')}
      </NativeText>
    );
  } else if (handle) {
    labelNode = (
      <Pressable onPress={openProfile} hitSlop={4}>
        <NativeText variant="caption" tone="secondary" numberOfLines={1}>
          {t('feed.in_reply_to', 'En réponse à')}{' '}
          <NativeText variant="caption" tone="secondary" style={styles.strong}>
            @{handle}
          </NativeText>
        </NativeText>
      </Pressable>
    );
  } else {
    return null;
  }

  return (
    <View style={styles.row}>
      <CornerDownRight
        size={12.5}
        color={palette.textSecondary}
        strokeWidth={2}
        style={styles.icon}
      />
      <View style={styles.labelContainer}>{labelNode}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingBottom: 1,
  },
  icon: {
    marginTop: -1,
  },
  labelContainer: {
    flexShrink: 1,
  },
  strong: {
    fontWeight: '600',
  },
});

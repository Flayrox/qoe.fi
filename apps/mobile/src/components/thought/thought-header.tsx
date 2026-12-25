// =====================================================================
// 🧑 ThoughtHeader — Ligne d'identité unique (`Nom ✓ @handle · 2h`)
// =====================================================================

import { niceDate, timeAgoCompact } from '@qoe/formatters';
import { getI18n } from '@qoe/i18n/core';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import {
  NativeAvatar,
  NativeTimestamp,
  NativeUserHandle,
  type NativeAvatarUser,
} from '@/components/ui';

export function ThoughtHeader({
  author,
  createdAt,
  size = 'md',
  showAvatar = false,
  onPressProfile,
}: {
  author: NativeAvatarUser & { id?: string; username?: string | null; isCertified?: boolean };
  createdAt: string;
  size?: 'sm' | 'md';
  showAvatar?: boolean;
  onPressProfile?: (username: string) => void;
}) {
  const locale = getI18n().locale || 'fr';

  const openProfile = () => {
    const username = author?.username || author?.id;
    if (!username) return;
    if (onPressProfile) {
      onPressProfile(username);
      return;
    }
    router.push({ pathname: '/user/[username]', params: { username } });
  };

  return (
    <View style={styles.row}>
      {showAvatar ? (
        <Pressable onPress={openProfile} hitSlop={6}>
          <NativeAvatar
            user={author}
            size={size === 'sm' ? 'sm' : 'feed'}
            recyclingKey={author.logoUrl ?? author.id}
          />
        </Pressable>
      ) : null}

      <NativeUserHandle
        user={{
          id: author?.id,
          name: author?.name,
          username: author?.username,
          logoUrl: author?.logoUrl,
          isCertified: author?.isCertified,
          type: author?.type,
        }}
        size={size === 'sm' ? 'feed' : 'md'}
        handle="inline"
        numberOfLines={1}
        onPress={openProfile}
        timestamp={
          <NativeTimestamp
            timestamp={createdAt}
            dot
            locale={locale}
            formatRelative={(value, now, loc) => timeAgoCompact(value, { locale: loc, now })}
            formatAbsolute={(value) => niceDate(value)}
          />
        }
        style={styles.identity}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minWidth: 0,
  },
  identity: {
    flex: 1,
    minWidth: 0,
  },
});

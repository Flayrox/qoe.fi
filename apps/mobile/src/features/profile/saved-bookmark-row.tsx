import type { BookmarkItem } from '@qoe/sdk/mobile';
import { router } from 'expo-router';
import { Bookmark, Lock } from 'lucide-react-native';
import { Pressable, View } from 'react-native';

import { NativeText, useNativeTheme } from '@/components/ui';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

import { profileStyles as styles } from './profile-styles';

export function SavedBookmarkRow({ item }: { item: BookmarkItem }) {
  const { palette } = useNativeTheme();

  return (
    <Pressable
      onPress={() => {
        playHaptic('Light');
        router.push({
          pathname: '/article/[slug]',
          params: { slug: item.articleSlug, publisherId: item.publisherId },
        });
      }}
      accessibilityRole="button"
      accessibilityLabel={item.articleTitle}
      style={({ pressed }) => [
        styles.savedRow,
        {
          backgroundColor: pressed ? palette.surfaceSelected : palette.background,
          borderBottomColor: palette.border,
        },
      ]}
    >
      <View style={styles.savedBody}>
        <NativeText variant="caption" tone="secondary" numberOfLines={1}>
          {item.publisherName}
        </NativeText>
        <NativeText variant="bodyStrong" numberOfLines={2}>
          {item.articleTitle}
        </NativeText>
        <View style={styles.savedMeta}>
          <NativeText variant="micro" tone="secondary" tabularNums>
            {`${item.readingTime} ${t('article.min_read', 'min')}`}
          </NativeText>
          {item.isPremium ? <Lock size={12} color={palette.textSecondary} strokeWidth={2} /> : null}
        </View>
      </View>
      <Bookmark size={16} color={palette.primary} fill={palette.primary} strokeWidth={1.9} />
    </Pressable>
  );
}

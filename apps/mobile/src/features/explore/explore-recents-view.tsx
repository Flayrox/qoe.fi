import { Clock, Hash, Trash2, X } from 'lucide-react-native';
import { Pressable, ScrollView, View } from 'react-native';

import { useDrawerHorizontalScrollProps } from '@/components/drawer/drawer-context';
import { NativeAvatar, NativeFilterChip, NativeText, useNativeTheme } from '@/components/ui';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

import { exploreStyles as styles } from './explore-styles';
import type { RecentAccount } from './recent-searches';

type ExploreRecentsViewProps = {
  recentSearches: string[];
  recentAccounts: RecentAccount[];
  trendingTags: string[];
  onClearAll: () => void;
  onCancelBlur: () => void;
  onOpenProfile: (
    username?: string | null,
    fromSearch?: boolean,
    meta?: Omit<RecentAccount, 'username'>
  ) => void;
  onApplyQuickQuery: (query: string) => void;
  onRemoveRecent: (entry: string) => void;
};

export function ExploreRecentsView({
  recentSearches,
  recentAccounts,
  trendingTags,
  onClearAll,
  onCancelBlur,
  onOpenProfile,
  onApplyQuickQuery,
  onRemoveRecent,
}: ExploreRecentsViewProps) {
  const { palette } = useNativeTheme();
  const horizontalScrollProps = useDrawerHorizontalScrollProps();

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: palette.background }}
      contentContainerStyle={styles.recentsContent}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.recentsHeader}>
        <NativeText variant="subheading">{t('explore.recents_title', 'Récents')}</NativeText>
        {recentSearches.length > 0 || recentAccounts.length > 0 ? (
          <Pressable
            onPress={onClearAll}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t('explore.recents_clear_all', 'Tout effacer')}
            style={({ pressed }) => [styles.clearAllBtn, pressed ? { opacity: 0.65 } : null]}
          >
            <Trash2 size={14} color={palette.textSecondary} strokeWidth={1.9} />
            <NativeText variant="footnoteStrong" tone="secondary">
              {t('explore.recents_clear_all', 'Tout effacer')}
            </NativeText>
          </Pressable>
        ) : null}
      </View>

      {recentAccounts.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.recentAvatarsRail}
          {...horizontalScrollProps}
        >
          {recentAccounts.map((acc) => (
            <Pressable
              key={acc.username}
              onPress={() => {
                onCancelBlur();
                playHaptic('Light');
                onOpenProfile(acc.username, false, {
                  name: acc.name,
                  logoUrl: acc.logoUrl,
                  type: acc.type,
                });
              }}
              accessibilityRole="button"
              accessibilityLabel={acc.name || acc.username}
              style={({ pressed }) => [styles.recentAvatarItem, pressed ? { opacity: 0.7 } : null]}
            >
              <NativeAvatar
                user={{
                  name: acc.name,
                  username: acc.username,
                  logoUrl: acc.logoUrl,
                  type: acc.type,
                }}
                size="lg"
              />
              <NativeText
                variant="micro"
                tone="secondary"
                numberOfLines={1}
                align="center"
                style={styles.recentAvatarLabel}
              >
                {acc.name || acc.username}
              </NativeText>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}

      {recentSearches.length === 0 && recentAccounts.length === 0 ? (
        <NativeText variant="footnote" tone="tertiary" style={styles.recentsEmpty}>
          {t('explore.recents_empty', 'Vos recherches récentes apparaîtront ici.')}
        </NativeText>
      ) : (
        <View>
          {recentSearches.map((entry) => (
            <View key={entry} style={[styles.recentRow, { borderBottomColor: palette.border }]}>
              <Pressable
                onPress={() => onApplyQuickQuery(entry)}
                accessibilityRole="button"
                accessibilityLabel={entry}
                style={({ pressed }) => [styles.recentRowMain, pressed ? { opacity: 0.7 } : null]}
              >
                <Clock size={16} color={palette.textTertiary} strokeWidth={1.85} />
                <NativeText variant="callout" numberOfLines={1} style={styles.recentText}>
                  {entry}
                </NativeText>
              </Pressable>
              <Pressable
                onPress={() => onRemoveRecent(entry)}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel={t('explore.recents_remove', 'Retirer {query}', {
                  query: entry,
                })}
                style={({ pressed }) => [styles.recentRemoveBtn, pressed ? { opacity: 0.6 } : null]}
              >
                <X size={16} color={palette.textTertiary} strokeWidth={2} />
              </Pressable>
            </View>
          ))}
        </View>
      )}

      {trendingTags.length > 0 ? (
        <View style={styles.quickTagsSection}>
          <NativeText variant="overline" tone="secondary" style={styles.quickTagsLabel}>
            {t('explore.trending_tags_title', 'Hashtags tendance').toLocaleUpperCase()}
          </NativeText>
          <View style={styles.quickTagsWrap}>
            {trendingTags.map((tag) => (
              <NativeFilterChip
                key={tag}
                label={tag}
                icon={<Hash size={13} color={palette.textSecondary} strokeWidth={2} />}
                onPress={() => onApplyQuickQuery(`#${tag}`)}
                accessibilityLabel={t('explore.trending_tag', 'Rechercher le hashtag {tag}', {
                  tag,
                })}
              />
            ))}
          </View>
        </View>
      ) : null}
    </ScrollView>
  );
}

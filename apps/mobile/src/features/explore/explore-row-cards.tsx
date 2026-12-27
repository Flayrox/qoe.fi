import { formatCompactCount, timeAgoCompact } from '@qoe/formatters';
import { Image } from 'expo-image';
import { ChevronRight, Heart, MessageCircle, Repeat2 } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';

import {
  NativeAvatar,
  NativeText,
  NativeTimestamp,
  NativeUserHandle,
  useNativeTheme,
} from '@/components/ui';
import { t } from '@/lib/i18n';

import {
  computeEngagementCount,
  type DiscoverCreatorHit,
  type DiscoverRow,
  type SearchThoughtHit,
} from './explore-helpers';
import { exploreStyles as styles } from './explore-styles';

export type ExploreCreatorRowData = Pick<
  DiscoverCreatorHit,
  'id' | 'name' | 'username' | 'logoUrl' | 'isCertified' | 'heroText' | 'subscribersCount'
> & { subdomain?: string | null; slug?: string | null; type?: string | null };

export function ExploreFollowPill({
  publisherId,
  following,
  labelSeed,
  onToggle,
}: {
  publisherId: string;
  following: boolean;
  labelSeed?: string;
  onToggle: (publisherId: string) => void;
}) {
  const { palette } = useNativeTheme();
  const label = following ? t('explore.following', 'Suivi') : t('explore.follow', 'Suivre');

  return (
    <Pressable
      onPress={() => onToggle(publisherId)}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={labelSeed ? `${label} ${labelSeed}` : label}
      accessibilityState={{ selected: following }}
      style={({ pressed }) => [
        styles.followPill,
        following
          ? {
              backgroundColor: palette.surfaceElevated,
              borderColor: palette.borderStrong,
              borderWidth: StyleSheet.hairlineWidth,
            }
          : {
              backgroundColor: palette.text,
              borderColor: palette.text,
              borderWidth: StyleSheet.hairlineWidth,
            },
        pressed ? { opacity: 0.78 } : null,
      ]}
    >
      <NativeText
        variant="caption"
        color={following ? palette.text : palette.background}
        style={styles.followLabel}
        numberOfLines={1}
      >
        {label}
      </NativeText>
    </Pressable>
  );
}

export function ExploreCreatorRow({
  creator,
  following,
  followersCount,
  locale,
  onPress,
  onToggleFollow,
}: {
  creator: ExploreCreatorRowData;
  following: boolean;
  followersCount: number;
  locale: string;
  onPress: () => void;
  onToggleFollow: (publisherId: string) => void;
}) {
  const { palette } = useNativeTheme();
  const handleTarget = creator.username || creator.slug || creator.subdomain;

  return (
    <Pressable
      onPress={onPress}
      android_ripple={{ color: palette.scrim, borderless: false }}
      accessibilityRole="button"
      accessibilityLabel={creator.name || handleTarget || creator.id}
      style={({ pressed }) => [
        styles.creatorRow,
        {
          backgroundColor: pressed ? palette.surfaceElevated : palette.background,
          borderBottomColor: palette.border,
        },
      ]}
    >
      <NativeAvatar
        user={{
          name: creator.name,
          username: creator.username,
          logoUrl: creator.logoUrl,
          type: creator.type ?? 'PERSONAL',
        }}
        size="md"
        recyclingKey={creator.id}
      />

      <View style={styles.creatorBody}>
        <NativeUserHandle
          user={{
            name: creator.name,
            username: creator.username,
            subdomain: creator.subdomain,
            isCertified: creator.isCertified,
            type: creator.type ?? 'PERSONAL',
          }}
          size="sm"
          handle="below"
          numberOfLines={1}
        />
        {followersCount > 0 ? (
          <NativeText variant="caption" tone="secondary" tabularNums numberOfLines={1}>
            {`${formatCompactCount(followersCount, { locale })} ${t('profile.subscribers', 'abonnés')}`}
          </NativeText>
        ) : creator.heroText ? (
          <NativeText variant="caption" tone="secondary" numberOfLines={1}>
            {creator.heroText}
          </NativeText>
        ) : null}
      </View>

      <ExploreFollowPill
        publisherId={creator.id}
        following={following}
        labelSeed={creator.name || creator.username || undefined}
        onToggle={onToggleFollow}
      />
    </Pressable>
  );
}

export function ExploreTrendingPostRow({
  item,
  locale,
  onPress,
}: {
  item: Extract<DiscoverRow, { kind: 'trending_post' }>;
  locale: string;
  onPress: () => void;
}) {
  const { palette } = useNativeTheme();
  const post = item.post;
  const engagement = computeEngagementCount(post);
  const authorName = post.author?.name || post.author?.username || 'Qoe';

  return (
    <Pressable
      onPress={onPress}
      android_ripple={{ color: palette.scrim, borderless: false }}
      accessibilityRole="button"
      accessibilityLabel={`${authorName}: ${post.content}`}
      style={({ pressed }) => [
        styles.trendRow,
        {
          backgroundColor: pressed ? palette.surfaceElevated : palette.background,
          borderBottomColor: palette.border,
        },
      ]}
    >
      <View style={styles.trendRank}>
        <NativeText variant="footnoteStrong" tone="tertiary" tabularNums>
          {item.rank}
        </NativeText>
      </View>
      <View style={styles.trendBody}>
        <View style={styles.trendMeta}>
          <NativeText variant="caption" tone="secondary" numberOfLines={1}>
            {post.author?.username ? `@${post.author.username}` : authorName}
          </NativeText>
          {post.createdAt ? (
            <NativeTimestamp timestamp={post.createdAt} dot locale={locale} interactive={false} />
          ) : null}
        </View>
        <NativeText variant="callout" numberOfLines={2}>
          {post.content}
        </NativeText>
        <View style={styles.engagementRow}>
          {(post.likeCount ?? 0) > 0 ? (
            <View style={styles.statItem}>
              <Heart size={13} color={palette.textTertiary} strokeWidth={1.85} />
              <NativeText variant="caption" tone="secondary" tabularNums>
                {formatCompactCount(post.likeCount ?? 0, { locale })}
              </NativeText>
            </View>
          ) : null}
          {(post.repostCount ?? 0) > 0 ? (
            <View style={styles.statItem}>
              <Repeat2 size={13} color={palette.textTertiary} strokeWidth={1.85} />
              <NativeText variant="caption" tone="secondary" tabularNums>
                {formatCompactCount(post.repostCount ?? 0, { locale })}
              </NativeText>
            </View>
          ) : null}
          {(post.replyCount ?? 0) > 0 ? (
            <View style={styles.statItem}>
              <MessageCircle size={13} color={palette.textTertiary} strokeWidth={1.85} />
              <NativeText variant="caption" tone="secondary" tabularNums>
                {formatCompactCount(post.replyCount ?? 0, { locale })}
              </NativeText>
            </View>
          ) : null}
          {engagement === 0 ? (
            <NativeText variant="caption" tone="tertiary">
              {t('explore.open_thought', 'Lire la pensée')}
            </NativeText>
          ) : null}
        </View>
      </View>
      <ChevronRight size={15} color={palette.textTertiary} strokeWidth={1.85} />
    </Pressable>
  );
}

export function ExploreThoughtHitRow({
  item,
  locale,
  onPress,
}: {
  item: SearchThoughtHit;
  locale: string;
  onPress: () => void;
}) {
  const { palette } = useNativeTheme();

  return (
    <Pressable
      onPress={onPress}
      android_ripple={{ color: palette.scrim, borderless: false }}
      accessibilityRole="button"
      accessibilityLabel={item.content}
      style={({ pressed }) => [
        styles.thoughtHitRow,
        {
          backgroundColor: pressed ? palette.surfaceElevated : palette.background,
          borderBottomColor: palette.border,
        },
      ]}
    >
      <NativeAvatar
        user={{
          name: item.authorName,
          username: item.authorUsername,
          logoUrl: item.authorLogo,
          type: 'PERSONAL',
        }}
        size="sm"
        recyclingKey={`search-thought-${item.id}`}
      />
      <View style={styles.thoughtHitBody}>
        <NativeUserHandle
          user={{
            name: item.authorName,
            username: item.authorUsername,
            isCertified: item.isCertified,
            type: 'PERSONAL',
          }}
          size="sm"
          handle="inline"
          timestamp={item.createdAt ? timeAgoCompact(item.createdAt, { locale }) : undefined}
        />
        <NativeText variant="callout" numberOfLines={3}>
          {item.content}
        </NativeText>
        {item.imageUrl ? (
          <Image
            source={{ uri: item.imageUrl }}
            recyclingKey={`search-thought-img-${item.id}`}
            style={[
              styles.thoughtThumb,
              { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
            ]}
            contentFit="cover"
            transition={160}
          />
        ) : null}
        <View style={styles.engagementRow}>
          {item.likeCount > 0 ? (
            <View style={styles.statItem}>
              <Heart size={13} color={palette.textTertiary} strokeWidth={1.85} />
              <NativeText variant="caption" tone="secondary" tabularNums>
                {formatCompactCount(item.likeCount, { locale })}
              </NativeText>
            </View>
          ) : null}
          {item.repostCount > 0 ? (
            <View style={styles.statItem}>
              <Repeat2 size={13} color={palette.textTertiary} strokeWidth={1.85} />
              <NativeText variant="caption" tone="secondary" tabularNums>
                {formatCompactCount(item.repostCount, { locale })}
              </NativeText>
            </View>
          ) : null}
          {item.replyCount > 0 ? (
            <View style={styles.statItem}>
              <MessageCircle size={13} color={palette.textTertiary} strokeWidth={1.85} />
              <NativeText variant="caption" tone="secondary" tabularNums>
                {formatCompactCount(item.replyCount, { locale })}
              </NativeText>
            </View>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}

// =====================================================================
// 💬 QuotedThoughtCard — Carte « pensée citée » (NativeAvatar + Handle)
// =====================================================================

import { getI18n } from '@qoe/i18n/core';
import { timeAgoCompact } from '@qoe/formatters';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import {
  NATIVE_RADII,
  NativeAvatar,
  NativeText,
  NativeUserHandle,
  concentricRadius,
  useNativeTheme,
} from '@/components/ui';
import type { NormalizedThought } from './normalize';

const CARD_PADDING = 10;

export function QuotedThoughtCard({ post }: { post: NormalizedThought | null }) {
  const { palette } = useNativeTheme();
  if (!post) return null;

  const locale = getI18n().locale || 'fr';
  const relDate = timeAgoCompact(post.createdAt, { locale });

  return (
    <Pressable
      onPress={() => router.push({ pathname: '/thought/[id]', params: { id: post.id } })}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.card,
        {
          borderColor: palette.border,
          backgroundColor: palette.surfaceElevated,
        },
        pressed ? { opacity: 0.75 } : null,
      ]}
    >
      {/* Auteur unifié (1 ligne) */}
      <View style={styles.headerRow}>
        <NativeAvatar
          user={post.author}
          size="2xs"
          recyclingKey={post.author.logoUrl ?? post.author.id}
        />
        <NativeUserHandle
          user={post.author}
          size="xs"
          handle="inline"
          timestamp={relDate}
          style={styles.identity}
        />
      </View>

      {/* Contenu */}
      {post.content ? (
        <NativeText variant="footnote" numberOfLines={6} style={styles.body}>
          {post.content}
        </NativeText>
      ) : null}

      {/* Image éventuelle */}
      {post.imageUrl ? (
        <Image
          source={{ uri: post.imageUrl }}
          recyclingKey={post.id}
          style={[
            styles.image,
            {
              backgroundColor: palette.surfaceSelected,
              borderColor: palette.border,
            },
          ]}
          contentFit="cover"
          transition={150}
        />
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: NATIVE_RADII.md,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    padding: CARD_PADDING,
    marginTop: 8,
    gap: 6,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minWidth: 0,
  },
  identity: {
    flex: 1,
    minWidth: 0,
  },
  body: {
    lineHeight: 19,
  },
  image: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: concentricRadius(NATIVE_RADII.md, CARD_PADDING),
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    marginTop: 2,
  },
});

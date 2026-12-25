// ═══════════════════════════════════════════════════════════════════
// ⚡ NativeActionBar — barre d'engagement unifiée (100 % Lucide, 0 hex)
// ═══════════════════════════════════════════════════════════════════
// Répondre, Repartager, J'aime, Enregistrer, Partager.
// - Icônes Lucide (`MessageCircle`, `Repeat2`, `Heart`, `Bookmark`, `Share`),
//   `strokeWidth={1.85}` au repos / `2.1` actif, `fill` sur `Heart` & `Bookmark`.
// - Couleurs 100 % jetons (`engagementLike` vermillon, `engagementRepost`,
//   `engagementBookmark`, `textSecondary`).
// - Compteurs `tabular-nums`, zones tactiles `minHeight: 36` + `hitSlop: 8`.
// ═══════════════════════════════════════════════════════════════════

import type { ReactNode } from 'react';
import { Bookmark, Heart, MessageCircle, Repeat2, Share } from 'lucide-react-native';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { NativeText } from './Text';
import { useNativeTheme } from './theme';

export type NativeActionBarSize = 'sm' | 'md' | 'lg';

export interface NativeActionBarLabels {
  reply?: string;
  repost?: string;
  like?: string;
  bookmark?: string;
  share?: string;
}

export interface NativeActionBarProps {
  replyCount?: number;
  repostCount?: number;
  likeCount?: number;
  bookmarkCount?: number;
  liked?: boolean;
  reposted?: boolean;
  bookmarked?: boolean;
  onReply?: () => void;
  onRepost?: () => void;
  onLongPressRepost?: () => void;
  onLike?: () => void;
  onBookmark?: () => void;
  onShare?: () => void;
  /** Remplace le bouton Partager par un déclencheur personnalisé (ex. menu natif). */
  shareSlot?: ReactNode;
  showBookmark?: boolean;
  showShare?: boolean;
  showBookmarkCount?: boolean;
  size?: NativeActionBarSize;
  /** Locale BCP-47 pour le formatage compact par défaut (`'fr'` → `1,2 k`, `'en'` → `1.2k`). */
  locale?: string;
  /** Formateur personnalisé (ex. `formatCompactCount` de `@qoe/formatters`). */
  formatCount?: (count: number) => string;
  labels?: NativeActionBarLabels;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

const ICON_SIZES: Record<NativeActionBarSize, number> = {
  sm: 17,
  md: 18,
  lg: 20,
};

function defaultFormatCompact(count: number, locale: string): string {
  if (!Number.isFinite(count) || count <= 0) return '';
  const abs = Math.abs(count);
  if (abs < 1000) return String(Math.trunc(count));
  const isFr = locale.toLowerCase().startsWith('fr');
  const units = isFr
    ? [
        { value: 1e9, symbol: 'Md' },
        { value: 1e6, symbol: 'M' },
        { value: 1e3, symbol: 'k' },
      ]
    : [
        { value: 1e9, symbol: 'B' },
        { value: 1e6, symbol: 'M' },
        { value: 1e3, symbol: 'k' },
      ];
  for (const unit of units) {
    if (abs >= unit.value) {
      const truncated = Math.trunc((abs / unit.value) * 10) / 10;
      const base = truncated.toFixed(1).replace(/\.0$/, '');
      const localized = isFr ? base.replace('.', ',') : base;
      return isFr ? `${localized}\u202F${unit.symbol}` : `${localized}${unit.symbol}`;
    }
  }
  return String(Math.trunc(count));
}

export function NativeActionBar({
  replyCount = 0,
  repostCount = 0,
  likeCount = 0,
  bookmarkCount = 0,
  liked = false,
  reposted = false,
  bookmarked = false,
  onReply,
  onRepost,
  onLongPressRepost,
  onLike,
  onBookmark,
  onShare,
  shareSlot,
  showBookmark = true,
  showShare = true,
  showBookmarkCount = false,
  size = 'md',
  locale = 'fr',
  formatCount,
  labels,
  disabled = false,
  style,
  testID,
}: NativeActionBarProps) {
  const { palette } = useNativeTheme();
  const iconSize = ICON_SIZES[size];
  const format = (n: number) =>
    n > 0 ? (formatCount ? formatCount(n) : defaultFormatCompact(n, locale)) : '';

  const replyText = format(replyCount);
  const repostText = format(repostCount);
  const likeText = format(likeCount);
  const bookmarkText = showBookmarkCount ? format(bookmarkCount) : '';

  const likeColor = liked ? palette.engagementLike : palette.textSecondary;
  const repostColor = reposted ? palette.engagementRepost : palette.textSecondary;
  const bookmarkColor = bookmarked ? palette.engagementBookmark : palette.textSecondary;

  return (
    <View style={[styles.row, style]} testID={testID}>
      {/* 1. Répondre */}
      <Pressable
        onPress={onReply}
        disabled={disabled || !onReply}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={labels?.reply ?? 'Répondre'}
        style={({ pressed }) => [styles.action, pressed ? styles.pressed : null]}
      >
        <MessageCircle size={iconSize} color={palette.textSecondary} strokeWidth={1.85} />
        {replyText ? (
          <NativeText variant="counter" tone="secondary" tabularNums>
            {replyText}
          </NativeText>
        ) : null}
      </Pressable>

      {/* 2. Repartager / Citer */}
      <Pressable
        onPress={onRepost}
        onLongPress={onLongPressRepost}
        delayLongPress={320}
        disabled={disabled || (!onRepost && !onLongPressRepost)}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={labels?.repost ?? 'Repartager'}
        accessibilityState={{ selected: reposted }}
        style={({ pressed }) => [styles.action, pressed ? styles.pressed : null]}
      >
        <Repeat2 size={iconSize + 1} color={repostColor} strokeWidth={reposted ? 2.1 : 1.85} />
        {repostText ? (
          <NativeText variant="counter" color={repostColor} tabularNums>
            {repostText}
          </NativeText>
        ) : null}
      </Pressable>

      {/* 3. J'aime (vermillon Qoe) */}
      <Pressable
        onPress={onLike}
        disabled={disabled || !onLike}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={labels?.like ?? 'J’aime'}
        accessibilityState={{ selected: liked }}
        style={({ pressed }) => [styles.action, pressed ? styles.pressed : null]}
      >
        <Heart
          size={iconSize}
          color={likeColor}
          fill={liked ? likeColor : 'none'}
          strokeWidth={liked ? 2.1 : 1.85}
        />
        {likeText ? (
          <NativeText variant="counter" color={likeColor} tabularNums>
            {likeText}
          </NativeText>
        ) : null}
      </Pressable>

      {/* 4. Enregistrer (signet ambre) */}
      {showBookmark ? (
        <Pressable
          onPress={onBookmark}
          disabled={disabled || !onBookmark}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={labels?.bookmark ?? 'Enregistrer'}
          accessibilityState={{ selected: bookmarked }}
          style={({ pressed }) => [styles.action, pressed ? styles.pressed : null]}
        >
          <Bookmark
            size={iconSize}
            color={bookmarkColor}
            fill={bookmarked ? bookmarkColor : 'none'}
            strokeWidth={bookmarked ? 2.1 : 1.85}
          />
          {bookmarkText ? (
            <NativeText variant="counter" color={bookmarkColor} tabularNums>
              {bookmarkText}
            </NativeText>
          ) : null}
        </Pressable>
      ) : null}

      {/* 5. Partager */}
      {showShare ? (
        shareSlot ? (
          <View style={styles.action}>{shareSlot}</View>
        ) : (
          <Pressable
            onPress={onShare}
            disabled={disabled || !onShare}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={labels?.share ?? 'Partager'}
            style={({ pressed }) => [styles.action, pressed ? styles.pressed : null]}
          >
            <Share size={iconSize} color={palette.textSecondary} strokeWidth={1.85} />
          </Pressable>
        )
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
  },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    minHeight: 36,
    paddingHorizontal: 4,
  },
  pressed: {
    opacity: 0.6,
  },
});

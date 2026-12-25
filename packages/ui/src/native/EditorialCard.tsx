// ═══════════════════════════════════════════════════════════════════
// 📖 NativeEditorialCard — carte d'article éditoriale (feed / hero / compact)
// ═══════════════════════════════════════════════════════════════════
// Intègre les articles longs dans le flux sans casser le rythme :
// - `feed`    : bord-à-bord hairline, byline `32px`, titre Newsreader
//               `editorialTitle`, extrait 2 lignes, couverture 16:9 `R=14`
//               uniquement si présente (zéro bloc dégradé vide), méta + footer.
// - `hero`    : pleine largeur 16:10 + scrim propre + titre `editorialHero`
//               en `onMedia`.
// - `compact` : ligne bord-à-bord hairline + miniature droite `72×72` (`R=10`).
// 100 % Lucide (`Crown`, `Clock`), 0 hex brut, 0 `'fr-FR'`.
// ═══════════════════════════════════════════════════════════════════

import type { ReactNode } from 'react';
import { Image } from 'expo-image';
import { Clock, Crown } from 'lucide-react-native';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { NativeAvatar } from './Avatar';
import { NativeUserHandle, type NativeIdentityUser, type NativePublicationRef } from './Identity';
import { NativeText } from './Text';
import { useNativeTheme } from './theme';
import { NATIVE_RADII } from './tokens';

export type NativeEditorialCardVariant = 'feed' | 'hero' | 'compact';

export interface NativeEditorialCardProps {
  variant?: NativeEditorialCardVariant;
  title: string;
  excerpt?: string | null;
  coverUrl?: string | null;
  author?: NativeIdentityUser | null;
  publication?: NativePublicationRef | null;
  /** Préfixe localisé avant le nom de la publication (ex. `'dans'` / `'in'`). */
  publicationPrefix?: string;
  category?: string | null;
  /** Durée de lecture déjà formatée (ex. `'6 min'`). */
  readingTimeLabel?: string | null;
  /** Date relative ou courte déjà formatée (ex. `'3j'`, `'12 avr.'`). */
  publishedAtLabel?: string | null;
  isPremium?: boolean;
  /** Libellé localisé du badge Premium (défaut `'Premium'`). */
  premiumLabel?: string;
  /** Slot pied (ex. `<NativeActionBar />` sur variante `feed`). */
  footer?: ReactNode;
  /** Slot droit de la byline (ex. menu d'options). */
  headerRight?: ReactNode;
  /** Clé de recyclage `expo-image` pour FlashList v2. */
  recyclingKey?: string;
  onPress?: () => void;
  onPressAuthor?: () => void;
  onPressPublication?: () => void;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  testID?: string;
}

export function NativeEditorialCard({
  variant = 'feed',
  title,
  excerpt,
  coverUrl,
  author,
  publication,
  publicationPrefix = 'dans',
  category,
  readingTimeLabel,
  publishedAtLabel,
  isPremium = false,
  premiumLabel = 'Premium',
  footer,
  headerRight,
  recyclingKey,
  onPress,
  onPressAuthor,
  onPressPublication,
  style,
  accessibilityLabel,
  testID,
}: NativeEditorialCardProps) {
  const { palette } = useNativeTheme();
  const hasCover = Boolean(coverUrl && coverUrl.trim().length > 0);
  const imageKey = recyclingKey ?? coverUrl ?? title;

  // ── Variante HERO (Explorer mise en avant) ─────────────────────────
  if (variant === 'hero') {
    const heroAuthorLabel = author?.name || author?.username || publication?.name || '';
    const heroMetaParts = [heroAuthorLabel, readingTimeLabel, publishedAtLabel].filter(Boolean);

    return (
      <Pressable
        onPress={onPress}
        disabled={!onPress}
        android_ripple={{ color: palette.scrim, borderless: false }}
        accessibilityRole={onPress ? 'button' : undefined}
        accessibilityLabel={accessibilityLabel ?? title}
        testID={testID}
        style={({ pressed }) => [
          styles.heroCard,
          {
            backgroundColor: palette.surfaceElevated,
            borderColor: palette.border,
          },
          pressed && onPress ? { opacity: 0.92 } : null,
          style,
        ]}
      >
        {hasCover ? (
          <Image
            source={{ uri: coverUrl as string }}
            recyclingKey={imageKey}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={200}
          />
        ) : null}

        {/* Voile lisible sur la partie inférieure (scrim progressif sans dégradé externe). */}
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: hasCover ? palette.mediaScrim : palette.surfaceSelected },
          ]}
        />

        <View style={styles.heroOverlay}>
          <View style={styles.heroTopRow}>
            {category ? (
              <View style={[styles.heroPill, { backgroundColor: palette.mediaScrim }]}>
                <NativeText variant="micro" tone="onMedia" scale={false} numberOfLines={1}>
                  {category}
                </NativeText>
              </View>
            ) : null}
            {isPremium ? (
              <View style={[styles.heroPill, { backgroundColor: palette.primary }]}>
                <Crown
                  size={11}
                  color={palette.onPrimary}
                  fill={palette.onPrimary}
                  strokeWidth={2}
                />
                <NativeText variant="micro" tone="onPrimary" scale={false} numberOfLines={1}>
                  {premiumLabel}
                </NativeText>
              </View>
            ) : null}
          </View>

          <View style={styles.heroBottom}>
            <NativeText
              variant="editorialHero"
              tone={hasCover ? 'onMedia' : 'default'}
              numberOfLines={3}
            >
              {title}
            </NativeText>
            {heroMetaParts.length > 0 ? (
              <NativeText
                variant="caption"
                tone={hasCover ? 'onMediaMuted' : 'secondary'}
                numberOfLines={1}
              >
                {heroMetaParts.join(' · ')}
              </NativeText>
            ) : null}
          </View>
        </View>
      </Pressable>
    );
  }

  // ── Variante COMPACT (Explorer, Bibliothèque, Studio, Similaires) ──
  if (variant === 'compact') {
    const compactMetaParts = [category, readingTimeLabel].filter(Boolean);

    return (
      <Pressable
        onPress={onPress}
        disabled={!onPress}
        android_ripple={{ color: palette.scrim, borderless: false }}
        accessibilityRole={onPress ? 'button' : undefined}
        accessibilityLabel={accessibilityLabel ?? title}
        testID={testID}
        style={({ pressed }) => [
          styles.compactRow,
          {
            backgroundColor: pressed && onPress ? palette.surfaceElevated : palette.background,
            borderBottomColor: palette.border,
          },
          style,
        ]}
      >
        <View style={styles.compactLeft}>
          {author || publication ? (
            <View style={styles.compactByline}>
              <NativeAvatar
                user={
                  author ?? {
                    name: publication?.name,
                    username: publication?.slug,
                    logoUrl: publication?.logoUrl,
                    type: 'MEDIA',
                  }
                }
                size="2xs"
                recyclingKey={imageKey}
              />
              <NativeUserHandle
                user={
                  author ?? {
                    name: publication?.name,
                    username: publication?.slug,
                    type: 'MEDIA',
                  }
                }
                size="xs"
                handle="hidden"
                publication={author ? publication : undefined}
                publicationPrefix={publicationPrefix}
                timestamp={publishedAtLabel ?? undefined}
                onPressPublication={onPressPublication}
              />
            </View>
          ) : null}

          <NativeText variant="editorialSubtitle" numberOfLines={2}>
            {title}
          </NativeText>

          {compactMetaParts.length > 0 || isPremium ? (
            <View style={styles.metaRow}>
              {category ? (
                <NativeText variant="micro" tone="brand" numberOfLines={1}>
                  {category}
                </NativeText>
              ) : null}
              {category && readingTimeLabel ? (
                <NativeText variant="micro" tone="tertiary">
                  ·
                </NativeText>
              ) : null}
              {readingTimeLabel ? (
                <NativeText variant="caption" tone="secondary" numberOfLines={1}>
                  {readingTimeLabel}
                </NativeText>
              ) : null}
              {isPremium ? <Crown size={12} color={palette.primary} strokeWidth={2} /> : null}
            </View>
          ) : null}
        </View>

        {hasCover ? (
          <Image
            source={{ uri: coverUrl as string }}
            recyclingKey={imageKey}
            style={[
              styles.compactThumb,
              { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
            ]}
            contentFit="cover"
            transition={180}
          />
        ) : null}
      </Pressable>
    );
  }

  // ── Variante FEED (défaut : bord-à-bord hairline, Newsreader 20px) ──
  return (
    <View
      testID={testID}
      style={[
        styles.feedCard,
        {
          backgroundColor: palette.background,
          borderBottomColor: palette.border,
        },
        style,
      ]}
    >
      {/* Byline supérieure (`32px`) */}
      {author || publication || isPremium || headerRight ? (
        <View style={styles.feedByline}>
          <Pressable
            onPress={onPressAuthor}
            disabled={!onPressAuthor}
            hitSlop={6}
            style={styles.feedBylineLead}
          >
            <NativeAvatar
              user={
                author ?? {
                  name: publication?.name,
                  username: publication?.slug,
                  logoUrl: publication?.logoUrl,
                  type: 'MEDIA',
                }
              }
              size="sm"
              recyclingKey={imageKey}
            />
            <NativeUserHandle
              user={
                author ?? {
                  name: publication?.name,
                  username: publication?.slug,
                  type: 'MEDIA',
                }
              }
              size="sm"
              handle="hidden"
              publication={author ? publication : undefined}
              publicationPrefix={publicationPrefix}
              onPressPublication={onPressPublication}
              timestamp={publishedAtLabel ?? undefined}
            />
          </Pressable>

          {isPremium ? (
            <View style={[styles.premiumBadge, { backgroundColor: palette.primarySoft }]}>
              <Crown size={11} color={palette.primary} strokeWidth={2.2} />
              <NativeText variant="micro" tone="brand" scale={false}>
                {premiumLabel}
              </NativeText>
            </View>
          ) : null}
          {headerRight}
        </View>
      ) : null}

      {/* Corps éditorial cliquable */}
      <Pressable
        onPress={onPress}
        disabled={!onPress}
        accessibilityRole={onPress ? 'button' : undefined}
        accessibilityLabel={accessibilityLabel ?? title}
        style={({ pressed }) => [styles.feedBody, pressed && onPress ? { opacity: 0.78 } : null]}
      >
        <NativeText variant="editorialTitle" numberOfLines={3}>
          {title}
        </NativeText>

        {excerpt ? (
          <NativeText variant="footnote" tone="secondary" numberOfLines={2}>
            {excerpt}
          </NativeText>
        ) : null}

        {hasCover ? (
          <Image
            source={{ uri: coverUrl as string }}
            recyclingKey={imageKey}
            style={[
              styles.feedCover,
              { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
            ]}
            contentFit="cover"
            transition={200}
          />
        ) : null}

        {category || readingTimeLabel ? (
          <View style={styles.metaRow}>
            {category ? (
              <NativeText variant="caption" tone="brand" style={styles.categoryStrong}>
                {category}
              </NativeText>
            ) : null}
            {category && readingTimeLabel ? (
              <NativeText variant="caption" tone="tertiary">
                ·
              </NativeText>
            ) : null}
            {readingTimeLabel ? (
              <View style={styles.readingTime}>
                <Clock size={12.5} color={palette.textTertiary} strokeWidth={2} />
                <NativeText variant="caption" tone="secondary">
                  {readingTimeLabel}
                </NativeText>
              </View>
            ) : null}
          </View>
        ) : null}
      </Pressable>

      {footer ? <View style={styles.feedFooter}>{footer}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  // ── Feed
  feedCard: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  feedByline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  feedBylineLead: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  premiumBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: NATIVE_RADII.pill,
    borderCurve: 'continuous',
    flexShrink: 0,
  },
  feedBody: {
    gap: 8,
  },
  feedCover: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: NATIVE_RADII.md,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    marginTop: 2,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  categoryStrong: {
    fontWeight: '600',
  },
  readingTime: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  feedFooter: {
    marginTop: 2,
  },

  // ── Hero
  heroCard: {
    width: '100%',
    aspectRatio: 16 / 10,
    borderRadius: NATIVE_RADII.lg,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  heroOverlay: {
    flex: 1,
    justifyContent: 'space-between',
    padding: 16,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  heroPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: NATIVE_RADII.pill,
    borderCurve: 'continuous',
  },
  heroBottom: {
    gap: 6,
  },

  // ── Compact
  compactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  compactLeft: {
    flex: 1,
    minWidth: 0,
    gap: 5,
  },
  compactByline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minWidth: 0,
  },
  compactThumb: {
    width: 72,
    height: 72,
    borderRadius: NATIVE_RADII.sm,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    flexShrink: 0,
  },
});

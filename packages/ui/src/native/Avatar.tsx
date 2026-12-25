// ═══════════════════════════════════════════════════════════════════
// 👤 NativeAvatar — avatar unifié v2 (9 tailles, anneaux, cutout, recyclingKey)
// ═══════════════════════════════════════════════════════════════════
// Règle invariante Web ↔ Mobile :
// - `PERSONAL` → cercle (`px / 2`).
// - `MEDIA` → squircle proportionnel (`Math.round(px * 0.26)`, `borderCurve: 'continuous'`).
// - Repli sans image → initiales (`resolveInitials`) sur `getAvatarTheme(seed, type)`.
// - Anti-doublon `isCertified` : ne JAMAIS activer `showCertified` lorsqu'un
//   `NativeUserHandle` accompagne l'avatar (réservé aux avatars orphelins).
// ═══════════════════════════════════════════════════════════════════

import { useEffect, useState } from 'react';
import { Image } from 'expo-image';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { CertifiedBadge } from '@qoe/brand/native';
import { resolveInitials } from '@qoe/config/identity';
import { getAvatarTheme } from '@qoe/theme';

import { NativeText } from './Text';
import { useNativeTheme } from './theme';
import { NATIVE_AVATAR_SIZES, type NativeAvatarSize } from './tokens';

export { NATIVE_AVATAR_SIZES } from './tokens';
export type { NativeAvatarSize } from './tokens';

export interface NativeAvatarUser {
  id?: string | null;
  name?: string | null;
  username?: string | null;
  logoUrl?: string | null;
  type?: 'PERSONAL' | 'MEDIA' | string | null;
  /** Certification serveur (pour avatars orphelins uniquement via `showCertified`). */
  isCertified?: boolean | null;
}

export type NativeAvatarShape = 'circle' | 'squircle';

/**
 * États d'anneau v2 :
 * - `'none'` (défaut) : filet hairline interne discret, aucun anneau externe.
 * - `'subtle'` : anneau fin neutre (`palette.border`).
 * - `'active'` / `'unread'` : anneau vermillon (`palette.primary`).
 * - `'selected'` : anneau encre (`palette.text`, sélecteur compte/workspace).
 * Les valeurs booléennes / `'accent'` restent acceptées pour rétro-compatibilité.
 */
export type NativeAvatarRing =
  'none' | 'subtle' | 'active' | 'unread' | 'selected' | boolean | 'accent';

export interface NativeAvatarProps {
  user: NativeAvatarUser;
  size?: NativeAvatarSize;
  /** Taille numérique exacte en px — remplace `size`. */
  sizeNumber?: number;
  shape?: NativeAvatarShape;
  type?: 'PERSONAL' | 'MEDIA' | string | null;
  /**
   * Badge certifié en coin d'avatar.
   * **Interdit** dès qu'un `NativeUserHandle` accompagne l'avatar (anti-doublon) ;
   * réservé aux avatars orphelins (ex. switchers de compte).
   */
  showCertified?: boolean;
  /** Anneau autour de l'avatar (`none` | `subtle` | `active` | `unread` | `selected`). */
  ring?: NativeAvatarRing;
  /** Bordure externe opaque pour découper un chevauchement (`NativeAvatarStack`, bannière). */
  cutoutColor?: string;
  /** Épaisseur de la découpe opaque `cutoutColor` (défaut : 2px, ou 3.5px en `profile`). */
  cutoutWidth?: number;
  /** Clé de recyclage pour `expo-image` dans FlashList v2. */
  recyclingKey?: string;
  /** Force l'état de chargement (affiche les initiales en attendant). */
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

function normalizeRing(
  ring: NativeAvatarRing | undefined
): 'none' | 'subtle' | 'active' | 'unread' | 'selected' {
  if (!ring || ring === 'none') return 'none';
  if (ring === true || ring === 'accent' || ring === 'active') return 'active';
  return ring;
}

function resolveRingMetrics(px: number): { width: number; gap: number } {
  if (px >= 72) return { width: 3.5, gap: 0 };
  if (px >= 40) return { width: 2, gap: 2 };
  if (px >= 32) return { width: 1.5, gap: 2 };
  return { width: 1.5, gap: 1.5 };
}

function resolveCornerRadius(dimension: number, shape: NativeAvatarShape): number {
  return shape === 'circle' ? dimension / 2 : Math.round(dimension * 0.26);
}

export function NativeAvatar({
  user,
  size = 'md',
  sizeNumber,
  shape,
  type,
  showCertified = false,
  ring = 'none',
  cutoutColor,
  cutoutWidth,
  recyclingKey,
  loading = false,
  style,
  testID,
}: NativeAvatarProps) {
  const { scheme, palette } = useNativeTheme();
  const isDark = scheme === 'dark';
  const px = sizeNumber || NATIVE_AVATAR_SIZES[size] || NATIVE_AVATAR_SIZES.md;
  const isMedia = (type || user?.type) === 'MEDIA';
  const resolvedShape: NativeAvatarShape = shape || (isMedia ? 'squircle' : 'circle');
  const radius = resolveCornerRadius(px, resolvedShape);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [user?.logoUrl]);

  const rawSeed = user?.username || user?.id || user?.name || 'qoe-user';
  const seed = rawSeed.replace(/^@/, '').toLowerCase().trim();
  const avatarTheme = getAvatarTheme(seed, isMedia ? 'MEDIA' : 'PERSONAL');

  const backgroundColor = isDark ? avatarTheme.darkBg : avatarTheme.lightBg;
  const iconColor = isDark ? avatarTheme.darkIcon : avatarTheme.lightIcon;
  const fallbackBorderColor = isDark ? avatarTheme.borderDark : avatarTheme.borderLight;
  const initials = resolveInitials(user?.name, user?.username);
  const initialsSize = Math.max(9, Math.round(px * 0.36));
  const showImage = Boolean(user?.logoUrl) && !failed && !loading;
  const resolvedRecyclingKey =
    recyclingKey ?? user?.id ?? user?.username ?? user?.logoUrl ?? undefined;

  const normalizedRing = normalizeRing(ring);
  const ringEnabled = normalizedRing !== 'none';
  const ringMetrics = resolveRingMetrics(px);
  const ringWidth = ringEnabled ? ringMetrics.width : 0;
  const ringGap = ringEnabled ? ringMetrics.gap : 0;
  const frameInset = ringWidth + ringGap;
  const ringOuter = px + frameInset * 2;
  const ringOuterRadius = resolveCornerRadius(ringOuter, resolvedShape);

  const ringColor =
    normalizedRing === 'subtle'
      ? palette.border
      : normalizedRing === 'selected'
        ? palette.text
        : normalizedRing === 'active' || normalizedRing === 'unread'
          ? palette.primary
          : 'transparent';

  const resolvedCutoutWidth = cutoutColor ? (cutoutWidth ?? (px >= 72 ? 3.5 : 2)) : 0;
  const totalOuter = ringOuter + resolvedCutoutWidth * 2;
  const totalOuterRadius = resolveCornerRadius(totalOuter, resolvedShape);
  const badgeSize = Math.max(11, Math.min(20, Math.round(px * 0.3)));

  const core = (
    <View
      style={[
        styles.frame,
        {
          width: ringOuter,
          height: ringOuter,
          borderRadius: ringOuterRadius,
          borderWidth: ringWidth,
          borderColor: ringColor,
        },
        !cutoutColor ? style : null,
      ]}
      testID={!cutoutColor ? testID : undefined}
    >
      <View style={{ width: px, height: px }}>
        {/* Repli toujours rendu dessous : initiales visibles pendant le
            chargement de l'image et en cas d'échec. */}
        <View
          style={[
            styles.fallback,
            {
              width: px,
              height: px,
              borderRadius: radius,
              backgroundColor,
              borderColor: fallbackBorderColor,
            },
          ]}
        >
          <NativeText
            scale={false}
            color={iconColor}
            style={{
              fontSize: initialsSize,
              lineHeight: Math.round(initialsSize * 1.15),
              fontWeight: '700',
              letterSpacing: -0.2,
            }}
          >
            {initials}
          </NativeText>
        </View>
        {showImage ? (
          <Image
            source={{ uri: user.logoUrl as string }}
            recyclingKey={resolvedRecyclingKey}
            style={[styles.image, { borderRadius: radius, borderColor: palette.border }]}
            contentFit="cover"
            transition={180}
            onError={() => setFailed(true)}
            accessibilityLabel={user.name ?? user.username ?? undefined}
          />
        ) : null}
        {showCertified ? (
          <View
            style={[
              styles.certifiedBadge,
              {
                backgroundColor: palette.background,
                borderRadius: badgeSize,
                borderColor: palette.background,
              },
            ]}
          >
            <CertifiedBadge size={badgeSize} />
          </View>
        ) : null}
      </View>
    </View>
  );

  if (!cutoutColor) {
    return core;
  }

  return (
    <View
      testID={testID}
      style={[
        styles.cutout,
        {
          width: totalOuter,
          height: totalOuter,
          borderRadius: totalOuterRadius,
          backgroundColor: cutoutColor,
          padding: resolvedCutoutWidth,
        },
        style,
      ]}
    >
      {core}
    </View>
  );
}

const styles = StyleSheet.create({
  cutout: {
    alignItems: 'center',
    justifyContent: 'center',
    borderCurve: 'continuous',
  },
  frame: {
    alignItems: 'center',
    justifyContent: 'center',
    borderCurve: 'continuous',
  },
  fallback: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
  },
  image: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    width: '100%',
    height: '100%',
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
  },
  certifiedBadge: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    borderWidth: 2,
    padding: 0,
  },
});

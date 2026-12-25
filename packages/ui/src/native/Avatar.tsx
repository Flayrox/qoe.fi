// ═══════════════════════════════════════════════════════════════════
// 👤 NativeAvatar — avatar unifié (image, initiales, anneau, certif)
// ═══════════════════════════════════════════════════════════════════
// Cercle pour les personnes, squircle pour les médias. Couleurs issues des
// thèmes d'avatar partagés avec le web (`@qoe/theme`). Repli : initiales
// (règle partagée `resolveInitials`), jamais une icône générique.
// ═══════════════════════════════════════════════════════════════════

import { useEffect, useState } from 'react';
import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import { CertifiedBadge } from '@qoe/brand/native';
import { resolveInitials } from '@qoe/config/identity';
import { getAvatarTheme } from '@qoe/theme';

import { NativeText } from './Text';
import { useNativeTheme } from './theme';

export interface NativeAvatarUser {
  id?: string | null;
  name?: string | null;
  username?: string | null;
  logoUrl?: string | null;
  type?: 'PERSONAL' | 'MEDIA' | string | null;
  /** Certification serveur (badge en coin optionnel via `showCertified`). */
  isCertified?: boolean | null;
}

export type NativeAvatarShape = 'circle' | 'squircle';
export type NativeAvatarSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

/** Tailles standard d'avatar (px) — une seule échelle pour toute l'app. */
export const NATIVE_AVATAR_SIZES: Record<NativeAvatarSize, number> = {
  xs: 28,
  sm: 36,
  md: 44,
  lg: 56,
  xl: 80,
};

export interface NativeAvatarProps {
  user: NativeAvatarUser;
  size?: NativeAvatarSize;
  /** Taille numérique exacte en px — remplace `size`. */
  sizeNumber?: number;
  shape?: NativeAvatarShape;
  type?: 'PERSONAL' | 'MEDIA' | string | null;
  showCertified?: boolean;
  /** Anneau autour de l'avatar : `true`/`accent` = accent courant, `subtle` = filet. */
  ring?: boolean | 'accent' | 'subtle';
  /** Force l'état de chargement (affiche les initiales en attendant). */
  loading?: boolean;
}

export function NativeAvatar({
  user,
  size = 'md',
  sizeNumber,
  shape,
  type,
  showCertified = false,
  ring = false,
  loading = false,
}: NativeAvatarProps) {
  const { scheme, palette } = useNativeTheme();
  const isDark = scheme === 'dark';
  const px = sizeNumber || NATIVE_AVATAR_SIZES[size] || 44;
  const isMedia = (type || user?.type) === 'MEDIA';
  const resolvedShape: NativeAvatarShape = shape || (isMedia ? 'squircle' : 'circle');
  const radius = resolvedShape === 'circle' ? px / 2 : Math.round(px * 0.26);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [user?.logoUrl]);

  const rawSeed = user?.username || user?.id || user?.name || 'qoe-user';
  const seed = rawSeed.replace(/^@/, '').toLowerCase().trim();
  const avatarTheme = getAvatarTheme(seed, isMedia ? 'MEDIA' : 'PERSONAL');

  const backgroundColor = isDark ? avatarTheme.darkBg : avatarTheme.lightBg;
  const iconColor = isDark ? avatarTheme.darkIcon : avatarTheme.lightIcon;
  const borderColor = isDark ? avatarTheme.borderDark : avatarTheme.borderLight;
  const initials = resolveInitials(user?.name, user?.username);
  const initialsSize = Math.max(10, Math.round(px * 0.36));
  const showImage = Boolean(user?.logoUrl) && !failed && !loading;

  const ringEnabled = ring !== false;
  const ringWidth = ringEnabled ? 2 : 0;
  const ringGap = ringEnabled ? 2 : 0;
  const frameInset = ringWidth + ringGap;
  const outer = px + frameInset * 2;
  const outerRadius = resolvedShape === 'circle' ? outer / 2 : Math.round(outer * 0.28);
  const ringColor =
    ring === 'subtle' ? palette.border : ringEnabled ? palette.primary : 'transparent';

  const badgeSize = Math.max(11, Math.min(20, Math.round(px * 0.3)));

  return (
    <View
      style={[
        styles.frame,
        {
          width: outer,
          height: outer,
          borderRadius: outerRadius,
          borderWidth: ringWidth,
          borderColor: ringColor,
        },
      ]}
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
              borderColor,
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
            style={[styles.image, { borderRadius: radius }]}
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
                backgroundColor: palette.card,
                borderRadius: badgeSize,
                borderColor: palette.card,
              },
            ]}
          >
            <CertifiedBadge size={badgeSize} />
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  fallback: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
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
  },
  certifiedBadge: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    borderWidth: 2,
    padding: 0,
  },
});

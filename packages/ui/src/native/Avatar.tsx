// ═══════════════════════════════════════════════════════════════════
// 👤 NativeAvatar — avatar unifié (image, thème déterministe, badge)
// ═══════════════════════════════════════════════════════════════════
// Cercle pour les personnes, squircle pour les médias. Les couleurs
// viennent de `@qoe/theme` (thèmes d'avatar partagés avec le web).
// ═══════════════════════════════════════════════════════════════════

import { Image } from 'expo-image';
import { Newspaper, User } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { CertifiedBadge } from '@qoe/brand/native';
import { getAvatarTheme } from '@qoe/theme';

import { useNativeTheme } from './theme';

export interface NativeAvatarUser {
  id?: string | null;
  name?: string | null;
  username?: string | null;
  logoUrl?: string | null;
  type?: 'PERSONAL' | 'MEDIA' | string | null;
}

export type NativeAvatarShape = 'circle' | 'squircle';
export type NativeAvatarSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

const AVATAR_SIZES: Record<NativeAvatarSize, number> = {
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
}

export function NativeAvatar({
  user,
  size = 'md',
  sizeNumber,
  shape,
  type,
  showCertified = false,
}: NativeAvatarProps) {
  const { scheme } = useNativeTheme();
  const isDark = scheme === 'dark';
  const px = sizeNumber || AVATAR_SIZES[size] || 44;
  const isMedia = (type || user?.type) === 'MEDIA';
  const resolvedShape: NativeAvatarShape = shape || (isMedia ? 'squircle' : 'circle');
  const radius = resolvedShape === 'circle' ? px / 2 : Math.round(px * 0.24);

  const rawSeed = user?.username || user?.id || user?.name || 'qoe-user';
  const seed = rawSeed.replace(/^@/, '').toLowerCase().trim();
  const avatarTheme = getAvatarTheme(seed, isMedia ? 'MEDIA' : 'PERSONAL');

  const backgroundColor = isDark ? avatarTheme.darkBg : avatarTheme.lightBg;
  const iconColor = isDark ? avatarTheme.darkIcon : avatarTheme.lightIcon;
  const borderColor = isDark ? avatarTheme.borderDark : avatarTheme.borderLight;
  const iconSize = Math.max(14, Math.round(px * (isMedia ? 0.48 : 0.52)));

  return (
    <View style={{ width: px, height: px, position: 'relative' }}>
      {user?.logoUrl ? (
        <Image
          source={{ uri: user.logoUrl }}
          style={{ width: px, height: px, borderRadius: radius }}
          contentFit="cover"
          transition={150}
          accessibilityLabel={user.name ?? user.username ?? undefined}
        />
      ) : (
        <View
          style={[
            styles.fallback,
            {
              width: px,
              height: px,
              borderRadius: radius,
              backgroundColor,
              borderColor,
              borderWidth: StyleSheet.hairlineWidth,
            },
          ]}
        >
          {isMedia ? (
            <Newspaper size={iconSize} color={iconColor} strokeWidth={1.8} />
          ) : (
            <User size={iconSize} color={iconColor} strokeWidth={2} />
          )}
        </View>
      )}
      {showCertified && user?.name ? (
        <CertifiedBadge size={14} style={styles.certifiedBadge} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fallback: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  certifiedBadge: {
    position: 'absolute',
    bottom: -1,
    right: -1,
  },
});

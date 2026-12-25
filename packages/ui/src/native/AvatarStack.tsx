// ═══════════════════════════════════════════════════════════════════
// 👥 NativeAvatarStack — pile d'avatars (overlap + diagonal façon notifs)
// ═══════════════════════════════════════════════════════════════════
// Deux modes :
// - `overlap` (défaut) : chevauchement horizontal (max 3) + pastille `+N`
//   en `tabular-nums` (likers en commun, abonnés mutuels, co-auteurs).
// - `diagonal` : boîte 48×48 façon notifications Instagram (1 acteur plein
//   cadre ou 2 acteurs en diagonale découpés par `cutoutColor`) + optionnel
//   `actionBadge` Lucide en bas-droite.
// ═══════════════════════════════════════════════════════════════════

import type { ComponentType } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { resolveDisplayName } from '@qoe/config/identity';

import { NativeAvatar, type NativeAvatarUser } from './Avatar';
import { NativeText } from './Text';
import { useNativeTheme, type NativePalette } from './theme';
import { NATIVE_RADII } from './tokens';

export type NativeAvatarStackLayout = 'overlap' | 'diagonal';
export type NativeAvatarActionBadgeTone =
  'like' | 'repost' | 'reply' | 'follow' | 'brand' | 'neutral';

export interface NativeAvatarActionBadge {
  icon: ComponentType<{ size?: number; color?: string; strokeWidth?: number; fill?: string }>;
  tone: NativeAvatarActionBadgeTone;
  /** Remplit l'icône avec la couleur d'encre (ex. `Heart` actif). */
  filled?: boolean;
}

export interface NativeAvatarStackProps {
  users: readonly NativeAvatarUser[];
  /** Nombre total d'acteurs (si supérieur à `users.length`, utilisé pour `+N`). */
  totalCount?: number;
  /** Nombre maximal d'avatars visibles en mode `overlap` (défaut : 3). */
  max?: number;
  /** Taille des avatars (overlap) ou de la boîte (diagonal, défaut 48). */
  size?: 20 | 28 | 32 | 48;
  layout?: NativeAvatarStackLayout;
  /** Couleur de découpe entre avatars (défaut : `palette.background`). */
  cutoutColor?: string;
  /** Affiche la pastille `+N` quand des acteurs sont masqués (défaut : true). */
  showCount?: boolean;
  /** Mini-badge d'action Lucide en bas-droite (mode `diagonal`). */
  actionBadge?: NativeAvatarActionBadge;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

function resolveBadgeColors(
  tone: NativeAvatarActionBadgeTone,
  palette: NativePalette
): { backgroundColor: string; iconColor: string } {
  switch (tone) {
    case 'like':
      return { backgroundColor: palette.engagementLike, iconColor: palette.onPrimary };
    case 'repost':
      return { backgroundColor: palette.engagementRepost, iconColor: palette.onPrimary };
    case 'reply':
      return { backgroundColor: palette.info, iconColor: palette.onInfo };
    case 'follow':
    case 'brand':
      return { backgroundColor: palette.primary, iconColor: palette.onPrimary };
    default:
      return { backgroundColor: palette.surfaceSelected, iconColor: palette.text };
  }
}

function buildDefaultA11yLabel(users: readonly NativeAvatarUser[], remaining: number): string {
  const names = users.map((u) => resolveDisplayName(u)).filter(Boolean);
  if (names.length === 0) return '';
  if (remaining > 0) return `${names.join(', ')} (+${remaining})`;
  return names.join(', ');
}

export function NativeAvatarStack({
  users,
  totalCount,
  max = 3,
  size,
  layout = 'overlap',
  cutoutColor,
  showCount = true,
  actionBadge,
  accessibilityLabel,
  style,
  testID,
}: NativeAvatarStackProps) {
  const { palette } = useNativeTheme();
  const resolvedCutout = cutoutColor ?? palette.background;

  if (layout === 'diagonal') {
    const boxSize = size ?? 48;
    const pairAvatarSize = Math.round(boxSize * 0.67);
    const visible = users.slice(0, 2);
    const total = Math.max(totalCount ?? users.length, visible.length);
    const remaining = Math.max(0, total - visible.length);
    const badgeBox = visible.length >= 2 ? 18 : 20;
    const badgeIconSize = visible.length >= 2 ? 10 : 11;
    const BadgeIcon = actionBadge?.icon;
    const badgeColors = actionBadge ? resolveBadgeColors(actionBadge.tone, palette) : null;

    return (
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={accessibilityLabel ?? buildDefaultA11yLabel(visible, remaining)}
        testID={testID}
        style={[styles.diagonalBox, { width: boxSize, height: boxSize }, style]}
      >
        {visible.length === 1 ? (
          <NativeAvatar user={visible[0]} sizeNumber={boxSize} />
        ) : visible.length >= 2 ? (
          <>
            <View style={styles.diagonalBack}>
              <NativeAvatar user={visible[1]} sizeNumber={pairAvatarSize} />
            </View>
            <View style={styles.diagonalFront}>
              <NativeAvatar
                user={visible[0]}
                sizeNumber={pairAvatarSize}
                cutoutColor={resolvedCutout}
                cutoutWidth={2}
              />
            </View>
          </>
        ) : null}

        {BadgeIcon && badgeColors ? (
          <View
            pointerEvents="none"
            style={[
              styles.actionBadge,
              {
                width: badgeBox,
                height: badgeBox,
                borderRadius: badgeBox / 2,
                backgroundColor: badgeColors.backgroundColor,
                borderColor: resolvedCutout,
              },
            ]}
          >
            <BadgeIcon
              size={badgeIconSize}
              color={badgeColors.iconColor}
              strokeWidth={2.2}
              fill={actionBadge.filled ? badgeColors.iconColor : 'none'}
            />
          </View>
        ) : null}
      </View>
    );
  }

  // Mode `overlap` (horizontal)
  const avatarSize = size ?? 28;
  const visibleCount = Math.max(1, max);
  const visible = users.slice(0, visibleCount);
  const total = Math.max(totalCount ?? users.length, users.length);
  const remaining = Math.max(0, total - visible.length);
  const overlapOffset = avatarSize <= 20 ? -6 : avatarSize <= 28 ? -8 : -10;
  const countPillHeight = avatarSize + 4;

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel ?? buildDefaultA11yLabel(visible, remaining)}
      testID={testID}
      style={[styles.overlapRow, style]}
    >
      {visible.map((user, index) => (
        <View
          key={user.id ?? user.username ?? `${index}`}
          style={{
            marginLeft: index === 0 ? 0 : overlapOffset,
            zIndex: visible.length - index,
          }}
        >
          <NativeAvatar
            user={user}
            sizeNumber={avatarSize}
            cutoutColor={resolvedCutout}
            cutoutWidth={2}
          />
        </View>
      ))}
      {showCount && remaining > 0 ? (
        <View
          style={[
            styles.countPill,
            {
              marginLeft: overlapOffset,
              minWidth: countPillHeight,
              height: countPillHeight,
              borderRadius: NATIVE_RADII.pill,
              backgroundColor: palette.surfaceElevated,
              borderColor: resolvedCutout,
            },
          ]}
        >
          <NativeText variant="micro" tone="secondary" tabularNums scale={false}>
            +{remaining}
          </NativeText>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  overlapRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  countPill: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
    borderWidth: 2,
    borderCurve: 'continuous',
    zIndex: 0,
  },
  diagonalBox: {
    position: 'relative',
  },
  diagonalBack: {
    position: 'absolute',
    top: 0,
    left: 0,
  },
  diagonalFront: {
    position: 'absolute',
    right: -2,
    bottom: -2,
  },
  actionBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

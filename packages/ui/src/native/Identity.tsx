// ═══════════════════════════════════════════════════════════════════
// 🪪 NativeIdentity — nom + handle, badge vérifié, badges de rôle
// ═══════════════════════════════════════════════════════════════════
// Même composition que le web (`UserIdentity`) : nom affiché, handle gris
// tronqué proprement, badge vérifié après le nom, rôles (auteur, média,
// propriétaire, administrateur…). Les règles viennent de
// `@qoe/config/identity` : une seule source de vérité pour le handle, le nom
// et la certification (`isCertified` serveur).
// ═══════════════════════════════════════════════════════════════════

import type { ReactNode } from 'react';
import type { StyleProp, TextStyle, ViewStyle } from 'react-native';
import { Pressable, StyleSheet, View } from 'react-native';
import {
  Building2,
  Crown,
  Eye,
  PenLine,
  Shield,
  ShieldCheck,
  UserRound,
} from 'lucide-react-native';

import { CertifiedBadge } from '@qoe/brand/native';
import {
  isVerifiedAccount,
  resolveDisplayName,
  resolvePublicHandle,
  shouldShowPublicHandle,
  type IdentityAccount,
} from '@qoe/config/identity';

import { NativeAvatar, type NativeAvatarShape } from './Avatar';
import { NativeText } from './Text';
import { useNativeTheme } from './theme';
import { NATIVE_RADII } from './tokens';

export type NativeIdentitySize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';
export type NativeIdentityHandle = 'hidden' | 'inline' | 'below';
export type NativeRole =
  'author' | 'media' | 'owner' | 'admin' | 'editor' | 'writer' | 'viewer' | 'member';

export type NativeIdentityUser = IdentityAccount & {
  id?: string | null;
  name?: string | null;
  username?: string | null;
  subdomain?: string | null;
  logoUrl?: string | null;
  isCertified?: boolean | null;
  type?: 'PERSONAL' | 'MEDIA' | string | null;
};

const IDENTITY_SIZES: Record<
  NativeIdentitySize,
  {
    avatar: number;
    badge: number;
    name: 'footnoteStrong' | 'callout' | 'bodyStrong' | 'heading';
    handle: 'micro' | 'caption' | 'footnote';
    role: 'sm' | 'md';
  }
> = {
  xs: { avatar: 28, badge: 11, name: 'footnoteStrong', handle: 'micro', role: 'sm' },
  sm: { avatar: 36, badge: 12, name: 'footnoteStrong', handle: 'caption', role: 'sm' },
  md: { avatar: 44, badge: 14, name: 'callout', handle: 'caption', role: 'sm' },
  lg: { avatar: 56, badge: 16, name: 'bodyStrong', handle: 'footnote', role: 'md' },
  xl: { avatar: 84, badge: 18, name: 'heading', handle: 'footnote', role: 'md' },
};

const ROLE_META: Record<NativeRole, { label: string; icon: typeof PenLine; emphasized?: boolean }> =
  {
    author: { label: 'Auteur', icon: PenLine },
    media: { label: 'Média', icon: Building2 },
    owner: { label: 'Propriétaire', icon: Crown, emphasized: true },
    admin: { label: 'Administrateur', icon: ShieldCheck, emphasized: true },
    editor: { label: 'Éditeur', icon: Shield },
    writer: { label: 'Rédacteur', icon: PenLine },
    viewer: { label: 'Lecteur', icon: Eye },
    member: { label: 'Membre', icon: UserRound },
  };

export interface NativeVerifiedBadgeProps {
  size?: number;
  /** Texte annoncé aux lecteurs d'écran (défaut : « Compte certifié »). */
  label?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * Badge vérifié unique : même dessin que le web (`@qoe/brand/native`
 * `CertifiedBadge`) et même condition (`isVerifiedAccount`, champ serveur).
 */
export function NativeVerifiedBadge({
  size = 14,
  label = 'Compte certifié',
  style,
}: NativeVerifiedBadgeProps) {
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      style={[{ width: size, height: size }, style]}
    >
      <CertifiedBadge size={size} />
    </View>
  );
}

export interface NativeRoleBadgeProps {
  role: NativeRole;
  label?: string;
  size?: 'sm' | 'md';
  style?: StyleProp<ViewStyle>;
}

/** Badge de rôle : auteur, média, propriétaire, administrateur, etc. */
export function NativeRoleBadge({ role, label, size = 'sm', style }: NativeRoleBadgeProps) {
  const { palette } = useNativeTheme();
  const meta = ROLE_META[role] ?? ROLE_META.member;
  const Icon = meta.icon;
  const emphasized = Boolean(meta.emphasized);
  const textColor = emphasized ? palette.primary : palette.textSecondary;
  const resolvedLabel = label ?? meta.label;
  const iconSize = size === 'md' ? 12 : 11;

  return (
    <View
      style={[
        styles.roleBadge,
        size === 'md' ? styles.roleBadgeMd : styles.roleBadgeSm,
        {
          backgroundColor: emphasized ? palette.primarySoft : palette.backgroundElement,
          borderColor: emphasized ? palette.primarySoft : palette.border,
        },
        style,
      ]}
    >
      <Icon size={iconSize} color={textColor} strokeWidth={2} />
      <NativeText
        variant="micro"
        scale={false}
        numberOfLines={1}
        style={{ color: textColor, fontSize: size === 'md' ? 11.5 : 10.5, lineHeight: 14 }}
      >
        {resolvedLabel}
      </NativeText>
    </View>
  );
}

export interface NativeUserHandleProps {
  user?: NativeIdentityUser | null;
  size?: NativeIdentitySize;
  /** Handle gris : sur la même ligne que le nom, dessous, ou masqué. */
  handle?: NativeIdentityHandle;
  /** Affiche le badge vérifié (condition : `isCertified` serveur). */
  verified?: boolean;
  role?: NativeRole | null;
  /** Libellé personnalisé du badge de rôle (ex. « Membre du média »). */
  roleLabel?: string;
  fallbackName?: string;
  numberOfLines?: number;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  nameStyle?: StyleProp<TextStyle>;
  handleStyle?: StyleProp<TextStyle>;
  accessibilityLabel?: string;
}

/**
 * Nom d'utilisateur unifié : nom affiché tronqué, badge vérifié, handle gris
 * et badge de rôle optionnel. À consommer partout au lieu de recomposer
 * « nom + ✓ + @handle » à la main.
 */
export function NativeUserHandle({
  user,
  size = 'md',
  handle = 'inline',
  verified = true,
  role = null,
  roleLabel,
  fallbackName,
  numberOfLines = 1,
  onPress,
  style,
  nameStyle,
  handleStyle,
  accessibilityLabel,
}: NativeUserHandleProps) {
  const metrics = IDENTITY_SIZES[size];
  const displayName = resolveDisplayName(user, fallbackName);
  const publicHandle = resolvePublicHandle(user);
  const showHandle = handle !== 'hidden' && shouldShowPublicHandle(displayName, publicHandle);
  const certified = verified && isVerifiedAccount(user);

  const nameNode = (
    <NativeText
      variant={metrics.name}
      numberOfLines={numberOfLines}
      style={[{ flexShrink: 1 }, nameStyle]}
    >
      {displayName}
    </NativeText>
  );

  const handleNode = showHandle ? (
    <NativeText
      variant={metrics.handle}
      tone="secondary"
      numberOfLines={numberOfLines}
      style={[{ flexShrink: 1 }, handleStyle]}
    >
      @{publicHandle}
    </NativeText>
  ) : null;

  const content = (
    <View style={[styles.identityText, handle === 'below' ? styles.identityColumn : null, style]}>
      <View style={styles.nameRow}>
        {nameNode}
        {certified ? <NativeVerifiedBadge size={metrics.badge} style={styles.verified} /> : null}
        {role ? <NativeRoleBadge role={role} label={roleLabel} size={metrics.role} /> : null}
        {handle === 'inline' ? handleNode : null}
      </View>
      {handle === 'below' ? handleNode : null}
    </View>
  );

  if (!onPress) return content;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? displayName}
      hitSlop={6}
      style={({ pressed }) => [pressed ? { opacity: 0.7 } : null, { minWidth: 0 }]}
    >
      {content}
    </Pressable>
  );
}

export interface NativeUserIdentityProps {
  user?: NativeIdentityUser | null;
  size?: NativeIdentitySize;
  avatar?: boolean;
  avatarShape?: NativeAvatarShape;
  /** Anneau d'accent autour de l'avatar (profils, suggestions). */
  ring?: boolean | 'accent' | 'subtle';
  handle?: NativeIdentityHandle;
  verified?: boolean;
  role?: NativeRole | null;
  roleLabel?: string;
  fallbackName?: string;
  /** Affiche le badge certifié en coin d'avatar (en plus du badge du nom). */
  cornerBadge?: boolean;
  onPress?: () => void;
  onPressAvatar?: () => void;
  children?: ReactNode;
  trailing?: ReactNode;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  testID?: string;
}

/**
 * Bloc d'identité complet : avatar unifié + nom/handle + badge vérifié +
 * rôle optionnel + méta libre (`children`). Un seul composant pour les
 * listes, bylines, profils et en-têtes.
 */
export function NativeUserIdentity({
  user,
  size = 'md',
  avatar = true,
  avatarShape,
  ring = false,
  handle = 'below',
  verified = true,
  role = null,
  roleLabel,
  fallbackName,
  cornerBadge = false,
  onPress,
  onPressAvatar,
  children,
  trailing,
  style,
  textStyle,
  accessibilityLabel,
  testID,
}: NativeUserIdentityProps) {
  const metrics = IDENTITY_SIZES[size];
  const displayName = resolveDisplayName(user, fallbackName);

  const avatarNode = avatar ? (
    <NativeAvatar
      user={user ?? {}}
      size="md"
      sizeNumber={metrics.avatar}
      shape={avatarShape}
      type={user?.type}
      ring={ring}
      showCertified={cornerBadge && isVerifiedAccount(user)}
    />
  ) : null;

  const body = (
    <>
      {onPressAvatar && avatarNode ? (
        <Pressable
          onPress={onPressAvatar}
          accessibilityRole="button"
          accessibilityLabel={displayName}
          hitSlop={6}
        >
          {avatarNode}
        </Pressable>
      ) : (
        avatarNode
      )}
      <View style={[styles.identityBody, textStyle]}>
        <NativeUserHandle
          user={user}
          size={size}
          handle={handle}
          verified={verified}
          role={role}
          roleLabel={roleLabel}
          fallbackName={fallbackName}
        />
        {children}
      </View>
      {trailing ? <View style={styles.trailing}>{trailing}</View> : null}
    </>
  );

  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? displayName}
        testID={testID}
        style={({ pressed }) => [styles.identityRow, pressed ? { opacity: 0.72 } : null, style]}
      >
        {body}
      </Pressable>
    );
  }

  return (
    <View style={[styles.identityRow, style]} testID={testID}>
      {body}
    </View>
  );
}

const styles = StyleSheet.create({
  identityText: {
    minWidth: 0,
    flexShrink: 1,
  },
  identityColumn: {
    gap: 1,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minWidth: 0,
  },
  verified: {
    flexShrink: 0,
  },
  roleBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 3,
    borderRadius: NATIVE_RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
    flexShrink: 0,
  },
  roleBadgeSm: {
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  roleBadgeMd: {
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  identityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minWidth: 0,
  },
  identityBody: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  trailing: {
    flexShrink: 0,
    alignItems: 'flex-end',
  },
});

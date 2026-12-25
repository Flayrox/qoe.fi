// ═══════════════════════════════════════════════════════════════════
// 🪪 NativeIdentity — nom + handle 1 ligne, badge vérifié, badges de rôle
// ═══════════════════════════════════════════════════════════════════
// Source unique : `@qoe/config/identity` + `@qoe/config/roles`.
// Priorité de troncature sur 1 ligne (`Nom ✓ @handle · 2h`) :
//   - `NativeVerifiedBadge` & `timestamp` : `flexShrink: 0` (jamais écrasés)
//   - `@handle` / publication              : `flexShrink: 2` (tronqués en premier)
//   - `Nom`                                : `flexShrink: 1` (tronqué en dernier)
// ═══════════════════════════════════════════════════════════════════

import type { ComponentType, ReactNode } from 'react';
import type { StyleProp, TextStyle, ViewStyle } from 'react-native';
import { Pressable, StyleSheet, View } from 'react-native';
import {
  Building2,
  Camera,
  Crown,
  Eye,
  Languages,
  PenLine,
  PenTool,
  Shield,
  ShieldCheck,
  UserPlus,
  UserRound,
  Users,
} from 'lucide-react-native';

import { CertifiedBadge } from '@qoe/brand/native';
import {
  isVerifiedAccount,
  resolveDisplayName,
  resolvePublicHandle,
  shouldShowPublicHandle,
  type IdentityAccount,
} from '@qoe/config/identity';
import { getAccountRole, getCollaborationRole } from '@qoe/config/roles';

import { NativeAvatar, type NativeAvatarRing, type NativeAvatarShape } from './Avatar';
import { NativeText } from './Text';
import { useNativeTheme } from './theme';
import { NATIVE_AVATAR_SIZES, NATIVE_RADII } from './tokens';

export type NativeIdentitySize = 'xs' | 'sm' | 'feed' | 'md' | 'lg' | 'xl' | 'profile';
export type NativeIdentityHandle = 'hidden' | 'inline' | 'below';
export type NativeRole =
  | 'author'
  | 'creator'
  | 'media'
  | 'owner'
  | 'admin'
  | 'editor'
  | 'writer'
  | 'coAuthor'
  | 'contributor'
  | 'translator'
  | 'photographer'
  | 'viewer'
  | 'member';

export type NativeIdentityUser = IdentityAccount & {
  id?: string | null;
  name?: string | null;
  username?: string | null;
  subdomain?: string | null;
  logoUrl?: string | null;
  isCertified?: boolean | null;
  type?: 'PERSONAL' | 'MEDIA' | string | null;
};

export interface NativePublicationRef {
  name: string;
  slug?: string | null;
  logoUrl?: string | null;
}

const IDENTITY_SIZES: Record<
  NativeIdentitySize,
  {
    avatar: number;
    badge: number;
    name: 'footnoteStrong' | 'callout' | 'bodyStrong' | 'heading' | 'title';
    handle: 'micro' | 'caption' | 'footnote';
    role: 'sm' | 'md';
  }
> = {
  xs: {
    avatar: NATIVE_AVATAR_SIZES.xs,
    badge: 12,
    name: 'footnoteStrong',
    handle: 'micro',
    role: 'sm',
  },
  sm: {
    avatar: NATIVE_AVATAR_SIZES.sm,
    badge: 13,
    name: 'footnoteStrong',
    handle: 'caption',
    role: 'sm',
  },
  feed: {
    avatar: NATIVE_AVATAR_SIZES.feed,
    badge: 14,
    name: 'footnoteStrong',
    handle: 'caption',
    role: 'sm',
  },
  md: { avatar: NATIVE_AVATAR_SIZES.md, badge: 15, name: 'callout', handle: 'caption', role: 'sm' },
  lg: {
    avatar: NATIVE_AVATAR_SIZES.lg,
    badge: 15,
    name: 'bodyStrong',
    handle: 'footnote',
    role: 'md',
  },
  xl: {
    avatar: NATIVE_AVATAR_SIZES.xl,
    badge: 16,
    name: 'heading',
    handle: 'footnote',
    role: 'md',
  },
  profile: {
    avatar: NATIVE_AVATAR_SIZES.profile,
    badge: 20,
    name: 'title',
    handle: 'footnote',
    role: 'md',
  },
};

type LucideRoleIcon = ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;

interface RoleMetaEntry {
  icon: LucideRoleIcon;
  emphasized?: boolean;
  defaultLabel: string;
}

const ROLE_META: Record<NativeRole, RoleMetaEntry> = {
  author: {
    icon: PenLine,
    defaultLabel: 'Auteur',
  },
  creator: {
    icon: PenTool,
    defaultLabel: getAccountRole('creator')?.label ?? 'Créateur',
  },
  media: {
    icon: Building2,
    defaultLabel: 'Média',
  },
  owner: {
    icon: Crown,
    emphasized: true,
    defaultLabel: 'Propriétaire',
  },
  admin: {
    icon: ShieldCheck,
    emphasized: true,
    defaultLabel: getAccountRole('admin')?.label ?? 'Administrateur',
  },
  editor: {
    icon: Shield,
    defaultLabel: getCollaborationRole('EDITOR')?.label ?? 'Éditeur',
  },
  writer: {
    icon: PenLine,
    defaultLabel: 'Rédacteur',
  },
  coAuthor: {
    icon: Users,
    defaultLabel: getCollaborationRole('CO_AUTHOR')?.label ?? 'Co-auteur',
  },
  contributor: {
    icon: UserPlus,
    defaultLabel: getCollaborationRole('CONTRIBUTOR')?.label ?? 'Contributeur',
  },
  translator: {
    icon: Languages,
    defaultLabel: getCollaborationRole('TRANSLATOR')?.label ?? 'Traducteur',
  },
  photographer: {
    icon: Camera,
    defaultLabel: getCollaborationRole('PHOTOGRAPHER')?.label ?? 'Photographe',
  },
  viewer: {
    icon: Eye,
    defaultLabel: getAccountRole('user')?.label ?? 'Lecteur',
  },
  member: {
    icon: UserRound,
    defaultLabel: 'Membre',
  },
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
  /** Libellé traduit (recommandé via Lingui ; repli issu de `@qoe/config/roles`). */
  label?: string;
  size?: 'sm' | 'md';
  style?: StyleProp<ViewStyle>;
}

/** Badge de rôle i18n-friendly : auteur, créateur, média, équipe & collaboration. */
export function NativeRoleBadge({ role, label, size = 'sm', style }: NativeRoleBadgeProps) {
  const { palette } = useNativeTheme();
  const meta = ROLE_META[role] ?? ROLE_META.member;
  const Icon = meta.icon;
  const emphasized = Boolean(meta.emphasized);
  const textColor = emphasized ? palette.primary : palette.textSecondary;
  const resolvedLabel = label ?? meta.defaultLabel;
  const iconSize = size === 'md' ? 12 : 11;

  return (
    <View
      style={[
        styles.roleBadge,
        size === 'md' ? styles.roleBadgeMd : styles.roleBadgeSm,
        {
          backgroundColor: emphasized ? palette.primarySoft : palette.surfaceElevated,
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
  /** Libellé traduit du badge de rôle. */
  roleLabel?: string;
  /** Horodatage compact inline en fin de ligne (`· 2h`) ou composant `NativeTimestamp`. */
  timestamp?: string | ReactNode;
  /** Publication associée (ex. « dans Le Journal » sur une byline d'article). */
  publication?: NativePublicationRef | null;
  /** Préfixe localisé avant le nom de la publication (défaut : `'dans'`). */
  publicationPrefix?: string;
  onPressPublication?: () => void;
  fallbackName?: string;
  numberOfLines?: number;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  nameStyle?: StyleProp<TextStyle>;
  handleStyle?: StyleProp<TextStyle>;
  accessibilityLabel?: string;
}

/**
 * Ligne d'identité 1-ligne stricte : `Nom ✓ @handle · 2h` (ou `Nom ✓ dans Publication · 3j`).
 * `name` (`flexShrink: 1`), `@handle` (`flexShrink: 2`), `badge`/`timestamp` (`flexShrink: 0`).
 */
export function NativeUserHandle({
  user,
  size = 'md',
  handle = 'inline',
  verified = true,
  role = null,
  roleLabel,
  timestamp,
  publication,
  publicationPrefix = 'dans',
  onPressPublication,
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
      style={[styles.nameText, nameStyle]}
    >
      {displayName}
    </NativeText>
  );

  const handleNode = showHandle ? (
    <NativeText
      variant={metrics.handle}
      tone="secondary"
      numberOfLines={numberOfLines}
      style={[styles.handleText, handleStyle]}
    >
      @{publicHandle}
    </NativeText>
  ) : null;

  const publicationText = publication?.name ? (
    <NativeText
      variant={metrics.handle}
      tone="secondary"
      numberOfLines={1}
      style={[styles.publicationText, handleStyle]}
    >
      {publicationPrefix}{' '}
      <NativeText variant={metrics.handle} tone="default" style={styles.publicationName}>
        {publication.name}
      </NativeText>
    </NativeText>
  ) : null;

  const publicationNode = publicationText ? (
    onPressPublication ? (
      <Pressable
        onPress={onPressPublication}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel={publication?.name}
        style={({ pressed }) => [styles.publicationPressable, pressed ? { opacity: 0.7 } : null]}
      >
        {publicationText}
      </Pressable>
    ) : (
      publicationText
    )
  ) : null;

  const timestampNode =
    timestamp === undefined || timestamp === null || timestamp === '' ? null : typeof timestamp ===
      'string' ? (
      <NativeText
        variant={metrics.handle}
        tone="secondary"
        numberOfLines={1}
        style={[styles.timestamp, handleStyle]}
      >
        {'\u00A0·\u00A0'}
        {timestamp}
      </NativeText>
    ) : (
      <View style={styles.timestamp}>{timestamp}</View>
    );

  const content = (
    <View style={[styles.identityText, handle === 'below' ? styles.identityColumn : null, style]}>
      <View style={styles.nameRow}>
        {nameNode}
        {certified ? <NativeVerifiedBadge size={metrics.badge} style={styles.fixedSlot} /> : null}
        {role ? <NativeRoleBadge role={role} label={roleLabel} size={metrics.role} /> : null}
        {handle === 'inline' ? handleNode : null}
        {handle !== 'below' ? publicationNode : null}
        {timestampNode}
      </View>
      {handle === 'below' && (handleNode || publicationNode) ? (
        <View style={styles.belowRow}>
          {handleNode}
          {handleNode && publicationNode ? (
            <NativeText variant={metrics.handle} tone="tertiary" style={styles.fixedSlot}>
              ·
            </NativeText>
          ) : null}
          {publicationNode}
        </View>
      ) : null}
    </View>
  );

  if (!onPress) return content;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? displayName}
      hitSlop={6}
      style={({ pressed }) => [pressed ? { opacity: 0.7 } : null, styles.pressableWrap]}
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
  /** Anneau autour de l'avatar (`none` | `subtle` | `active` | `unread` | `selected`). */
  ring?: NativeAvatarRing;
  cutoutColor?: string;
  recyclingKey?: string;
  handle?: NativeIdentityHandle;
  verified?: boolean;
  role?: NativeRole | null;
  roleLabel?: string;
  timestamp?: string | ReactNode;
  publication?: NativePublicationRef | null;
  publicationPrefix?: string;
  onPressPublication?: () => void;
  fallbackName?: string;
  /**
   * Affiche le badge certifié en coin d'avatar.
   * À ne jamais activer simultanément avec `verified={true}` (règle anti-doublon).
   */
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
 * rôle optionnel + publication + timestamp + méta libre (`children`).
 */
export function NativeUserIdentity({
  user,
  size = 'md',
  avatar = true,
  avatarShape,
  ring = 'none',
  cutoutColor,
  recyclingKey,
  handle = 'below',
  verified = true,
  role = null,
  roleLabel,
  timestamp,
  publication,
  publicationPrefix,
  onPressPublication,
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
      cutoutColor={cutoutColor}
      recyclingKey={recyclingKey}
      showCertified={cornerBadge && !verified && isVerifiedAccount(user)}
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
          timestamp={timestamp}
          publication={publication}
          publicationPrefix={publicationPrefix}
          onPressPublication={onPressPublication}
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
  pressableWrap: {
    minWidth: 0,
    flexShrink: 1,
  },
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
    gap: 4,
    minWidth: 0,
  },
  belowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minWidth: 0,
  },
  nameText: {
    flexShrink: 1,
  },
  handleText: {
    flexShrink: 2,
  },
  publicationPressable: {
    flexShrink: 2,
    minWidth: 0,
  },
  publicationText: {
    flexShrink: 2,
  },
  publicationName: {
    fontWeight: '600',
  },
  fixedSlot: {
    flexShrink: 0,
  },
  timestamp: {
    flexShrink: 0,
  },
  roleBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 3,
    borderRadius: NATIVE_RADII.pill,
    borderCurve: 'continuous',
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

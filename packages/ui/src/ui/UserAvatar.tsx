'use client';

import React from 'react';
import { cn } from '@qoe/utils/cn';
import { Pressable } from '../primitives/pressable/pressable';
import { CertifiedBadge } from './CertifiedBadge';
import { SafeAvatar, type AvatarShape } from '../SafeAvatar';
import { ProfileHoverCard } from '../social/ProfileHoverCard';

export type AvatarSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl';

export interface UserAvatarProps {
  user?: {
    id?: string;
    name?: string | null;
    username?: string | null;
    subdomain?: string | null;
    logoUrl?: string | null;
    isCertified?: boolean;
    type?: 'PERSONAL' | 'MEDIA' | string | null;
  } | null;
  size?: AvatarSize;
  shape?: AvatarShape | 'squircle';
  type?: 'PERSONAL' | 'MEDIA' | string | null;
  className?: string;
  showBadge?: boolean;
  onClick?: (e: React.MouseEvent) => void;
  /** Ouvre l'aperçu de profil au survol (un seul avatar = un seul arrêt). */
  preview?: boolean;
  /** Coupe l'aperçu même en mode `preview` (surface déjà imbriquée). */
  disableHoverCard?: boolean;
  onOpenProfile?: (username: string) => void;
}

const sizePixels: Record<AvatarSize, number> = {
  xs: 20,
  sm: 28,
  md: 40,
  lg: 48,
  xl: 80,
  '2xl': 112,
};

const badgePixels: Record<AvatarSize, number> = {
  xs: 10,
  sm: 12,
  md: 14,
  lg: 16,
  xl: 20,
  '2xl': 24,
};

export function UserAvatar({
  user,
  size = 'md',
  shape,
  type,
  className,
  showBadge = false,
  onClick,
  preview = false,
  disableHoverCard = false,
  onOpenProfile,
}: UserAvatarProps) {
  const name = user?.name || user?.username || 'Utilisateur';
  const logoUrl = user?.logoUrl;
  const isCertified = user?.isCertified || false;
  const pixelSize = sizePixels[size] || 40;
  const badgeSize = badgePixels[size] || 14;
  const resolvedType = type || user?.type;
  const handle = (user?.username || user?.subdomain || '').replace(/^@/, '').trim();

  const avatar = (
    <Pressable
      onClick={onClick}
      className={cn(
        'relative inline-block shrink-0 group/avatar font-sans',
        onClick && 'cursor-pointer',
        className
      )}
    >
      <SafeAvatar
        id={user?.id}
        src={logoUrl}
        name={name}
        username={user?.username || user?.subdomain}
        size={pixelSize}
        shape={shape}
        type={resolvedType}
        className="border border-border/40"
      />

      {showBadge && isCertified && (
        <div className="absolute -bottom-0.5 -right-0.5 z-raised">
          <CertifiedBadge size={badgeSize} />
        </div>
      )}
    </Pressable>
  );

  if (!preview || disableHoverCard || !handle) return avatar;

  return (
    <ProfileHoverCard user={user} username={handle} onOpenProfile={onOpenProfile}>
      {avatar}
    </ProfileHoverCard>
  );
}

'use client';

// =====================================================================
// 🧑‍🤝‍🧑 UserIdentityGroup — plusieurs visages, un seul compteur
// =====================================================================
// 📖 Trois surfaces empilaient des avatars à la main, chacune avec son
//    décalage, son anneau et sa façon d'annoncer les absents. Le groupe
//    possède la pile : les visages visibles, puis un compteur qui a du
//    sens pour un lecteur d'écran (le nom des masqués est annoncé).
//
// ⚠️ Aucun arrêt de tabulation ici : la pile est décorative dans une
//    ligne déjà cliquable, et l'aperçu reste un confort de souris.
// =====================================================================

import React from 'react';
import { cn } from '@qoe/utils/cn';
import { t } from '@lingui/core/macro';
import { SafeAvatar } from '../SafeAvatar';
import { ProfileHoverCard } from '../social/ProfileHoverCard';
import type { UserIdentityData } from './UserIdentity';

export interface UserIdentityGroupProps {
  users: UserIdentityData[];
  /** Total réel quand `users` est déjà tronqué par l'appelant. */
  totalCount?: number;
  /** Visages affichés avant le compteur. */
  max?: number;
  /** Taille d'un avatar en pixels. */
  size?: number;
  /** Affiche « +N » quand des visages sont masqués. */
  showCount?: boolean;
  /** Anneau de séparation (classe Tailwind), utile sur une photo. */
  ringClassName?: string;
  onOpenProfile?: (handle: string) => void;
  className?: string;
  avatarClassName?: string;
}

function handleOf(user: UserIdentityData): string {
  return (user.username || user.subdomain || '').replace(/^@/, '').trim();
}

function nameOf(user: UserIdentityData): string {
  return user.name?.trim() || user.username?.trim() || 'Utilisateur';
}

export function UserIdentityGroup({
  users,
  totalCount,
  max = 3,
  size = 28,
  showCount = true,
  ringClassName = 'ring-2 ring-background',
  onOpenProfile,
  className,
  avatarClassName,
}: UserIdentityGroupProps) {
  const visible = users.slice(0, max);
  const hiddenCount = Math.max(0, (totalCount ?? users.length) - visible.length);
  const hiddenNames = users.slice(max).map(nameOf).filter(Boolean);

  if (visible.length === 0) return null;

  return (
    <span className={cn('inline-flex items-center', className)}>
      <span className={cn('flex items-center', size <= 24 ? '-space-x-1.5' : '-space-x-2')}>
        {visible.map((user, index) => {
          const handle = handleOf(user);
          const avatar = (
            <SafeAvatar
              id={user.id}
              src={user.logoUrl}
              name={nameOf(user)}
              username={handle || undefined}
              type={user.type}
              size={size}
              className={cn(ringClassName, 'relative', avatarClassName)}
            />
          );

          return (
            <span
              key={user.id ?? `${handle}-${index}`}
              className="relative inline-flex shrink-0"
              style={{ zIndex: visible.length - index }}
            >
              {handle ? (
                <ProfileHoverCard
                  user={{
                    ...user,
                    id: user.id ?? undefined,
                    isCertified: Boolean(user.isCertified),
                  }}
                  username={handle}
                  onOpenProfile={onOpenProfile}
                  triggerTabIndex={-1}
                >
                  {avatar}
                </ProfileHoverCard>
              ) : (
                avatar
              )}
            </span>
          );
        })}

        {showCount && hiddenCount > 0 && (
          <span
            aria-hidden
            className={cn(
              'relative inline-flex shrink-0 items-center justify-center rounded-full bg-secondary font-medium text-secondary-foreground tabular-nums',
              ringClassName
            )}
            style={{ width: size, height: size, fontSize: Math.max(10, Math.round(size * 0.34)) }}
          >
            +{hiddenCount}
          </span>
        )}
      </span>

      {showCount && hiddenCount > 0 && (
        <span className="sr-only">
          {hiddenCount > 1
            ? t`${hiddenCount} autres personnes${hiddenNames.length > 0 ? ` : ${hiddenNames.join(', ')}` : ''}`
            : t`${hiddenCount} autre personne${hiddenNames.length > 0 ? ` : ${hiddenNames.join(', ')}` : ''}`}
        </span>
      )}
    </span>
  );
}

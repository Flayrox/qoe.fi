'use client';

import React from 'react';
import { UserIdentityGroup } from '../ui/UserIdentityGroup';
import { resolvePublicHandle, type UserIdentityData } from '../ui/UserIdentity';
import { ProfileHoverCard } from './ProfileHoverCard';
import { t } from '@lingui/core/macro';

/** Un liker est un acteur : l'identité partagée, avec un id et un badge fermes. */
export type KnownLiker = Omit<UserIdentityData, 'id' | 'isCertified'> & {
  id: string;
  isCertified?: boolean;
};

export interface KnownLikersProps {
  likers: KnownLiker[];
  totalCount?: number;
  onOpenProfile?: (username: string) => void;
  onOpenLikersList?: () => void;
  className?: string;
  variant?: 'card' | 'inline';
}

export function KnownLikers({
  likers = [],
  totalCount = 0,
  onOpenProfile,
  onOpenLikersList,
  className = '',
  variant = 'card',
}: KnownLikersProps) {
  if (!likers || likers.length === 0) return null;

  const displayedLikers = likers.slice(0, 3);
  const firstLiker = displayedLikers[0];
  const secondLiker = displayedLikers[1];
  const remainingCount =
    totalCount > displayedLikers.length ? totalCount - displayedLikers.length : 0;

  // Le handle public seul fait un lien ; un id tronqué n'est pas un profil.
  const renderLiker = (user: KnownLiker) => {
    const handle = resolvePublicHandle(user);
    const label = handle ? `@${handle}` : user.name?.trim() || t`Utilisateur`;
    const name = (
      <strong className="font-semibold text-foreground hover:underline hover:text-brand cursor-pointer">
        {label}
      </strong>
    );
    return handle ? (
      <ProfileHoverCard user={user} onOpenProfile={onOpenProfile}>
        {name}
      </ProfileHoverCard>
    ) : (
      name
    );
  };

  if (variant === 'inline') {
    return (
      <div
        onClick={onOpenLikersList}
        className={`flex items-center gap-1.5 transition-all cursor-pointer select-none text-xs text-muted-foreground font-sans ${className}`}
      >
        <UserIdentityGroup
          users={likers}
          totalCount={totalCount}
          max={3}
          size={20}
          showCount={false}
          ringClassName="ring-1 ring-background"
          onOpenProfile={onOpenProfile}
          className="shrink-0"
        />

        {/* Social Proof Text */}
        <div className="type-size-xs leading-tight text-muted-foreground truncate">
          <span>{t`Aimé par `}</span>
          {renderLiker(firstLiker)}

          {secondLiker && (
            <>
              <span> {t`et`} </span>
              {renderLiker(secondLiker)}
            </>
          )}

          {remainingCount > 0 && (
            <span>
              {' '}
              {remainingCount > 1 ? t`et ${remainingCount} autres` : t`et ${remainingCount} autre`}
            </span>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      onClick={onOpenLikersList}
      className={`flex items-center gap-2.5 py-2 px-3 my-1.5 rounded-xl bg-card/60 hover:bg-muted/40 border border-border/30 transition-all cursor-pointer select-none text-xs text-muted-foreground font-sans ${className}`}
    >
      <UserIdentityGroup
        users={likers}
        totalCount={totalCount}
        max={3}
        size={20}
        showCount={false}
        ringClassName="ring-2 ring-background"
        onOpenProfile={onOpenProfile}
        className="shrink-0"
      />

      {/* Social Proof Text */}
      <div className="flex-1 min-w-0 type-size-xs leading-tight text-foreground/90 truncate">
        <span>{t`Aimé par `}</span>
        {renderLiker(firstLiker)}

        {secondLiker && (
          <>
            <span> {t`et`} </span>
            {renderLiker(secondLiker)}
          </>
        )}

        {remainingCount > 0 && (
          <span>
            {' '}
            {remainingCount > 1
              ? t`et ${remainingCount} autres personnes que vous suivez`
              : t`et ${remainingCount} autre personne que vous suivez`}
          </span>
        )}
      </div>
    </div>
  );
}

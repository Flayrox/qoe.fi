'use client';

import React from 'react';
import Link from 'next/link';
import { Repeat2, Sparkles } from 'lucide-react';
import { Avatar, AvatarStack } from '@qoe/ui/avatar';
import { resolvePublicHandle } from '@qoe/ui/ui/UserIdentity';
import { t } from '@lingui/core/macro';
import { routes } from '@qoe/config/routes';
import { cn } from '@qoe/utils';
import type { FeedItemReason } from '@/lib/feed-types';

export interface FeedContextActor {
  id: string;
  name?: string | null;
  username?: string | null;
  subdomain?: string | null;
  logoUrl?: string | null;
  isFollowing?: boolean;
}

export interface FeedItemContextHeaderProps {
  reason?: FeedItemReason | null;
  reasonRepost?: { by: FeedContextActor; at?: string } | null;
  repostedBy?: FeedContextActor[] | null;
  why?: string | null;
  isDiscovery?: boolean;
  currentUserId?: string | null;
  onOpenProfile?: (username: string) => void;
  className?: string;
}

/** Handle réel pour un lien de profil — jamais un fragment d'id. */
function resolveProfileHandle(actor: FeedContextActor): string {
  return resolvePublicHandle(actor);
}

/** Nom affiché ; à défaut le handle public, jamais un fragment d'id. */
function resolveActorDisplayName(actor: FeedContextActor): string {
  const handle = resolveProfileHandle(actor);
  return actor.name?.trim() || (handle ? `@${handle}` : t`Utilisateur`);
}

function resolveReposters({
  repostedBy,
  reasonRepost,
  reason,
}: Pick<FeedItemContextHeaderProps, 'repostedBy' | 'reasonRepost' | 'reason'>): FeedContextActor[] {
  if (repostedBy && repostedBy.length > 0) {
    const seen = new Set<string>();
    return repostedBy.filter((actor) => {
      if (!actor?.id || seen.has(actor.id)) return false;
      seen.add(actor.id);
      return true;
    });
  }
  if (reasonRepost?.by) {
    return [reasonRepost.by];
  }
  if (reason && (reason.type === 'repost' || reason.type === 'article_repost')) {
    return [reason.by];
  }
  return [];
}

/**
 * Bandeau de contexte du graphe de contenu affiché au-dessus d'une carte du feed :
 * - qui a repartagé l'item (`reasonRepost` / `repostedBy` / `reason`)
 * - pourquoi l'item apparaît dans le feed (`why` / `isDiscovery`)
 */
export function FeedItemContextHeader({
  reason,
  reasonRepost,
  repostedBy,
  why,
  isDiscovery = false,
  currentUserId,
  onOpenProfile,
  className,
}: FeedItemContextHeaderProps) {
  const reposters = resolveReposters({ repostedBy, reasonRepost, reason });
  const whyText = why?.trim() || (isDiscovery ? t`Découverte hors de votre bulle` : '');

  if (reposters.length === 0 && !whyText) {
    return null;
  }

  const primary = reposters[0];
  const primaryHandle = primary ? resolveProfileHandle(primary) : '';
  const primaryName = primary ? resolveActorDisplayName(primary) : '';
  const isSelfRepost =
    reposters.length === 1 && Boolean(currentUserId && primary && primary.id === currentUserId);

  const handleProfileClick = (e: React.MouseEvent) => {
    if (!onOpenProfile || !primaryHandle) return;
    e.preventDefault();
    e.stopPropagation();
    onOpenProfile(primaryHandle);
  };

  return (
    <div
      data-feed-context-header
      className={cn(
        'flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3.5 pt-2.5 pb-1 sm:px-4',
        className
      )}
    >
      {reposters.length > 0 && primary && (
        <div
          data-feed-repost-context
          className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground font-sans"
        >
          <Repeat2 className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
          <AvatarStack className="shrink-0">
            {reposters.slice(0, 3).map((actor) => (
              <Avatar
                key={actor.id}
                size="xs"
                name={resolveActorDisplayName(actor)}
                src={actor.logoUrl}
                ring
              />
            ))}
          </AvatarStack>
          <span className="min-w-0 truncate">
            {isSelfRepost ? (
              t`Vous avez repartagé`
            ) : (
              <>
                {primaryHandle ? (
                  <Link
                    href={routes.feed.profile(primaryHandle)}
                    onClick={handleProfileClick}
                    className="font-medium text-foreground transition-colors hover:text-brand hover:underline"
                  >
                    {primaryName}
                  </Link>
                ) : (
                  <span className="font-medium text-foreground">{primaryName}</span>
                )}{' '}
                {reposters.length === 1
                  ? primary.isFollowing
                    ? t`que vous suivez a repartagé`
                    : t`a repartagé`
                  : reposters.length === 2
                    ? t`et 1 autre ont repartagé`
                    : t`et ${reposters.length - 1} autres ont repartagé`}
              </>
            )}
          </span>
        </div>
      )}

      {whyText && (
        <div
          data-feed-why-context
          className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground font-sans"
        >
          <Sparkles className="size-3.5 shrink-0 text-brand" aria-hidden />
          <span className="min-w-0 truncate">{whyText}</span>
        </div>
      )}
    </div>
  );
}

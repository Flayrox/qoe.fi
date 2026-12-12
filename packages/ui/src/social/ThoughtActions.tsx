'use client';

// =====================================================================
// ⚡ ThoughtActions — Barre d'actions d'une pensée (like/reply/repost/quote/share)
// =====================================================================
// Composant central du feed web, réutilisé par toutes les variantes de
// ThoughtCard (timeline, focus, parent, reply).
// - Like : coeur (rempli si liké, brand/vermillon), scale 1.3 au tap.
// - Reply : MessageSquare + compteur de réponses.
// - Repost : Popover avec « Repartager » (success/vert) ou « Citer la
//   pensée » (brand) ; l'état actif est en vert (success).
// - Share : copie l'URL `/thought/{handle}/{id}` dans le presse-papier.
// Les compteurs sont résolus avec priorité : `likesCount ?? likeCount ??
// _count.likes` (tolerant aux deux shapes Prisma/API).
// ⚠️ À PORTER EN MOBILE (RN) : remplacer framer-motion par reanimated
//    (whileTap → withTiming scale), sonner par un toast natif, et le
//    presse-papier par expo-clipboard / RN Share API.
// =====================================================================

import React from 'react';
import { motion } from 'framer-motion';
import { Heart, MessageSquare, Share2 } from 'lucide-react';
import { t } from '@lingui/core/macro';
import { cn } from '@qoe/utils/cn';
import { resolvePublicHandle } from '../ui/UserIdentity';
import { RepostPopover } from './RepostPopover';
import { ShareMenu } from './ShareMenu';
import { Button } from '../primitives/button/button';

export interface ThoughtActionsPostData {
  id: string;
  liked?: boolean;
  reposted?: boolean;
  likesCount?: number;
  repliesCount?: number;
  repostsCount?: number;
  likeCount?: number;
  replyCount?: number;
  repostCount?: number;
  _count?: {
    likes?: number;
    replies?: number;
    reposts?: number;
  };
  author?: {
    id: string;
    username?: string | null;
    subdomain?: string | null;
  };
}

export interface ThoughtActionsProps {
  post: ThoughtActionsPostData;
  variant?: 'sm' | 'md' | 'lg';
  onLike?: (e: React.MouseEvent) => void;
  onReply?: (e: React.MouseEvent) => void;
  onRepost?: (e: React.MouseEvent) => void;
  onQuote?: (e: React.MouseEvent) => void;
  onShare?: (e: React.MouseEvent) => void;
  className?: string;
}

export function ThoughtActions({
  post,
  variant = 'md',
  onLike,
  onReply,
  onRepost,
  onQuote,
  onShare,
  className,
}: ThoughtActionsProps) {
  const authorHandle = resolvePublicHandle(post.author);

  const liked = post.liked || false;
  const likesCount = post.likesCount ?? post.likeCount ?? post._count?.likes ?? 0;
  const reposted = post.reposted || false;
  const repostsCount = post.repostsCount ?? post.repostCount ?? post._count?.reposts ?? 0;
  const repliesCount = post.repliesCount ?? post.replyCount ?? post._count?.replies ?? 0;

  const handleLikeClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (onLike) onLike(e);
  };

  const handleRepostClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (onRepost) onRepost(e);
  };

  // Les deux compteurs sont toujours rendus, même à zéro : WCAG 2.5.3 impose
  // que le texte visible (« 12 », « 0 ») soit contenu dans le nom accessible.
  const likeLabel = liked
    ? likesCount === 1
      ? t`Je n'aime plus, 1 mention j'aime`
      : t`Je n'aime plus, ${likesCount} mentions j'aime`
    : likesCount === 1
      ? t`J'aime, 1 mention j'aime`
      : t`J'aime, ${likesCount} mentions j'aime`;
  const replyLabel =
    repliesCount === 1 ? t`Répondre, 1 réponse` : t`Répondre, ${repliesCount} réponses`;

  const iconSizes = {
    sm: 'w-3.5 h-3.5',
    md: 'w-4 h-4',
    lg: 'w-4 h-4 sm:w-[18px] sm:h-[18px]',
  };

  const textSizes = {
    sm: 'text-xs',
    md: 'text-xs sm:text-sm',
    lg: 'text-xs sm:text-sm font-medium',
  };

  const gapSizes = {
    sm: 'gap-4 sm:gap-6',
    md: 'gap-6 sm:gap-8',
    lg: 'gap-6 sm:gap-8',
  };

  const iconClass = iconSizes[variant];
  const textClass = textSizes[variant];

  return (
    <div
      className={cn(
        'flex items-center text-muted-foreground pt-1 select-none font-sans',
        gapSizes[variant],
        className
      )}
    >
      {/* 1. LIKE BUTTON */}
      <Button
        type="button"
        variant="link"
        onClick={handleLikeClick}
        className={cn(
          'gap-1.5 group/like',
          liked ? 'text-brand font-semibold' : 'hover:text-brand'
        )}
        title={likeLabel}
        aria-label={likeLabel}
        aria-pressed={liked}
      >
        <motion.div whileTap={{ scale: 1.3 }} transition={{ duration: 0.15 }}>
          <Heart
            className={cn(iconClass, 'transition-transform group-hover/like:scale-110')}
            fill={liked ? 'currentColor' : 'none'}
            stroke="currentColor"
          />
        </motion.div>
        <span className={textClass}>{likesCount}</span>
      </Button>

      {/* 2. REPLY BUTTON */}
      <Button
        type="button"
        variant="link"
        onClick={onReply}
        className="gap-1.5 hover:text-foreground group/reply"
        title={replyLabel}
        aria-label={replyLabel}
      >
        <MessageSquare
          className={cn(iconClass, 'transition-transform group-hover/reply:scale-110')}
        />
        <span className={textClass}>{repliesCount}</span>
      </Button>

      {/* 3. REPOST BUTTON & POPOVER */}
      <RepostPopover
        reposted={reposted}
        repostsCount={repostsCount}
        targetType="thought"
        onRepost={handleRepostClick}
        onQuote={(e) => onQuote?.(e)}
        iconClass={iconClass}
        textClass={textClass}
      />

      {/* 4. SHARE BUTTON & POPOVER */}
      <ShareMenu
        id={post.id}
        authorHandle={authorHandle}
        type="post"
        onShare={onShare}
        trigger={
          <Button
            type="button"
            variant="link"
            onClick={(e) => e.stopPropagation()}
            className="ml-auto gap-1.5 hover:text-foreground group/share sm:ml-0"
            title="Partager"
            aria-label="Partager"
          >
            <Share2 className={cn(iconClass, 'transition-transform group-hover/share:scale-110')} />
          </Button>
        }
      />
    </div>
  );
}

'use client';

import React from 'react';
import { t } from '@lingui/core/macro';
import { usePostShadow } from '@qoe/sdk';
import { ThoughtCardContainer, type ThoughtCardContainerProps } from './ThoughtCardContainer';
import { ConfirmDeleteModal } from '@qoe/ui';
import { ModerationReportModal } from './ModerationReportModal';
import { routes } from '@qoe/config/routes';
import { toast } from '@qoe/ui/toast';
import { createClient } from '@/lib/supabase/client';
import { useRouter } from 'next/navigation';
import { useThoughtOverlay } from '@/components/thought-overlay/context';
import { pinPostAction as pinPost, unpinPostAction as unpinPost } from '@qoe/sdk/actions/feed';
import { PollBlock } from './PollBlock';
import { ThreadgateBadge, type ReplyRestrictionType } from './ThreadgateBadge';
import { HiddenReplyNotice } from './HiddenReplyNotice';
import { resolvePublicHandle } from '@qoe/ui/ui/UserIdentity';

export type { ThoughtData, ThoughtVariant } from '@qoe/ui';

export interface FeedThoughtCardProps extends Omit<
  ThoughtCardContainerProps,
  'likeMutationFn' | 'repostMutationFn'
> {
  onOpenProfile?: (username: string) => void;
  onOpenPost?: (postId: string, authorUsername?: string) => void;
  onLikeToggle?: (postId: string) => void;
  onRepostToggle?: (postId: string) => void;
  onDeletePost?: (postId: string) => Promise<boolean> | void;
  onHidePost?: (postId: string) => void;
}

export function ThoughtCard({
  post,
  variant = 'timeline',
  depth = 0,
  currentUserId: propUserId,
  onOpenProfile,
  onOpenPost,
  onLikeToggle,
  onRepostToggle,
  onDeletePost,
  onHidePost,
  className,
  ...restProps
}: FeedThoughtCardProps) {
  const router = useRouter();
  const thoughtOverlay = useThoughtOverlay();
  const [currentUserId, setCurrentUserId] = React.useState<string | null>(propUserId || null);
  const [showReportModal, setShowReportModal] = React.useState<boolean>(false);
  const [confirmDeletePostId, setConfirmDeletePostId] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (propUserId) return;
    const supabase = createClient();
    supabase.auth.getUser().then(({ data }) => {
      if (data?.user) {
        setCurrentUserId(data.user.id);
      }
    });
  }, [propUserId]);

  const shadowedPost = usePostShadow(post);

  // 🪦 Tombe façon Bluesky : dès que le shadow marque la pensée comme supprimée,
  // la carte disparaît (null) sans aucune chirurgie de liste manuelle.
  if (shadowedPost.isDeleted) {
    return null;
  }

  const authorHandle = resolvePublicHandle(post.author);

  const handleOpenProfile = (username: string) => {
    if (onOpenProfile) {
      onOpenProfile(username);
    } else {
      // Navigation client : la page de profil se rend sans recharger l'app.
      router.push(routes.feed.profile(username));
    }
  };

  const handleOpenPost = (postId: string, author?: string) => {
    if (variant === 'focus') return;
    // `undefined` est un contrat valide : l'overlay ouvre par id, et le
    // consommateur n'a simplement pas de route de profil à fabriquer.
    const handle = author || authorHandle || undefined;
    if (onOpenPost) {
      onOpenPost(postId, handle);
    } else {
      // Cartes sans callback (résultats de recherche) : la surcouche prend
      // le relais au lieu de laisser le clic sans effet.
      thoughtOverlay?.openThought(postId, handle);
    }
  };

  const handlePinToggle = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      if (post.isPinned) {
        const res = await unpinPost(post.id);
        if (res.ok) toast.success(t`Pensée désépinglée du profil.`);
      } else {
        const res = await pinPost(post.id);
        if (res.ok) toast.success(t`Pensée épinglée sur le profil.`);
      }
    } catch {
      toast.error(t`Erreur lors de la modification de l'état épinglé.`);
    }
  };

  const handleLikeToggleOverride = onLikeToggle ? (id: string) => onLikeToggle(id) : undefined;
  const handleRepostToggleOverride = onRepostToggle
    ? (id: string) => onRepostToggle(id)
    : undefined;

  const handleReplyClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (restProps.onReplyClick) {
      restProps.onReplyClick(e);
    } else if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('open-composer', { detail: { replyToThought: post } }));
    }
  };

  const handleDeleteClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setConfirmDeletePostId(shadowedPost.id);
  };

  const handleShowLessClick = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      const res = await fetch('/api/feed/show-less', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ thoughtId: shadowedPost.id }),
      });
      if (res.ok) {
        toast.success(t`Tu verras moins de contenu comme ça.`);
        onHidePost?.(shadowedPost.id);
      } else {
        toast.error(t`Erreur lors de la sauvegarde de ta préférence.`);
      }
    } catch {
      toast.error(t`Erreur réseau.`);
    }
  };

  const pollSlot = shadowedPost.poll ? <PollBlock poll={shadowedPost.poll} /> : null;
  const threadgateBadge =
    shadowedPost.replyRestriction && shadowedPost.replyRestriction !== 'everyone' ? (
      <ThreadgateBadge restriction={shadowedPost.replyRestriction as ReplyRestrictionType} />
    ) : null;

  const isHidden = shadowedPost.isHiddenByAuthor === true;
  const isParentAuthor =
    !shadowedPost.parentUnavailable && currentUserId === shadowedPost.parent?.author.id;

  const cardElement = (
    <ThoughtCardContainer
      post={shadowedPost}
      variant={variant}
      depth={depth}
      currentUserId={currentUserId}
      pollSlot={pollSlot}
      threadgateBadge={threadgateBadge}
      onOpenProfile={handleOpenProfile}
      onOpenPost={handleOpenPost}
      onReplyClick={handleReplyClick}
      onPinToggle={handlePinToggle}
      onReportClick={() => setShowReportModal(true)}
      onDeleteClick={onDeletePost ? handleDeleteClick : undefined}
      onShowLessClick={onHidePost ? handleShowLessClick : undefined}
      onLikeToggleOverride={handleLikeToggleOverride}
      onRepostToggleOverride={handleRepostToggleOverride}
      className={className}
      {...restProps}
    />
  );

  return (
    <>
      {isHidden ? (
        <HiddenReplyNotice
          replyId={shadowedPost.id}
          isHiddenByAuthor={true}
          isParentAuthor={isParentAuthor}
        >
          {cardElement}
        </HiddenReplyNotice>
      ) : (
        cardElement
      )}

      <ModerationReportModal
        isOpen={showReportModal}
        onClose={() => setShowReportModal(false)}
        targetId={shadowedPost.id}
        targetType="thought"
      />

      <ConfirmDeleteModal
        isOpen={confirmDeletePostId === shadowedPost.id}
        onClose={() => setConfirmDeletePostId(null)}
        onConfirm={() => {
          if (confirmDeletePostId) return onDeletePost?.(confirmDeletePostId);
        }}
      />
    </>
  );
}

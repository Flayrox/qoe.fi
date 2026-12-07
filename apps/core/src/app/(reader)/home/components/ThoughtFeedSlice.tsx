'use client';

// =====================================================================
// 🧵 ThoughtFeedSlice — Rendu d'un élément du feed (slice de conversation)
// =====================================================================
// Prend un `FeedItem` (contrat de lecture du feed) et le rend en 4 cas :
//   1. Post isolé (pas de parent/root) → ThoughtCard simple.
//   2. Fil multi-posts : Root → [séparateur pointillé si fil incomplet] →
//      Parent → Target (la réponse), reliés par des connecteurs verticaux
//      de 2px dans la colonne avatar.
// Le séparateur pointillé « Afficher la suite du fil (N messages de plus) »
// s'affiche quand `isIncompleteThread` (réponses intermédiaires masquées).
// ⚠️ C'EST LE COMPOSANT QUE LE MOBILE DOIT PORTER pour corriger le gap
//    feed (voir docs/API_CONTRACT.md §8 #1) : le mobile reçoit des
//    FeedSlice mais rend actuellement des ThoughtData plats.
// =====================================================================

import React from 'react';
import { t } from '@lingui/core/macro';
import { MessageSquare } from 'lucide-react';
import { Pressable } from '@qoe/ui';
import { ThoughtCard } from '@/components/social/ThoughtCard';
import type { FeedItem } from '@/lib/feed-types';

export interface ThoughtFeedSliceProps {
  item: FeedItem;
  currentUserId?: string | null;
  onOpenPost?: (postId: string) => void;
  onOpenProfile?: (userId: string) => void;
  onOpenArticle?: (article: { id: string; slug: string; title: string }) => void;
  onOpenMedia?: (url: string) => void;
  onLikeToggle?: (postId: string) => void;
  onRepostToggle?: (postId: string) => void;
  onPinToggle?: (e: React.MouseEvent) => void;
  onDeletePost?: (postId: string) => Promise<boolean> | void;
  onHidePost?: (postId: string) => void;
}

export function ThoughtFeedSlice({
  item,
  currentUserId,
  onOpenPost,
  onOpenProfile,
  onOpenArticle,
  onOpenMedia,
  onLikeToggle,
  onRepostToggle,
  onPinToggle,
  onDeletePost,
  onHidePost,
}: ThoughtFeedSliceProps) {
  const {
    post: targetPost,
    reply,
    reason,
    why,
    isIncompleteThread,
    hiddenIntermediateCount,
  } = item;
  const rootPost = reply?.root ?? null;
  const parentPost = reply?.parent ?? null;
  // Le contexte article fait partie du contrat de réponse : on le consomme
  // tel quel au lieu de le rechercher dans le post brut.
  const targetWithContext = {
    ...targetPost,
    rootArticle: reply?.article ?? targetPost.rootArticle,
    why: why ?? targetPost.why,
  };

  const handleOpenRootThread = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const targetId = rootPost?.id || parentPost?.id || targetPost.id;
    if (onOpenPost) {
      onOpenPost(targetId);
    }
  };

  // Case 1: Standalone post (no parent or root)
  if (!parentPost && !rootPost) {
    return (
      <ThoughtCard
        post={targetWithContext}
        reason={reason}
        variant="timeline"
        currentUserId={currentUserId}
        onOpenPost={onOpenPost}
        onOpenProfile={onOpenProfile}
        onOpenArticle={onOpenArticle}
        onOpenMedia={onOpenMedia}
        onLikeToggle={onLikeToggle}
        onRepostToggle={onRepostToggle}
        onPinToggle={onPinToggle}
        onDeletePost={onDeletePost}
        onHidePost={onHidePost}
      />
    );
  }

  // Case 2: Multi-post Feed Slice (Root -> [Dotted Divider] -> Parent -> Target)
  return (
    <div className="border-b border-border/40 font-sans">
      {/* 1. Root Post (if distinct from parent) */}
      {rootPost && (
        <ThoughtCard
          post={rootPost}
          variant="timeline"
          isThreadParent={true}
          currentUserId={currentUserId}
          onOpenPost={onOpenPost}
          onOpenProfile={onOpenProfile}
          onOpenArticle={onOpenArticle}
          onOpenMedia={onOpenMedia}
          onLikeToggle={onLikeToggle}
          onRepostToggle={onRepostToggle}
          onPinToggle={onPinToggle}
          onDeletePost={onDeletePost}
          onHidePost={onHidePost}
          className="border-none"
        />
      )}

      {/* 2. Dotted Thread Divider for Incomplete Threads */}
      {isIncompleteThread && (
        <Pressable
          onClick={handleOpenRootThread}
          className="flex items-center gap-3 px-3.5 sm:px-4 py-1 hover:bg-muted/30 cursor-pointer transition-colors"
        >
          <div className="flex flex-col items-center shrink-0 w-10">
            <div className="w-[2px] border-l-2 border-dashed border-border/80 h-7" />
          </div>
          <div className="flex items-center gap-1.5 text-xs font-semibold text-brand hover:underline py-1">
            <MessageSquare className="w-3.5 h-3.5" />
            <span>
              {hiddenIntermediateCount && hiddenIntermediateCount > 1
                ? t`Afficher la suite du fil (${hiddenIntermediateCount} messages de plus)`
                : t`Afficher la suite du fil (1 message de plus)`}
            </span>
          </div>
        </Pressable>
      )}

      {/* 3. Immediate Parent Post */}
      {parentPost && (
        <ThoughtCard
          post={parentPost}
          variant="timeline"
          isThreadChild={Boolean(rootPost)}
          isThreadParent={true}
          currentUserId={currentUserId}
          onOpenPost={onOpenPost}
          onOpenProfile={onOpenProfile}
          onOpenArticle={onOpenArticle}
          onOpenMedia={onOpenMedia}
          onLikeToggle={onLikeToggle}
          onRepostToggle={onRepostToggle}
          onPinToggle={onPinToggle}
          onDeletePost={onDeletePost}
          onHidePost={onHidePost}
          className="border-none"
        />
      )}

      {/* 4. Target Post (Reply) */}
      <ThoughtCard
        post={targetWithContext}
        reason={reason}
        variant="timeline"
        isThreadChild={Boolean(parentPost || rootPost)}
        isThreadLastChild={true}
        currentUserId={currentUserId}
        onOpenPost={onOpenPost}
        onOpenProfile={onOpenProfile}
        onOpenArticle={onOpenArticle}
        onOpenMedia={onOpenMedia}
        onLikeToggle={onLikeToggle}
        onRepostToggle={onRepostToggle}
        onPinToggle={onPinToggle}
        onDeletePost={onDeletePost}
        onHidePost={onHidePost}
        className="border-none"
      />
    </div>
  );
}

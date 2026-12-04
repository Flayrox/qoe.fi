'use client';

import React, { useState } from 'react';
import { CornerDownRight, MessageSquare } from 'lucide-react';
import { t } from '@lingui/core/macro';
import { Button } from '@qoe/ui/button';
import { Skeleton } from '@qoe/ui/skeleton';
import { ThoughtThreadItem } from './ThoughtThreadItem';
import { ThoughtThreadTombstone } from './ThoughtThreadTombstone';
import { useThoughtThreadContext, type OptimisticThought } from './ThoughtThreadContext';

export interface ThoughtThreadListProps {
  children?: (item: OptimisticThought) => React.ReactNode;
}

export function ThoughtThreadList({ children }: ThoughtThreadListProps) {
  const { post, loading, repliesHasMore, repliesLoadingMore, loadMoreReplies } =
    useThoughtThreadContext();
  const [showAllReplies, setShowAllReplies] = useState<boolean>(false);

  if (loading) {
    return (
      <div className="py-6 space-y-4">
        {[1, 2, 3].map((i) => (
          <div key={i} className="flex gap-3">
            <Skeleton shape="square" className="w-8 h-8 shrink-0" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-3 w-1/4" />
              <Skeleton className="h-3 w-3/4" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (!post || !post.replies || post.replies.length === 0) {
    return (
      <div className="py-8 text-center text-xs text-muted-foreground font-sans">
        {t`Soyez le premier à exprimer une réponse.`}
      </div>
    );
  }

  const INITIAL_VISIBLE_COUNT = 5;
  const visibleReplies = showAllReplies
    ? post.replies
    : post.replies.slice(0, INITIAL_VISIBLE_COUNT);
  const remainingCount = post.replies.length - INITIAL_VISIBLE_COUNT;

  return (
    <div className="divide-y divide-border/20 pt-2 font-sans">
      {visibleReplies.map((reply) => {
        if (children) return children(reply);

        if (reply.isDeleted) {
          return <ThoughtThreadTombstone key={reply.id} />;
        }

        return <ThoughtThreadItem key={reply.id} reply={reply} />;
      })}

      {!showAllReplies && remainingCount > 0 && (
        <div className="py-3 px-1">
          <Button
            variant="ghost"
            size="sm"
            block
            onClick={() => setShowAllReplies(true)}
            className="gap-2 rounded-xl border border-border/40 bg-card/60 px-3 py-2 font-semibold! text-brand shadow-2xs transition-all hover:bg-muted/40 h-auto! [font-size:inherit]! leading-[inherit]! whitespace-normal! justify-normal "
          >
            <MessageSquare />
            <span>
              {remainingCount > 1
                ? t`Afficher ${remainingCount} autres réponses`
                : t`Afficher ${remainingCount} autre réponse`}
            </span>
          </Button>
        </div>
      )}

      {/* Le fil est paginé côté serveur (L42) : au-delà de la page chargée, on
          demande explicitement la suite au lieu de laisser croire le fil fini. */}
      {repliesHasMore && (
        <div className="py-3 px-1">
          <Button
            variant="ghost"
            size="sm"
            block
            onClick={loadMoreReplies}
            loading={repliesLoadingMore}
            className="gap-2 rounded-xl border border-border/40 bg-card/60 px-3 py-2 font-semibold! text-brand shadow-2xs transition-all hover:bg-muted/40 h-auto! [font-size:inherit]! leading-[inherit]! whitespace-normal! justify-normal "
          >
            {!repliesLoadingMore && <CornerDownRight />}
            <span>
              {repliesLoadingMore ? t`Chargement de la suite…` : t`Charger la suite du fil`}
            </span>
          </Button>
        </div>
      )}
    </div>
  );
}

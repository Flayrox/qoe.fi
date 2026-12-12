'use client';

import React from 'react';
import { X } from 'lucide-react';
import { t } from '@lingui/core/macro';
import { Button } from '@qoe/ui/button';
import { Tooltip } from '@qoe/ui/tooltip';
import { AuthorAvatar } from '@qoe/ui/ui/AuthorAvatar';
import { UserIdentity } from '@qoe/ui/ui/UserIdentity';
import type { ThoughtData } from '@/components/social/ThoughtCard';

interface ReplyContextHeaderProps {
  replyToThought: ThoughtData;
  onCancel: () => void;
}

export function ReplyContextHeader({ replyToThought, onCancel }: ReplyContextHeaderProps) {
  return (
    <div className="flex flex-col gap-0 mb-2 font-sans">
      <div className="flex items-start gap-3 relative">
        <div className="flex flex-col items-center shrink-0">
          <AuthorAvatar user={replyToThought.author} size="sm" showBadge={false} />
          <div className="w-[2px] bg-border/50 flex-1 my-1 rounded-full min-h-[28px]" />
        </div>

        <div className="flex-1 min-w-0 pb-2 space-y-1">
          <div className="flex items-center justify-between">
            <div className="flex min-w-0 items-center gap-1.5 text-xs">
              <UserIdentity
                user={replyToThought.author}
                size="sm"
                avatar="none"
                handle="inline"
                interactive="preview"
                fallbackName={t`Auteur`}
              />
            </div>
            <Tooltip content={t`Annuler la réponse`}>
              <Button
                size="xs"
                variant="ghost"
                shape="icon"
                onClick={onCancel}
                className="rounded-full hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                aria-label={t`Annuler la réponse`}
              >
                <X className="w-3.5 h-3.5" />
              </Button>
            </Tooltip>
          </div>

          <p className="text-xs text-foreground/90 leading-relaxed font-sans line-clamp-3">
            {replyToThought.content}
          </p>

          <div className="type-size-xs text-muted-foreground pt-1">
            {t`En réponse à`}{' '}
            <span className="text-brand font-medium">
              {[
                replyToThought.author?.username || replyToThought.author?.subdomain || 'auteur',
                replyToThought.parent?.author?.username || replyToThought.parent?.author?.subdomain,
              ]
                .filter(Boolean)
                .filter((val, idx, arr) => arr.indexOf(val) === idx)
                .map((handle) => `@${handle}`)
                .join(', ')}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

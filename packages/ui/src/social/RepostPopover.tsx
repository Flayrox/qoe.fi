'use client';

import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Repeat, Quote } from 'lucide-react';
import { cn } from '@qoe/utils/cn';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover';
import { t } from '@lingui/core/macro';
import { Button } from '../primitives/button/button';

export interface RepostPopoverProps {
  reposted: boolean;
  repostsCount: number;
  targetType: 'thought' | 'article';
  onRepost: (e: React.MouseEvent) => void | Promise<void> | unknown;
  onQuote: (e: React.MouseEvent) => void | unknown;
  disabled?: boolean;
  triggerClass?: string;
  iconClass?: string;
  textClass?: string;
  showZeroCount?: boolean;
}

export function RepostPopover({
  reposted,
  repostsCount,
  targetType,
  onRepost,
  onQuote,
  disabled = false,
  triggerClass,
  iconClass = 'w-4 h-4',
  textClass = 'text-xs',
  showZeroCount,
}: RepostPopoverProps) {
  const [open, setOpen] = useState(false);

  const shouldShowCount =
    showZeroCount !== undefined
      ? showZeroCount || repostsCount > 0
      : targetType === 'thought' || repostsCount > 0;

  const handleRepost = async (e: React.MouseEvent) => {
    e.stopPropagation();
    setOpen(false);
    await onRepost(e);
  };

  const handleQuote = (e: React.MouseEvent) => {
    e.stopPropagation();
    setOpen(false);
    onQuote(e);
  };

  const titleText =
    targetType === 'article' ? t`Repartager ou citer l'article` : t`Repartager ou citer`;

  // Même règle que pour les autres compteurs : le nombre affiché fait partie
  // du nom accessible (WCAG 2.5.3), sinon « 0 » n'est jamais annoncé.
  const repostLabel = shouldShowCount
    ? repostsCount === 1
      ? t`Repartager, 1 repartage`
      : t`Repartager, ${repostsCount} repartages`
    : t`Repartager`;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="link"
            disabled={disabled}
            onClick={(e) => {
              e.stopPropagation();
            }}
            className={cn(
              'gap-1.5 group/repost',
              reposted ? 'text-success-text font-semibold' : 'hover:text-success-text',
              disabled && 'cursor-not-allowed opacity-50',
              triggerClass
            )}
            title={titleText}
            aria-label={repostLabel}
            aria-pressed={reposted}
          >
            <motion.div whileTap={{ scale: 1.25 }} transition={{ duration: 0.15 }}>
              <Repeat
                className={cn(iconClass, 'transition-transform group-hover/repost:scale-110')}
              />
            </motion.div>
            {shouldShowCount && <span className={textClass}>{repostsCount}</span>}
          </Button>
        }
      />
      <PopoverContent
        align="start"
        className="w-48 p-1.5 bg-popover/95 backdrop-blur-xl border border-border/40 shadow-2xl rounded-xl font-sans z-modal"
        onClick={(e: React.MouseEvent) => e.stopPropagation()}
      >
        <Button
          type="button"
          variant="link"
          block
          onClick={handleRepost}
          className="justify-start gap-2 rounded-lg px-3 py-2 text-xs font-medium text-foreground hover:bg-muted"
        >
          <Repeat className="size-3.5 text-success-text" />
          <span>{reposted ? t`Annuler le repartage` : t`Repartager`}</span>
        </Button>

        <Button
          type="button"
          variant="link"
          block
          onClick={handleQuote}
          className="justify-start gap-2 rounded-lg px-3 py-2 text-xs font-medium text-foreground hover:bg-muted"
        >
          <Quote className="size-3.5 text-brand" />
          <span>{targetType === 'article' ? t`Citer l'article` : t`Citer la pensée`}</span>
        </Button>
      </PopoverContent>
    </Popover>
  );
}

'use client';

import React from 'react';
import { cn } from '@qoe/utils/cn';
import { TextParser } from '../ui/TextParser';
import { SafeImage } from '../SafeImage';
import { Button } from '../primitives/button/button';
import { t } from '@lingui/core/macro';

export interface ThoughtBodyProps {
  content?: string | null;
  imageUrl?: string | null;
  attachments?: Array<{ url: string; type?: string; altText?: string | null }> | null;
  triggerWarning?: string | null;
  isFocus?: boolean;
  onOpenMedia?: (url: string) => void;
  className?: string;
  blockedUsernames?: string[] | Set<string>;
}

const getImages = (
  imageUrl: string | null | undefined,
  attachments?: Array<{ url: string; type?: string; altText?: string | null }> | null
): Array<{ url: string; type: string; altText: string | null }> => {
  if (attachments && attachments.length > 0) {
    return attachments.map((a) => ({
      url: a.url,
      type: a.type || 'IMAGE',
      altText: a.altText || null,
    }));
  }
  if (!imageUrl) return [];
  if (imageUrl.startsWith('[')) {
    try {
      const parsed: string[] = JSON.parse(imageUrl);
      return parsed.map((url) => ({ url, type: 'IMAGE', altText: null }));
    } catch {
      return [{ url: imageUrl, type: 'IMAGE', altText: null }];
    }
  }
  return [{ url: imageUrl, type: 'IMAGE', altText: null }];
};

const cleanThoughtContent = (text: string | null | undefined): string => {
  if (!text) return '';
  return text.trim();
};

export function ThoughtBody({
  content,
  imageUrl,
  attachments,
  triggerWarning,
  isFocus = false,
  onOpenMedia,
  className,
  blockedUsernames,
}: ThoughtBodyProps) {
  const [isRevealed, setIsRevealed] = React.useState<boolean>(false);

  const cleanedText = cleanThoughtContent(content || '');
  const items = getImages(imageUrl, attachments);
  const hasWarning = !!triggerWarning && !isRevealed;

  if (!cleanedText && items.length === 0) return null;

  return (
    <div className={cn('relative space-y-2 font-sans', className)}>
      <div
        className={cn(
          'transition-all duration-300',
          hasWarning && 'blur-md pointer-events-none select-none'
        )}
      >
        {cleanedText && (
          <div
            className={cn(
              'text-foreground/90 leading-relaxed font-sans pt-0.5',
              isFocus ? 'text-sm sm:text-base py-0.5 font-normal' : 'text-xs sm:text-sm'
            )}
          >
            <TextParser content={cleanedText} blockedUsernames={blockedUsernames} />
          </div>
        )}

        {items.length > 0 && (
          <div className="overflow-hidden cursor-pointer mt-2">
            <ImageGrid items={items} onOpenMedia={onOpenMedia} />
          </div>
        )}
      </div>

      {hasWarning && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-card/80 backdrop-blur-md transition-all duration-300 p-4 rounded-xl border border-border/40 z-sticky">
          <span className="type-size-micro uppercase tracking-wider text-highlight mb-1.5 font-bold">
            Avertissement de contenu
          </span>
          <p className="text-xs font-medium text-foreground text-center max-w-[280px] mb-3 leading-snug">
            {triggerWarning}
          </p>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setIsRevealed(true);
            }}
            className="rounded-lg bg-primary px-3 py-1.5 type-size-micro font-bold uppercase tracking-wider text-primary-foreground shadow-xs hover:bg-primary/90 hover:text-primary-foreground"
          >
            Afficher
          </Button>
        </div>
      )}
    </div>
  );
}

function ImageGrid({
  items,
  onOpenMedia,
}: {
  items: Array<{ url: string; type: string; altText: string | null }>;
  onOpenMedia?: (url: string) => void;
}) {
  const [activeAlt, setActiveAlt] = React.useState<string | null>(null);

  if (items.length === 0) return null;

  const gridColsClass =
    items.length === 1
      ? 'grid-cols-1'
      : items.length === 2
        ? 'grid-cols-2'
        : items.length === 3
          ? 'grid-cols-2'
          : 'grid-cols-2';

  return (
    <div className="space-y-1">
      {activeAlt && (
        <div className="p-2.5 bg-card/95 backdrop-blur-md border border-border text-xs text-foreground rounded-lg flex items-start justify-between gap-2">
          <p className="text-xs text-muted-foreground">
            <strong className="text-foreground">ALT :</strong> {activeAlt}
          </p>
          <Button
            type="button"
            variant="link"
            onClick={() => setActiveAlt(null)}
            className="text-xs font-bold text-muted-foreground hover:text-foreground"
          >
            ✕
          </Button>
        </div>
      )}

      <div className={cn('grid gap-1.5 overflow-hidden rounded-xl', gridColsClass)}>
        {items.map((item, idx) => (
          <div
            key={item.url + idx}
            className="relative overflow-hidden bg-card border border-border/40 shadow-2xs rounded-xl group/img aspect-video"
          >
            {onOpenMedia && (
              <Button
                type="button"
                variant="link"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onOpenMedia(item.url);
                }}
                className="absolute inset-0 z-raised rounded-xl p-0"
                aria-label={item.altText || t`Ouvrir l'image`}
              />
            )}
            <SafeImage
              src={item.url}
              alt={item.altText || ''}
              fill
              sizes="(max-width: 640px) 50vw, 320px"
              className="object-cover transition-transform duration-500 group-hover/img:scale-[1.02]"
            />
            {item.altText && (
              <Button
                type="button"
                variant="link"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setActiveAlt(activeAlt === item.altText ? null : item.altText);
                }}
                className="absolute bottom-2 left-2 z-raised rounded border border-background/20 bg-foreground/80 px-1.5 py-0.5 type-size-micro font-bold text-background backdrop-blur-xs hover:bg-foreground hover:text-background"
              >
                ALT
              </Button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

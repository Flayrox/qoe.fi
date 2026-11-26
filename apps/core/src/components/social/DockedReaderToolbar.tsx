'use client';

import React from 'react';
import { Bookmark, BookMarked, Share2, Check, MoreHorizontal, Share } from 'lucide-react';
import { cn } from '@qoe/utils';
import { t } from '@lingui/core/macro';
import { TextToSpeechPlayer, ReadingSettingsSheet } from '@qoe/ui/reader';
import { Popover, PopoverContent, PopoverTrigger, useFeatureAnnouncement } from '@qoe/ui';
import { Button } from '@qoe/ui/button';
import { Tooltip } from '@qoe/ui/tooltip';
import { useFlag } from '@qoe/flags';
import { usePlus } from '@/lib/use-plus';
import { useReaderToolbar } from './ReaderToolbarContext';

export interface DockedReaderToolbarProps {
  articleTitle: string;
  className?: string;
}

export function DockedReaderToolbar({ articleTitle, className = '' }: DockedReaderToolbarProps) {
  const toolbar = useReaderToolbar();
  const isTtsEnabled = useFlag('reader-tts-playback');
  // Gate Plus (fiche P1) : null = chargement (neutre, pas de flash d'upsell).
  const plus = usePlus();
  const locked = plus === false;
  const featureAnnouncement = useFeatureAnnouncement();
  const upsell = () => featureAnnouncement.open('audio-tts');

  if (!toolbar) return null;

  const { bookmarked, toggleBookmark, copied, handleShare } = toolbar;

  return (
    <div className={cn('flex items-center gap-1.5 pointer-events-auto select-none', className)}>
      {/* 🖥️ DESKTOP : Exactement le même ordre et placement que la ligne d'auteur (Signet -> Partager -> Écouter -> Aa) */}
      <div className="hidden md:flex items-center gap-2">
        {/* 1. Signet */}
        <Tooltip
          content={bookmarked ? t`Supprimer des signets` : t`Mettre en signet`}
          placement="bottom"
        >
          <Button
            variant="ghost"
            shape="icon"
            onClick={toggleBookmark}
            className="rounded-full p-2 text-muted-foreground hover:bg-muted/60 hover:text-foreground h-auto! [font-size:inherit]! leading-[inherit]! [font-weight:inherit]! whitespace-normal! justify-normal inline-block "
            aria-label={bookmarked ? t`Supprimer des signets` : t`Mettre en signet`}
          >
            {bookmarked ? (
              <BookMarked className="w-4! h-4! fill-current text-primary" />
            ) : (
              <Bookmark className="w-4! h-4!" />
            )}
          </Button>
        </Tooltip>

        {/* 2. Partager */}
        <Tooltip content={copied ? t`Lien copié !` : t`Partager l'article`} placement="bottom">
          <Button
            variant="ghost"
            shape="icon"
            onClick={handleShare}
            className="rounded-full p-2 text-muted-foreground hover:bg-muted/60 hover:text-foreground h-auto! [font-size:inherit]! leading-[inherit]! [font-weight:inherit]! whitespace-normal! justify-normal inline-block "
            aria-label={copied ? t`Lien copié !` : t`Partager l'article`}
          >
            {copied ? (
              <Check className="w-4! h-4! text-success-text" />
            ) : (
              <Share2 className="w-4! h-4!" />
            )}
          </Button>
        </Tooltip>

        {/* 3. Écouter (TTS, Plus — verrouillé sinon, upsell informatif) */}
        {isTtsEnabled && (
          <TextToSpeechPlayer
            articleTitle={articleTitle}
            articleContentSelector="#article-content"
            locked={locked}
            onLockedClick={upsell}
          />
        )}

        {/* 4. Typographie & Accessibilité (papiers premium cadenassés sans Plus) */}
        <ReadingSettingsSheet
          plusThemesLocked={locked}
          onLockedThemeClick={() => featureAnnouncement.open('reading-papers')}
        />
      </div>

      {/* 📱 MOBILE (< md) : TTS direct + Menu 3 petits points Popover */}
      <div className="flex md:hidden items-center gap-1">
        {/* TTS direct compact — même verrou Plus que la version desktop :
            sans `locked`, le mobile ouvrait la lecture audio sans upsell. */}
        {isTtsEnabled && (
          <TextToSpeechPlayer
            articleTitle={articleTitle}
            articleContentSelector="#article-content"
            locked={locked}
            onLockedClick={upsell}
          />
        )}

        {/* Menu 3 petits points pour les options supplémentaires */}
        <Popover>
          <PopoverTrigger
            type="button"
            className="w-8 h-8 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground bg-background/80 hover:bg-muted border border-border/20 shadow-xs backdrop-blur-sm transition-all cursor-pointer"
            title={t`Plus d'options de lecture`}
          >
            <MoreHorizontal className="w-4 h-4" />
          </PopoverTrigger>

          <PopoverContent
            align="end"
            sideOffset={8}
            className="w-56 p-2 rounded-2xl bg-popover/95 backdrop-blur-xl border border-border/40 shadow-2xl space-y-1 text-xs"
          >
            <Button
              variant="ghost"
              block
              onClick={toggleBookmark}
              className="w-full! items-center gap-2.5 rounded-xl px-2.5 py-2 text-left font-medium! text-foreground hover:bg-muted/60 h-auto! [font-size:inherit]! leading-[inherit]! whitespace-normal! justify-normal "
            >
              {bookmarked ? (
                <BookMarked className="w-4! h-4! fill-primary text-primary" />
              ) : (
                <Bookmark className="w-4! h-4! text-muted-foreground" />
              )}
              <span>{bookmarked ? t`Supprimer des signets` : t`Mettre en signet`}</span>
            </Button>

            <Button
              variant="ghost"
              block
              onClick={handleShare}
              className="w-full! items-center gap-2.5 rounded-xl px-2.5 py-2 text-left font-medium! text-foreground hover:bg-muted/60 h-auto! [font-size:inherit]! leading-[inherit]! whitespace-normal! justify-normal "
            >
              {copied ? (
                <Check className="w-4! h-4! text-success-text" />
              ) : (
                <Share className="w-4! h-4! text-muted-foreground" />
              )}
              <span>{copied ? t`Lien copié !` : t`Partager l'article`}</span>
            </Button>

            <div className="pt-1 border-t border-border/25">
              <ReadingSettingsSheet className="w-full justify-start h-9 px-2.5 text-xs bg-muted/40 hover:bg-muted/80 border-border/30" />
            </div>
          </PopoverContent>
        </Popover>
      </div>
    </div>
  );
}

'use client';

import React from 'react';
import { Bookmark, BookMarked, Share2, Check, MoreHorizontal, Share } from 'lucide-react';
import { cn } from '@qoe/utils';
import { t } from '@lingui/core/macro';
import { TextToSpeechPlayer, ReadingSettingsSheet } from '@qoe/ui/reader';
import { Popover, PopoverContent, PopoverTrigger, useFeatureAnnouncement } from '@qoe/ui';
import { Button } from '@qoe/ui/button';
import { IconButton } from '@qoe/ui/icon-button';
import { SaveButton } from '@qoe/ui/save-button';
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
          <IconButton
            label={bookmarked ? t`Supprimer des signets` : t`Mettre en signet`}
            tooltip={false}
            variant="ghost"
            size="md"
            iconSize="md"
            onClick={toggleBookmark}
            className="rounded-full text-muted-foreground hover:bg-muted/60 hover:text-foreground"
          >
            {bookmarked ? <BookMarked className="fill-current text-primary" /> : <Bookmark />}
          </IconButton>
        </Tooltip>

        {/* 2. Partager */}
        <Tooltip content={copied ? t`Lien copié !` : t`Partager l'article`} placement="bottom">
          <IconButton
            label={copied ? t`Lien copié !` : t`Partager l'article`}
            tooltip={false}
            variant="ghost"
            size="md"
            iconSize="md"
            onClick={handleShare}
            className="rounded-full text-muted-foreground hover:bg-muted/60 hover:text-foreground"
          >
            {copied ? <Check className="text-success-text" /> : <Share2 />}
          </IconButton>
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
            render={
              <Button
                variant="outline"
                shape="icon"
                size="md"
                iconSize="md"
                aria-label={t`Plus d'options de lecture`}
                title={t`Plus d'options de lecture`}
                className="rounded-full border-border/20 bg-background/80 text-muted-foreground shadow-xs backdrop-blur-sm hover:bg-muted hover:text-foreground"
              >
                <MoreHorizontal />
              </Button>
            }
          ></PopoverTrigger>

          <PopoverContent
            align="end"
            sideOffset={8}
            className="w-56 p-2 rounded-2xl bg-popover/95 backdrop-blur-xl border border-border/40 shadow-2xl space-y-1 text-xs"
          >
            <SaveButton
              saved={bookmarked}
              onSavedChange={() => toggleBookmark()}
              label={t`Mettre en signet`}
              savedLabel={t`Supprimer des signets`}
              variant="ghost"
              tone="neutral"
              size="sm"
              className="w-full justify-start gap-2.5 rounded-xl px-2.5 py-2 font-medium text-foreground hover:bg-muted/60"
            />

            <Button
              variant="link"
              block
              iconSize="md"
              onClick={handleShare}
              className="gap-2.5 rounded-xl px-2.5 py-2 text-left font-medium text-foreground hover:bg-muted/60"
            >
              {copied ? (
                <Check className="text-success-text" />
              ) : (
                <Share className="text-muted-foreground" />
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

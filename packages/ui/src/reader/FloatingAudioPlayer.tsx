'use client';

import React from 'react';
import { t } from '@lingui/core/macro';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  X,
  Gauge,
  RotateCcw,
  RotateCw,
  Compass,
} from 'lucide-react';
import { useTextToSpeech } from './TextToSpeechContext';
import { useReadingPreferences } from './ReadingPreferencesContext';
import { Button } from '../primitives/button/button';
import { IconButton } from '../primitives/icon-button/icon-button';

function formatTime(seconds: number): string {
  const m = Math.floor(Math.max(0, seconds) / 60);
  const s = Math.floor(Math.max(0, seconds) % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

export function FloatingAudioPlayer() {
  const tts = useTextToSpeech();
  const { preferences } = useReadingPreferences();

  if (!tts || !tts.isOpen) return null;

  const {
    isPlaying,
    currentParagraphIndex,
    paragraphs,
    playbackRate,
    elapsedSeconds,
    remainingSeconds,
    progressPercent,
    userScrolledAway,
    articleTitle,
    togglePlayPause,
    prevParagraph,
    nextParagraph,
    skipSeconds,
    jumpToParagraph,
    cycleSpeed,
    resumeAutoScroll,
    closePlayer,
  } = tts;

  const currentIdx = currentParagraphIndex !== null ? currentParagraphIndex : 0;
  const totalParas = Math.max(1, paragraphs.length);

  /**
   * Piste de progression = vrai CURSEUR, pas une surface cliquable.
   *
   * ⚠️ La piste était une `<div>` avec un `onClick` : au clavier, on ne
   * pouvait pas se déplacer dans l'article du tout, et un lecteur d'écran
   * n'apprenait ni qu'un réglage existait, ni où l'on en était. Les rôles
   * ARIA ci-dessous exposent la position, et les flèches / Début / Fin la
   * changent — comme n'importe quel curseur natif.
   */
  const seekTo = (index: number) => {
    const target = Math.max(0, Math.min(totalParas - 1, index));
    if (target !== currentIdx) jumpToParagraph(target);
  };

  const handleScrubberKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    let target: number;
    switch (event.key) {
      case 'ArrowLeft':
      case 'ArrowDown':
        target = currentIdx - 1;
        break;
      case 'ArrowRight':
      case 'ArrowUp':
        target = currentIdx + 1;
        break;
      case 'Home':
        target = 0;
        break;
      case 'End':
        target = totalParas - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    event.stopPropagation();
    seekTo(target);
  };

  return (
    <aside
      aria-label={t`Lecteur audio`}
      className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 w-[94%] sm:w-auto min-w-[340px] max-w-xl bg-popover/95 text-popover-foreground backdrop-blur-2xl border border-border/60 shadow-2xl rounded-2xl p-3 flex flex-col gap-2 font-sans animate-in fade-in-0 slide-in-from-bottom-4 duration-200"
    >
      {/* Puce flottante : Reprendre le suivi automatique si l'utilisateur a scrollé ailleurs */}
      {userScrolledAway && (
        <Button
          type="button"
          variant="link"
          onClick={resumeAutoScroll}
          className="absolute -top-10 left-1/2 -translate-x-1/2 gap-1.5 rounded-full border border-border/50 bg-background/95 px-3 py-1 text-[11px] font-semibold text-foreground shadow-lg backdrop-blur-md hover:bg-muted animate-in fade-in slide-in-from-bottom-2"
          title={t`Recentrer le texte sur la lecture en cours`}
        >
          <Compass className="w-3.5 h-3.5 text-highlight animate-pulse" />
          <span>{t`Suivre la lecture`}</span>
        </Button>
      )}

      {/* Ligne 1 : Play/Pause, Titre, Numéro de paragraphe et Contrôles */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0 pr-1">
          <IconButton
            label={isPlaying ? t`Mettre en pause` : t`Reprendre la lecture`}
            tooltip={false}
            variant="solid"
            tone="neutral"
            size="lg"
            onClick={togglePlayPause}
            className="shrink-0 rounded-xl bg-foreground text-background shadow-xs dark:bg-white dark:text-black"
            title={isPlaying ? t`Mettre en pause` : t`Reprendre la lecture`}
          >
            {isPlaying ? (
              <Pause className="size-4 fill-current" />
            ) : (
              <Play className="ml-0.5 size-4 fill-current" />
            )}
          </IconButton>

          <div className="min-w-0">
            <p className="text-xs font-semibold truncate text-foreground">{articleTitle}</p>
            <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground font-sans">
              <span className="font-medium text-foreground/80">
                {t`Paragraphe`} {currentIdx + 1} / {totalParas}
              </span>
              <span>·</span>
              <span>
                {formatTime(remainingSeconds)} {t`restant`}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {/* Recul 15s */}
          <IconButton
            label={t`Reculer de 15 secondes`}
            tooltip={false}
            variant="ghost"
            size="sm"
            onClick={() => skipSeconds(-15)}
            className="rounded-lg text-muted-foreground hover:bg-muted/70 hover:text-foreground [&_svg]:size-3.5"
            title={t`Reculer de 15 secondes`}
          >
            <RotateCcw />
          </IconButton>

          {/* Paragraphe précédent */}
          <IconButton
            label={t`Paragraphe précédent`}
            tooltip={false}
            variant="ghost"
            size="sm"
            onClick={prevParagraph}
            disabled={currentIdx === 0}
            className="rounded-lg text-muted-foreground hover:bg-muted/70 hover:text-foreground [&_svg]:size-3.5"
            title={t`Paragraphe précédent`}
          >
            <SkipBack />
          </IconButton>

          {/* Paragraphe suivant */}
          <IconButton
            label={t`Paragraphe suivant`}
            tooltip={false}
            variant="ghost"
            size="sm"
            onClick={nextParagraph}
            disabled={currentIdx + 1 >= totalParas}
            className="rounded-lg text-muted-foreground hover:bg-muted/70 hover:text-foreground [&_svg]:size-3.5"
            title={t`Paragraphe suivant`}
          >
            <SkipForward />
          </IconButton>

          {/* Avance 15s */}
          <IconButton
            label={t`Avancer de 15 secondes`}
            tooltip={false}
            variant="ghost"
            size="sm"
            onClick={() => skipSeconds(15)}
            className="rounded-lg text-muted-foreground hover:bg-muted/70 hover:text-foreground [&_svg]:size-3.5"
            title={t`Avancer de 15 secondes`}
          >
            <RotateCw />
          </IconButton>

          {/* Vitesse */}
          <Button
            type="button"
            variant="link"
            onClick={cycleSpeed}
            className="ml-0.5 h-7 gap-1 rounded-lg px-2 text-[11px] font-bold text-foreground hover:bg-muted/70"
            title={t`Changer la vitesse de lecture`}
          >
            <Gauge className="w-3 h-3 text-primary opacity-80" />
            <span>{playbackRate || preferences.ttsSpeed}x</span>
          </Button>

          <div className="w-px h-4 bg-border/50 mx-0.5" />

          {/* Fermer */}
          <IconButton
            label={t`Fermer le lecteur`}
            tooltip={false}
            variant="ghost"
            size="sm"
            onClick={closePlayer}
            className="rounded-lg text-muted-foreground hover:bg-muted/70 hover:text-foreground [&_svg]:size-4"
            title={t`Fermer le lecteur`}
          >
            <X />
          </IconButton>
        </div>
      </div>

      {/* Ligne 2 : Scrubber interactif & Temps (sans police mono) */}
      <div className="w-full flex items-center gap-2 pt-0.5 select-none font-sans">
        <span className="text-[11px] tabular-nums font-sans font-medium text-muted-foreground shrink-0 w-8">
          {formatTime(elapsedSeconds)}
        </span>

        {/* Scrubber Track — curseur clavier (voir `handleScrubberKeyDown`) */}
        <div
          role="slider"
          tabIndex={0}
          aria-label={t`Naviguer dans l'article`}
          aria-valuemin={1}
          aria-valuemax={totalParas}
          aria-valuenow={currentIdx + 1}
          aria-valuetext={t`Paragraphe ${currentIdx + 1} sur ${totalParas}`}
          onKeyDown={handleScrubberKeyDown}
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const clickX = e.clientX - rect.left;
            const ratio = Math.max(0, Math.min(1, clickX / rect.width));
            seekTo(Math.round(ratio * (totalParas - 1)));
          }}
          className="relative flex-1 h-2 rounded-full bg-muted/60 hover:bg-muted/90 transition-colors cursor-pointer group flex items-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          title={t`Naviguer dans l'article`}
        >
          {/* Filled Track */}
          <div
            className="h-full qoe-audio-scrubber-fill rounded-full transition-all duration-150"
            style={{ width: `${progressPercent}%` }}
          />
          {/* Draggable thumb appearance on hover */}
          <div
            className="absolute w-3.5 h-3.5 rounded-full qoe-audio-scrubber-fill shadow-md -translate-x-1/2 opacity-0 group-hover:opacity-100 transition-opacity"
            style={{ left: `${progressPercent}%` }}
          />
        </div>

        <span className="text-[11px] tabular-nums font-sans font-medium text-muted-foreground shrink-0 w-10 text-right">
          -{formatTime(remainingSeconds)}
        </span>
      </div>
    </aside>
  );
}

'use client';

import React from 'react';
import { useEditorState, type Editor } from '@tiptap/react';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { Clock, Highlighter, ImageOff, Keyboard, ShieldCheck, Type } from 'lucide-react';
import { t } from '@lingui/core/macro';
import { countWordsInText, estimateReadingTimeFromParts } from '@qoe/sdk/reading-time';
import { useModKey } from '../hooks/useModKey';
import { countMissingAlt } from '../lib/alt-coverage';
import { Button } from '@qoe/ui/button';
import { Tooltip } from '@qoe/ui/tooltip';

export interface EditorStatusBarProps {
  editor: Editor;
  /** Ouvre la note d'auteur quand le curseur est dans une annotation. */
  onOpenAnnotation?: () => void;
  /** Ouvre le panneau de détails de la première image sans alt. */
  onFixAltMissing?: () => void;
  /** Ouvre l'aide des raccourcis. */
  onOpenShortcuts?: () => void;
  /** Ouvre le préflight de publication. */
  onOpenPreflight?: () => void;
}

function extractDocReadingMetrics(doc: ProseMirrorNode) {
  let annotationCount = 0;
  let annotationWords = 0;
  let imageCount = 0;
  let lastNote: string | null = null;

  doc.descendants((node) => {
    if (node.type.name === 'image' || node.type.name === 'galleryImage') {
      imageCount += 1;
      lastNote = null;
      return false;
    }

    if (node.isText) {
      const annMark = node.marks.find((m) => m.type.name === 'annotationMark');
      const note = typeof annMark?.attrs?.note === 'string' ? annMark.attrs.note.trim() : '';
      if (note) {
        if (note !== lastNote) {
          annotationCount += 1;
          annotationWords += countWordsInText(note);
          lastNote = note;
        }
      } else {
        lastNote = null;
      }
      return false;
    }

    if (node.isBlock) {
      lastNote = null;
    }
    return true;
  });

  return { annotationCount, annotationWords, imageCount };
}

/**
 * Bandeau d'informations sous le corps d'article. Volontairement muet :
 * trois chiffres utiles au moment de publier, et rien d'autre.
 */
export function EditorStatusBar({
  editor,
  onOpenAnnotation,
  onFixAltMissing,
  onOpenShortcuts,
  onOpenPreflight,
}: EditorStatusBarProps) {
  const MOD = useModKey();

  const stats = useEditorState({
    editor,
    selector: ({ editor: current }) => {
      const counter = current.storage.characterCount as
        { words: () => number; characters: () => number } | undefined;

      const metrics = extractDocReadingMetrics(current.state.doc);

      // B2 : le compteur est la seule vue d'ensemble des images sans alt.
      // Il est recalculé avec la sélection, donc il suit immédiatement une
      // correction dans le panneau de détails.
      return {
        words: counter?.words?.() ?? 0,
        characters: counter?.characters?.() ?? 0,
        annotation: current.isActive('annotationMark'),
        altMissing: countMissingAlt(current.state.doc),
        ...metrics,
      };
    },
  });

  const estimate = estimateReadingTimeFromParts({
    bodyWords: stats.words,
    annotationCount: stats.annotationCount,
    annotationWords: stats.annotationWords,
    imageCount: stats.imageCount,
  });
  const showReadingTime = estimate.minutes > 0;
  const annotationExtraLabel =
    estimate.annotationSeconds >= 60
      ? `+${Math.round(estimate.annotationSeconds / 60)} min`
      : `+${estimate.annotationSeconds} s`;

  const readingTooltipParts = [t`Corps : ${estimate.bodyWords} mots`];
  if (estimate.annotationCount > 0) {
    readingTooltipParts.push(
      estimate.annotationCount === 1
        ? t`1 annotation (${estimate.annotationWords} mots, ${annotationExtraLabel})`
        : t`${estimate.annotationCount} annotations (${estimate.annotationWords} mots, ${annotationExtraLabel})`
    );
  }
  if (estimate.imageCount > 0) {
    readingTooltipParts.push(
      estimate.imageCount === 1 ? t`1 image` : t`${estimate.imageCount} images`
    );
  }

  return (
    <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border/40 pt-3 font-sans text-[11px] text-muted-foreground">
      <span className="inline-flex items-center gap-1.5 tabular-nums">
        <Type className="h-3 w-3" aria-hidden="true" />
        {stats.words} {stats.words === 1 ? t`mot` : t`mots`}
        <span className="text-muted-foreground/40" aria-hidden="true">
          ·
        </span>
        {stats.characters.toLocaleString()} {t`caractères`}
      </span>
      {showReadingTime && (
        <Tooltip content={readingTooltipParts.join(' · ')}>
          <span className="inline-flex items-center gap-1.5 tabular-nums">
            <Clock className="h-3 w-3" aria-hidden="true" />
            {estimate.minutes} {t`min de lecture`}
            {estimate.annotationCount > 0 && (
              <span className="text-muted-foreground/75">
                ({estimate.annotationCount}{' '}
                {estimate.annotationCount === 1 ? t`annotation` : t`annotations`} ·{' '}
                {annotationExtraLabel})
              </span>
            )}
          </span>
        </Tooltip>
      )}
      {stats.annotation && onOpenAnnotation && (
        <Button
          variant="soft"
          tone="brand"
          size="xs"
          // Le bouton est hors de l'éditeur : sans cela, le focus quittait le
          // document et la sélection courante pouvait être perdue.
          onMouseDown={(event) => event.preventDefault()}
          onClick={onOpenAnnotation}
          className="h-auto items-center gap-1.5 rounded-md border border-primary/20 px-2 py-1 font-semibold text-primary hover:bg-primary/15"
        >
          <Highlighter className="h-3 w-3 shrink-0" aria-hidden="true" />
          {t`Modifier la note d'auteur`}
        </Button>
      )}
      {stats.altMissing > 0 && onFixAltMissing && (
        <Tooltip content={t`Corriger la première image sans description`}>
          <Button
            variant="ghost"
            size="xs"
            onMouseDown={(event) => event.preventDefault()}
            onClick={onFixAltMissing}
            className="items-center gap-1.5 rounded-md border border-highlight/25 bg-highlight/10 px-2 py-1 font-semibold! text-highlight hover:bg-highlight/15 h-auto! [font-size:inherit]! leading-[inherit]! whitespace-normal! justify-normal "
          >
            <ImageOff className="h-3! w-3! shrink-0" aria-hidden="true" />
            {stats.altMissing} {stats.altMissing === 1 ? t`image sans alt` : t`images sans alt`}
          </Button>
        </Tooltip>
      )}
      <div className="ml-auto flex items-center gap-3">
        {onOpenPreflight && (
          <Tooltip content={t`Vérifier l'article avant publication`}>
            <Button
              variant="outline"
              size="xs"
              onMouseDown={(event) => event.preventDefault()}
              onClick={onOpenPreflight}
              className="items-center gap-1.5 rounded-md border-border/50 bg-background/60 px-2 py-1 font-semibold! text-foreground hover:bg-muted/60 h-auto! [font-size:inherit]! leading-[inherit]! whitespace-normal! justify-normal "
            >
              <ShieldCheck className="h-3! w-3!" aria-hidden="true" />
              {t`Prêt à publier`}
            </Button>
          </Tooltip>
        )}
        {onOpenShortcuts && (
          <Tooltip content={t`Afficher les raccourcis`}>
            <Button
              variant="ghost"
              size="xs"
              onMouseDown={(event) => event.preventDefault()}
              onClick={onOpenShortcuts}
              className="items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px]! text-muted-foreground hover:bg-muted/60 hover:text-foreground h-auto! leading-[inherit]! [font-weight:inherit]! whitespace-normal! justify-normal "
            >
              <Keyboard className="h-3! w-3!" aria-hidden="true" />
              {t`Raccourcis`}
            </Button>
          </Tooltip>
        )}
        <span className="hidden text-[11px] text-muted-foreground/60 sm:inline">
          {t`Enregistrement auto · ${MOD}S pour forcer`}
        </span>
      </div>
    </div>
  );
}

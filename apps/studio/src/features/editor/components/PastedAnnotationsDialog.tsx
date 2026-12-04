'use client';

import React, { useEffect, useState } from 'react';
import { t } from '@lingui/core/macro';
import { Check, CheckSquare, Highlighter, Square, X } from 'lucide-react';
import { Button } from '@qoe/ui/button';
import { Badge } from '@qoe/ui/badge';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@qoe/ui/dialog';
import { markSkin } from '@qoe/ui/mark-skin';
import { Textarea } from '@qoe/ui/input';
import { cn } from '@qoe/utils';
import type { DetectedPastedAnnotation, PastedAnnotationSyntax } from '../lib/pasted-annotations';

export interface PastedAnnotationSelection {
  match: DetectedPastedAnnotation;
  note: string;
}

export interface PastedAnnotationsDialogProps {
  open: boolean;
  matches: DetectedPastedAnnotation[];
  onApplySelected: (selections: PastedAnnotationSelection[]) => void;
  onDismissAll: () => void;
}

const SYNTAX_LABEL: Record<PastedAnnotationSyntax, string> = {
  highlight: '==Texte==[Note]',
  wiki: '[[Texte|Note]]',
  braces: '{Texte}(Note)',
};

export const PastedAnnotationsDialog = ({
  open,
  matches,
  onApplySelected,
  onDismissAll,
}: PastedAnnotationsDialogProps) => {
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});

  useEffect(() => {
    const nextSelected: Record<string, boolean> = {};
    const nextNotes: Record<string, string> = {};
    for (const item of matches) {
      nextSelected[item.id] = true;
      nextNotes[item.id] = item.noteText;
    }
    setSelectedIds(nextSelected);
    setNoteDrafts(nextNotes);
  }, [matches]);

  if (!open || matches.length === 0) return null;

  const selectedCount = matches.filter((item) => selectedIds[item.id]).length;
  const allSelected = selectedCount === matches.length;

  const toggleAll = () => {
    const target = !allSelected;
    const next: Record<string, boolean> = {};
    for (const item of matches) {
      next[item.id] = target;
    }
    setSelectedIds(next);
  };

  const toggleOne = (id: string) => {
    setSelectedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleApply = () => {
    const selections: PastedAnnotationSelection[] = [];
    for (const item of matches) {
      if (!selectedIds[item.id]) continue;
      const draft = (noteDrafts[item.id] ?? item.noteText).trim();
      selections.push({
        match: item,
        note: draft || item.noteText,
      });
    }
    if (selections.length > 0) {
      onApplySelected(selections);
    }
  };

  return (
    <Dialog
      open={open}
      size="lg"
      isDismissable={true}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onDismissAll();
      }}
    >
      <DialogContent
        aria-label={t`Annotations détectées dans le texte collé`}
        className="gap-0 overflow-hidden bg-background p-0 sm:p-0 text-foreground"
      >
        <DialogHeader className="border-b border-border/60 p-5 pr-12">
          <div className="flex items-center gap-2 mb-1">
            <div className="flex size-6 shrink-0 items-center justify-center rounded-lg border border-primary/20 bg-primary/10 text-primary">
              <Highlighter className="size-3.5" />
            </div>
            <Badge variant="soft" tone="brand" size="xs">
              {matches.length === 1
                ? t`1 annotation détectée`
                : t`${matches.length} annotations détectées`}
            </Badge>
          </div>
          <DialogTitle className="text-base font-bold tracking-tight">
            {t`Convertir les annotations détectées au collage ?`}
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            {t`Syntaxes reconnues : ==Texte==[Note], [[Texte|Note]] ou {Texte}(Note). Décochez les faux positifs ou ajustez les notes avant d'appliquer.`}
          </DialogDescription>
        </DialogHeader>

        <DialogBody className="p-5 space-y-3">
          {matches.length > 1 && (
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span className="tabular-nums">
                {t`${selectedCount} sur ${matches.length} sélectionnées`}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={toggleAll}
                className="gap-1.5 text-foreground"
              >
                {allSelected ? (
                  <CheckSquare className="size-3.5 text-primary" />
                ) : (
                  <Square className="size-3.5" />
                )}
                <span>{allSelected ? t`Tout désélectionner` : t`Tout sélectionner`}</span>
              </Button>
            </div>
          )}

          <div className="max-h-[52vh] overflow-y-auto space-y-3 pr-1">
            {matches.map((item, index) => {
              const checked = Boolean(selectedIds[item.id]);
              const textareaId = `pasted-annotation-note-${index}`;
              return (
                <div
                  key={item.id}
                  className={cn(
                    'rounded-xl border p-3.5 transition-colors space-y-2.5',
                    checked
                      ? 'border-border/70 bg-card/60'
                      : 'border-border/40 bg-muted/20 opacity-65'
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <label className="flex items-start gap-2.5 cursor-pointer select-none flex-1 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleOne(item.id)}
                        aria-label={t`Inclure l'annotation « ${item.targetText} »`}
                        className="mt-0.5 size-4 rounded border-border accent-primary shrink-0"
                      />
                      <span className="text-sm leading-relaxed text-foreground/90 font-sans break-words">
                        {item.contextBefore && (
                          <span className="text-muted-foreground">{item.contextBefore}</span>
                        )}
                        <mark className={markSkin('official')}>{item.targetText}</mark>
                        {item.contextAfter && (
                          <span className="text-muted-foreground">{item.contextAfter}</span>
                        )}
                      </span>
                    </label>
                    <Badge variant="soft" tone="neutral" size="xs" className="shrink-0 font-mono">
                      {SYNTAX_LABEL[item.syntax]}
                    </Badge>
                  </div>

                  {checked && (
                    <div className="pl-6.5">
                      <label
                        htmlFor={textareaId}
                        className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground block mb-1"
                      >
                        {t`Note officielle`}
                      </label>
                      <Textarea
                        id={textareaId}
                        rows={2}
                        value={noteDrafts[item.id] ?? item.noteText}
                        onChange={(e) =>
                          setNoteDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))
                        }
                        className="w-full resize-none rounded-xl border border-border/60 bg-background p-2.5 font-sans text-xs leading-relaxed text-foreground transition-all placeholder:text-muted-foreground/40 focus:border-primary/60 focus:ring-1 focus:ring-primary/30 focus:outline-none"
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </DialogBody>

        <DialogFooter className="p-4 sm:px-5 border-t border-border/60 bg-muted/20 flex flex-wrap items-center justify-between gap-2">
          <Button variant="ghost" size="sm" onClick={onDismissAll}>
            <X className="size-3.5" />
            <span>{t`Ignorer tout`}</span>
          </Button>

          <Button
            variant="solid"
            tone="brand"
            size="sm"
            disabled={selectedCount === 0}
            onClick={handleApply}
          >
            <Check className="size-3.5" />
            <span>{selectedCount > 1 ? t`Appliquer (${selectedCount})` : t`Appliquer`}</span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

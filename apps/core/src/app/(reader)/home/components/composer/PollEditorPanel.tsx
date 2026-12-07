'use client';

import React from 'react';
import { BarChart2, Trash2, X } from 'lucide-react';
import { t } from '@lingui/core/macro';
import { Button } from '@qoe/ui/button';
import { Input } from '@qoe/ui/input';
import { Select } from '@qoe/ui/select';
import { Tooltip } from '@qoe/ui/tooltip';

interface PollEditorPanelProps {
  pollOptions: string[];
  pollDurationHours: number;
  onOptionsChange: (options: string[]) => void;
  onDurationChange: (hours: number) => void;
  onClose: () => void;
}

export function PollEditorPanel({
  pollOptions,
  pollDurationHours,
  onOptionsChange,
  onDurationChange,
  onClose,
}: PollEditorPanelProps) {
  return (
    <div className="p-3.5 rounded-xl border border-primary/30 bg-primary/5 space-y-3 font-sans my-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold text-primary flex items-center gap-1.5">
          <BarChart2 className="w-4 h-4" />
          {t`Créer un sondage`}
        </span>
        <Tooltip content={t`Retirer le sondage`}>
          <Button
            size="auto"
            variant="ghost"
            onClick={onClose}
            className="gap-1.5 p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors cursor-pointer"
            aria-label={t`Retirer le sondage`}
          >
            <X className="w-3.5 h-3.5" />
          </Button>
        </Tooltip>
      </div>

      <div className="space-y-2">
        {pollOptions.map((opt, idx) => (
          <div key={idx} className="flex items-center gap-2">
            <Input
              size="auto"
              spacing="md"
              type="text"
              placeholder={t`Option ${idx + 1}`}
              value={opt}
              onChange={(e) => {
                const updated = [...pollOptions];
                updated[idx] = e.target.value;
                onOptionsChange(updated);
              }}
              maxLength={80}
              className="flex-1 bg-background/80 border border-border/60 rounded-lg py-1.5 type-size-sm text-foreground focus:outline-none focus:border-primary"
            />
            {pollOptions.length > 2 && (
              <Tooltip content={t`Supprimer cette option`}>
                <Button
                  size="auto"
                  variant="ghost"
                  onClick={() => onOptionsChange(pollOptions.filter((_, i) => i !== idx))}
                  className="gap-1.5 p-1.5 text-muted-foreground hover:text-destructive-text transition-colors cursor-pointer hover:bg-transparent"
                  aria-label={t`Supprimer cette option`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </Button>
              </Tooltip>
            )}
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between pt-1 text-xs">
        {pollOptions.length < 4 ? (
          <Button
            size="auto"
            variant="ghost"
            onClick={() => onOptionsChange([...pollOptions, ''])}
            className="text-primary font-semibold hover:underline justify-start gap-1 type-size-xs cursor-pointer hover:bg-transparent p-0 rounded-none"
          >
            {t`+ Ajouter une option`}
          </Button>
        ) : (
          <span />
        )}

        <div className="flex items-center gap-1 text-muted-foreground type-size-xs">
          <span>{t`Durée :`}</span>
          <Select
            label={t`Durée du vote`}
            hideLabel
            size="xs"
            className="w-28"
            value={String(pollDurationHours)}
            onValueChange={(value) => onDurationChange(Number(value))}
            options={[
              { id: '1', label: t`1 heure` },
              { id: '6', label: t`6 heures` },
              { id: '24', label: t`1 jour` },
              { id: '72', label: t`3 jours` },
              { id: '168', label: t`7 jours` },
            ]}
          />
        </div>
      </div>
    </div>
  );
}

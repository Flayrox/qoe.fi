'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { CalendarDate, Time } from '@internationalized/date';
import { t } from '@lingui/core/macro';
import { Button } from '@qoe/ui/button';
import { DatePicker, TimeField } from '@qoe/ui/date-picker';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@qoe/ui/dialog';
import { toast } from '@qoe/ui/toast';
import { scheduleArticleAction } from '@qoe/sdk/actions/articles';
import { schedulePostAction } from '@qoe/sdk/actions/feed';
import {
  formatAgendaInstant,
  initialScheduleDraft,
  parseScheduleDraftToUtc,
  schedulePresetDrafts,
  type ScheduleDraft,
  type SchedulePresetId,
} from '../lib/schedule';

const pad = (value: number) => String(value).padStart(2, '0');

const PRESET_LABELS: Record<SchedulePresetId, () => string> = {
  tomorrow: () => t`Demain 9 h`,
  monday: () => t`Lundi 9 h`,
  nextWeek: () => t`Dans une semaine 9 h`,
};

export interface SchedulePublicationDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  kind: 'article' | 'thought';
  itemId: string;
  title: string;
  currentScheduledAt?: string | null;
  /** Fuseau horaire de l'agenda (préférence serveur). */
  timezone: string;
  locale?: string;
  onChanged?: () => void | Promise<void>;
}

/**
 * Dialogue de programmation partagé entre l'agenda et la liste des articles.
 * Choisit une date et une heure locales dans le fuseau de l'agenda, convertit
 * en UTC et appelle l'action de programmation du bon type de contenu.
 * « Repasser en brouillon » annule la programmation (scheduledAt null).
 */
export function SchedulePublicationDialog({
  open,
  onOpenChange,
  kind,
  itemId,
  title,
  currentScheduledAt,
  timezone,
  locale = 'fr-FR',
  onChanged,
}: SchedulePublicationDialogProps) {
  const [draft, setDraft] = useState<ScheduleDraft>(() =>
    initialScheduleDraft(currentScheduledAt, timezone)
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hasExisting = Boolean(currentScheduledAt);

  useEffect(() => {
    if (!open) return;
    setDraft(initialScheduleDraft(currentScheduledAt, timezone));
    setError(null);
    setPending(false);
  }, [open, itemId, currentScheduledAt, timezone]);

  const presets = useMemo(() => schedulePresetDrafts(timezone), [timezone]);
  const currentLabel = formatAgendaInstant(currentScheduledAt, timezone, locale);

  const dateValue = useMemo(() => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(draft.dateKey);
    if (!match) return null;
    return new CalendarDate(Number(match[1]), Number(match[2]), Number(match[3]));
  }, [draft.dateKey]);

  const timeValue = useMemo(() => {
    const match = /^(\d{2}):(\d{2})$/.exec(draft.time);
    if (!match) return null;
    return new Time(Number(match[1]), Number(match[2]));
  }, [draft.time]);

  const applySchedule = async (iso: string | null) => {
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      const res =
        kind === 'article'
          ? await scheduleArticleAction({ id: itemId, scheduledAt: iso })
          : await schedulePostAction({ id: itemId, scheduledAt: iso });
      if (!res.ok) {
        setError(res.error.message || t`Échec de la programmation.`);
        return;
      }
      toast.success(iso ? t`Publication programmée` : t`Repassé en brouillon`);
      onOpenChange(false);
      await onChanged?.();
    } catch {
      setError(t`Échec de la programmation.`);
    } finally {
      setPending(false);
    }
  };

  const handleSubmit = () => {
    const parsed = parseScheduleDraftToUtc(draft, timezone);
    if (!parsed.ok) {
      switch (parsed.reason) {
        case 'missing':
          setError(t`Choisissez une date et une heure.`);
          break;
        case 'invalid':
          setError(t`Date ou heure invalide.`);
          break;
        case 'nonexistent':
          setError(
            t`Cette heure n'existe pas dans ce fuseau (changement d'heure). Choisissez une autre heure.`
          );
          break;
        case 'past':
          setError(t`Choisissez une date et une heure dans le futur.`);
          break;
      }
      return;
    }
    void applySchedule(parsed.iso);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!pending) onOpenChange(next);
      }}
      size="md"
      isDismissable={!pending}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {hasExisting ? t`Modifier la programmation` : t`Programmer la publication`}
          </DialogTitle>
          <DialogDescription>
            {kind === 'article'
              ? t`L'article « ${title} » partira automatiquement à la date choisie.`
              : t`La pensée « ${title} » sera publiée automatiquement à la date choisie.`}
          </DialogDescription>
        </DialogHeader>

        <DialogBody className="space-y-4">
          {hasExisting && currentLabel ? (
            <p className="rounded-control border border-highlight/25 bg-highlight/10 px-3 py-2 type-size-xs text-highlight">
              {t`Programmé pour le ${currentLabel}`}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center gap-1.5">
            {presets.map((preset) => (
              <Button
                key={preset.id}
                type="button"
                variant="outline"
                size="xs"
                onClick={() => setDraft(preset.draft)}
                disabled={pending}
                className="rounded-full"
              >
                {PRESET_LABELS[preset.id]()}
              </Button>
            ))}
          </div>

          <div className="flex flex-wrap items-end gap-2">
            <DatePicker
              label={t`Date`}
              value={dateValue}
              onChange={(date) =>
                setDraft((prev) => ({ ...prev, dateKey: date ? date.toString() : '' }))
              }
              isDisabled={pending}
              className="min-w-[10rem] flex-1"
            />
            <TimeField
              label={t`Heure`}
              value={timeValue}
              onChange={(time) =>
                setDraft((prev) => ({
                  ...prev,
                  time: time ? `${pad(time.hour)}:${pad(time.minute)}` : '',
                }))
              }
              isDisabled={pending}
              className="w-[8rem]"
            />
          </div>

          <p className="type-size-xs text-muted-foreground">
            {t`Heure locale (${timezone}). La publication part automatiquement à cet instant.`}
          </p>

          {error ? (
            <p
              role="alert"
              className="rounded-control border border-destructive/30 bg-destructive/10 px-3 py-2 type-size-xs text-destructive-text"
            >
              {error}
            </p>
          ) : null}
        </DialogBody>

        <DialogFooter className="flex flex-wrap items-center justify-end gap-2">
          {hasExisting ? (
            <Button
              type="button"
              variant="outline"
              tone="danger"
              size="sm"
              onClick={() => void applySchedule(null)}
              disabled={pending}
              className="sm:mr-auto"
            >
              {t`Repasser en brouillon`}
            </Button>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onOpenChange(false)}
            disabled={pending}
          >
            {t`Annuler`}
          </Button>
          <Button
            type="button"
            variant="solid"
            tone="brand"
            size="sm"
            onClick={handleSubmit}
            loading={pending}
            disabled={pending}
          >
            {hasExisting ? t`Mettre à jour` : t`Programmer`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

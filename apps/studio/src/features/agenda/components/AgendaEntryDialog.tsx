'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { CalendarDate, Time } from '@internationalized/date';
import { t } from '@lingui/core/macro';
import type { AgendaItem } from '@qoe/config';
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
import { Input, Textarea } from '@qoe/ui/input';
import { Switch } from '@qoe/ui/switch';
import { Tab, TabList, Tabs } from '@qoe/ui/tabs';
import { toast } from '@qoe/ui/toast';
import { StudioField } from '@/components/studio-page';
import { createAgendaEntryAction, updateAgendaEntryAction } from '@qoe/sdk/actions/agenda';
import { initialEntryScheduleDraft, type ScheduleDraft } from '../lib/schedule';
import { zonedDateTimeToUtc } from '@qoe/config';

const pad = (value: number) => String(value).padStart(2, '0');

export interface AgendaEntryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  publisherId: string;
  timezone: string;
  /** Entrée à modifier, ou null pour une création. */
  entry: AgendaItem | null;
  initialKind?: 'idea' | 'deadline';
  /** Jour sélectionné dans l'agenda, utilisé comme date par défaut. */
  defaultDateKey?: string;
  onSaved?: () => void | Promise<void>;
}

/**
 * Création / modification d'une idée ou d'une échéance. Pour une échéance la
 * date est obligatoire ; pour une idée elle est optionnelle (interrupteur).
 * L'heure saisie est locale au fuseau de l'agenda puis convertie en UTC.
 */
export function AgendaEntryDialog({
  open,
  onOpenChange,
  publisherId,
  timezone,
  entry,
  initialKind = 'idea',
  defaultDateKey,
  onSaved,
}: AgendaEntryDialogProps) {
  const editing = Boolean(entry);
  const [kind, setKind] = useState<'idea' | 'deadline'>(
    entry ? (entry.kind === 'deadline' ? 'deadline' : 'idea') : initialKind
  );
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [hasDate, setHasDate] = useState(true);
  const [dueDraft, setDueDraft] = useState<ScheduleDraft>(() =>
    initialEntryScheduleDraft(undefined, timezone, defaultDateKey)
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const nextKind = entry ? (entry.kind === 'deadline' ? 'deadline' : 'idea') : initialKind;
    setKind(nextKind);
    setTitle(entry?.title ?? '');
    setNotes(entry?.notes ?? '');
    const entryHasDate = entry
      ? Boolean(entry.dueAt) || nextKind === 'deadline'
      : nextKind === 'deadline';
    setHasDate(entryHasDate);
    setDueDraft(initialEntryScheduleDraft(entry?.dueAt ?? undefined, timezone, defaultDateKey));
    setError(null);
    setPending(false);
  }, [open, entry, initialKind, timezone, defaultDateKey]);

  const dateValue = useMemo(() => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dueDraft.dateKey);
    if (!match) return null;
    return new CalendarDate(Number(match[1]), Number(match[2]), Number(match[3]));
  }, [dueDraft.dateKey]);

  const timeValue = useMemo(() => {
    const match = /^(\d{2}):(\d{2})$/.exec(dueDraft.time);
    if (!match) return null;
    return new Time(Number(match[1]), Number(match[2]));
  }, [dueDraft.time]);

  const handleKindChange = (value: string) => {
    if (editing) return;
    const next = value === 'deadline' ? 'deadline' : 'idea';
    setKind(next);
    if (next === 'deadline') setHasDate(true);
    setError(null);
  };

  const handleSubmit = async () => {
    if (pending) return;
    const cleanTitle = title.trim().replace(/\s+/g, ' ');
    if (!cleanTitle) {
      setError(t`Le titre est obligatoire.`);
      return;
    }
    if (cleanTitle.length > 200) {
      setError(t`Le titre ne doit pas dépasser 200 caractères.`);
      return;
    }
    if (notes.trim().length > 2000) {
      setError(t`Les notes ne doivent pas dépasser 2000 caractères.`);
      return;
    }
    let dueIso: string | null = null;
    const needsDate = kind === 'deadline' || hasDate;
    if (needsDate) {
      if (!dueDraft.dateKey || !/^\d{2}:\d{2}$/.test(dueDraft.time)) {
        setError(t`Choisissez une date et une heure.`);
        return;
      }
      const utc = zonedDateTimeToUtc(dueDraft.dateKey, dueDraft.time, timezone);
      if (!utc) {
        setError(
          t`Cette heure n'existe pas dans ce fuseau (changement d'heure). Choisissez une autre heure.`
        );
        return;
      }
      dueIso = utc.toISOString();
    }

    setPending(true);
    setError(null);
    try {
      const cleanNotes = notes.trim();
      const res = entry
        ? await updateAgendaEntryAction({
            id: entry.id,
            title: cleanTitle,
            notes: cleanNotes,
            dueAt: dueIso ?? '',
          })
        : await createAgendaEntryAction({
            publisherId,
            kind,
            title: cleanTitle,
            notes: cleanNotes || undefined,
            dueAt: dueIso ?? undefined,
          });
      if (!res.ok) {
        setError(res.error.message || t`Enregistrement impossible.`);
        return;
      }
      toast.success(
        entry ? t`Entrée mise à jour` : kind === 'idea' ? t`Idée ajoutée` : t`Échéance ajoutée`
      );
      onOpenChange(false);
      await onSaved?.();
    } catch {
      setError(t`Enregistrement impossible.`);
    } finally {
      setPending(false);
    }
  };

  const dialogTitle = editing
    ? kind === 'deadline'
      ? t`Modifier l'échéance`
      : t`Modifier l'idée`
    : kind === 'deadline'
      ? t`Nouvelle échéance`
      : t`Nouvelle idée`;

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
          <DialogTitle>{dialogTitle}</DialogTitle>
          <DialogDescription>
            {kind === 'deadline'
              ? t`Fixez une échéance pour ne rien manquer.`
              : t`Notez une idée pour la retrouver dans votre agenda.`}
          </DialogDescription>
        </DialogHeader>

        <DialogBody className="space-y-4">
          {!editing ? (
            <Tabs variant="segmented" size="sm" value={kind} onValueChange={handleKindChange}>
              <TabList aria-label={t`Type d'entrée`}>
                <Tab id="idea">{t`Idée`}</Tab>
                <Tab id="deadline">{t`Échéance`}</Tab>
              </TabList>
            </Tabs>
          ) : null}

          <StudioField
            label={t`Titre`}
            htmlFor="agenda-entry-title"
            counter={`${title.length}/200`}
          >
            <Input
              id="agenda-entry-title"
              type="text"
              value={title}
              maxLength={200}
              onChange={(event) => setTitle(event.target.value)}
              placeholder={kind === 'deadline' ? t`Titre de l'échéance` : t`Titre de l'idée`}
              disabled={pending}
            />
          </StudioField>

          <StudioField
            label={t`Notes`}
            htmlFor="agenda-entry-notes"
            counter={`${notes.length}/2000`}
            hint={t`Optionnel : détails, liens, angles à explorer.`}
          >
            <Textarea
              id="agenda-entry-notes"
              rows={3}
              value={notes}
              maxLength={2000}
              onChange={(event) => setNotes(event.target.value)}
              placeholder={t`Quelques notes…`}
              disabled={pending}
            />
          </StudioField>

          {kind === 'idea' ? (
            <Switch
              size="sm"
              isSelected={hasDate}
              onChange={(selected) => setHasDate(selected)}
              label={t`Ajouter une date`}
            />
          ) : null}

          {kind === 'deadline' || hasDate ? (
            <div className="space-y-2">
              <div className="flex flex-wrap items-end gap-2">
                <DatePicker
                  label={t`Date`}
                  value={dateValue}
                  onChange={(date) =>
                    setDueDraft((prev) => ({
                      ...prev,
                      dateKey: date ? date.toString() : '',
                    }))
                  }
                  isDisabled={pending}
                  className="min-w-[10rem] flex-1"
                />
                <TimeField
                  label={t`Heure`}
                  value={timeValue}
                  onChange={(time) =>
                    setDueDraft((prev) => ({
                      ...prev,
                      time: time ? `${pad(time.hour)}:${pad(time.minute)}` : '',
                    }))
                  }
                  isDisabled={pending}
                  className="w-[8rem]"
                />
              </div>
              <p className="type-size-xs text-muted-foreground">{t`Heure locale (${timezone}).`}</p>
            </div>
          ) : null}

          {error ? (
            <p
              role="alert"
              className="rounded-control border border-destructive/30 bg-destructive/10 px-3 py-2 type-size-xs text-destructive-text"
            >
              {error}
            </p>
          ) : null}
        </DialogBody>

        <DialogFooter>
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
            onClick={() => void handleSubmit()}
            loading={pending}
            disabled={pending}
          >
            {editing ? t`Enregistrer` : t`Ajouter`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

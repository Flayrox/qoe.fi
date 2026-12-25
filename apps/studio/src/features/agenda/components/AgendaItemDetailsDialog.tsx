'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { t } from '@lingui/core/macro';
import type { AgendaItem } from '@qoe/config';
import { routes } from '@qoe/config';
import { AgendaStateBadge, agendaKindLabel, Icon } from '@qoe/ui';
import { Button } from '@qoe/ui/button';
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
import { deleteAgendaEntryAction } from '@qoe/sdk/actions/agenda';
import { formatAgendaInstant } from '../lib/schedule';
import { isEntryItem } from '../lib/agenda';

export interface AgendaItemDetailsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  item: AgendaItem | null;
  timezone: string;
  locale?: string;
  /** Programmation autorisée (permission de publication pour un article). */
  canSchedule: boolean;
  onSchedule: (item: AgendaItem) => void;
  onEditEntry: (item: AgendaItem) => void;
  onChanged: () => void | Promise<void>;
}

/**
 * Détail d'un élément de l'agenda : date lisible dans le fuseau de l'agenda,
 * actions contextuelles (ouvrir l'article, programmer/reporter, repasser en
 * brouillon, modifier ou supprimer une idée/échéance).
 */
export function AgendaItemDetailsDialog({
  open,
  onOpenChange,
  item,
  timezone,
  locale = 'fr-FR',
  canSchedule,
  onSchedule,
  onEditEntry,
  onChanged,
}: AgendaItemDetailsDialogProps) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setPending(false);
    setError(null);
    setConfirmDelete(false);
  }, [open, item?.id]);

  if (!item) return null;

  const entry = isEntryItem(item);
  const formattedDate = formatAgendaInstant(item.date, timezone, locale);
  const dateLine =
    item.kind === 'deadline'
      ? formattedDate
        ? t`Échéance : ${formattedDate}`
        : t`Échéance sans date`
      : item.state === 'scheduled' && formattedDate
        ? t`Programmé pour le ${formattedDate}`
        : item.state === 'published' && formattedDate
          ? t`Publié le ${formattedDate}`
          : formattedDate
            ? t`Mis à jour le ${formattedDate}`
            : null;

  const showSchedule = !entry && canSchedule;
  const isScheduled = item.state === 'scheduled';

  const handleCancelSchedule = async () => {
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      const res =
        item.kind === 'article'
          ? await scheduleArticleAction({ id: item.id, scheduledAt: null })
          : await schedulePostAction({ id: item.id, scheduledAt: null });
      if (!res.ok) {
        setError(res.error.message || t`Impossible de repasser cet élément en brouillon.`);
        return;
      }
      toast.success(t`Repassé en brouillon`);
      onOpenChange(false);
      await onChanged();
    } catch {
      setError(t`Impossible de repasser cet élément en brouillon.`);
    } finally {
      setPending(false);
    }
  };

  const handleDelete = async () => {
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      const res = await deleteAgendaEntryAction(item.id);
      if (!res.ok) {
        setError(res.error.message || t`Suppression impossible.`);
        return;
      }
      toast.success(t`Entrée supprimée`);
      onOpenChange(false);
      await onChanged();
    } catch {
      setError(t`Suppression impossible.`);
    } finally {
      setPending(false);
    }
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
          <DialogTitle className="pr-8">{item.title}</DialogTitle>
          <DialogDescription className="flex flex-wrap items-center gap-1.5">
            <AgendaStateBadge state={item.state} />
            <span>{agendaKindLabel(item.kind)}</span>
            {item.publisherName ? <span>· {item.publisherName}</span> : null}
          </DialogDescription>
        </DialogHeader>

        <DialogBody className="space-y-4">
          {dateLine ? (
            <p className="flex items-start gap-2 text-sm text-foreground">
              <Icon name="calendar-clock" size="sm" className="mt-0.5 text-muted-foreground" />
              <span className="min-w-0">{dateLine}</span>
            </p>
          ) : null}

          {item.excerpt && item.kind === 'thought' ? (
            <p className="rounded-control border border-border/50 bg-muted/30 p-3 text-sm leading-relaxed whitespace-pre-line text-foreground">
              {item.excerpt}
            </p>
          ) : null}

          {item.notes ? (
            <p className="rounded-control border border-border/50 bg-muted/30 p-3 text-sm leading-relaxed whitespace-pre-line text-foreground">
              {item.notes}
            </p>
          ) : null}

          {entry ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="soft"
                tone="brand"
                size="sm"
                onClick={() => {
                  onOpenChange(false);
                  onEditEntry(item);
                }}
                disabled={pending}
              >
                <Icon name="square-pen" size="xs" />
                {t`Modifier`}
              </Button>
              {!confirmDelete ? (
                <Button
                  type="button"
                  variant="ghost"
                  tone="danger"
                  size="sm"
                  onClick={() => setConfirmDelete(true)}
                  disabled={pending}
                >
                  <Icon name="trash" size="xs" />
                  {t`Supprimer`}
                </Button>
              ) : null}
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {item.kind === 'article' ? (
                <Button asChild variant="outline" size="sm">
                  <Link href={routes.studio.articles.edit(item.id)}>
                    <span>{t`Ouvrir l'article`}</span>
                    <Icon name="arrow-up-right" size="xs" />
                  </Link>
                </Button>
              ) : null}
              {showSchedule ? (
                <Button
                  type="button"
                  variant="solid"
                  tone="brand"
                  size="sm"
                  onClick={() => {
                    onOpenChange(false);
                    onSchedule(item);
                  }}
                  disabled={pending}
                >
                  <Icon name="calendar-clock" size="xs" />
                  {isScheduled ? t`Modifier la programmation` : t`Programmer…`}
                </Button>
              ) : null}
              {showSchedule && isScheduled ? (
                <Button
                  type="button"
                  variant="outline"
                  tone="danger"
                  size="sm"
                  onClick={() => void handleCancelSchedule()}
                  loading={pending}
                  disabled={pending}
                >
                  {t`Repasser en brouillon`}
                </Button>
              ) : null}
            </div>
          )}

          {confirmDelete ? (
            <div className="space-y-2 rounded-control border border-destructive/30 bg-destructive/5 p-3">
              <p className="text-sm font-medium text-destructive-text">
                {t`Supprimer « ${item.title} » ?`}
              </p>
              <p className="type-size-xs text-muted-foreground">
                {t`Cette entrée sera retirée définitivement de l'agenda.`}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setConfirmDelete(false)}
                  disabled={pending}
                >
                  {t`Annuler`}
                </Button>
                <Button
                  type="button"
                  variant="solid"
                  tone="danger"
                  size="sm"
                  onClick={() => void handleDelete()}
                  loading={pending}
                  disabled={pending}
                >
                  {t`Supprimer`}
                </Button>
              </div>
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
            {t`Fermer`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

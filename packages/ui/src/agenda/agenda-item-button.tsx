'use client';

import type { AgendaItem } from '@qoe/config';
import { cn } from '@qoe/utils/cn';
import { Button } from '../primitives/button/button';
import { agendaKindLabel, AgendaStateBadge } from './agenda-state-badge';
import { formatAgendaItemTime } from './agenda-format';

export interface AgendaItemButtonProps {
  item: AgendaItem;
  timezone: string;
  locale?: string;
  onOpen: (item: AgendaItem) => void;
  className?: string;
}

/**
 * Ligne cliquable d'un élément d'agenda : état, titre, heure locale et
 * nature. Utilisée par la vue semaine et le panneau du jour sélectionné.
 */
export function AgendaItemButton({
  item,
  timezone,
  locale = 'fr-FR',
  onOpen,
  className,
}: AgendaItemButtonProps) {
  const time = formatAgendaItemTime(item.date, timezone, locale);
  return (
    <Button
      type="button"
      variant="ghost"
      tone="neutral"
      size="auto"
      spacing="sm"
      onClick={() => onOpen(item)}
      className={cn(
        'h-auto w-full min-w-0 items-start justify-start rounded-lg border border-border/50 bg-card py-2 text-left whitespace-normal hover:bg-secondary/60',
        className
      )}
    >
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex min-w-0 items-center gap-1.5">
          <AgendaStateBadge state={item.state} />
          <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">
            {item.title}
          </span>
        </span>
        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 type-size-xs text-muted-foreground">
          {time ? <span className="tabular-nums">{time}</span> : null}
          <span>{agendaKindLabel(item.kind)}</span>
          {item.publisherName ? <span className="truncate">{item.publisherName}</span> : null}
        </span>
      </span>
    </Button>
  );
}

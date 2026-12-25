'use client';

import { useRef, type KeyboardEvent } from 'react';
import {
  addAgendaMonths,
  addCivilDays,
  agendaMonthLabel,
  agendaWeekdayLabels,
  buildAgendaMonthGrid,
  civilDateKey,
  daysInAgendaMonth,
  formatAgendaCivilDate,
  parseCivilDateKey,
  startOfAgendaWeek,
  type AgendaItem,
  type AgendaWeekStart,
  type CivilDate,
} from '@qoe/config';
import { cn } from '@qoe/utils/cn';
import { t } from '@lingui/core/macro';
import { Button } from '../primitives/button/button';
import { AGENDA_STATE_META } from './agenda-state-badge';

export interface AgendaMonthGridProps {
  year: number;
  month: number;
  weekStart: AgendaWeekStart;
  locale: string;
  todayKey: string;
  selectedKey: string | null;
  itemsByDay: Record<string, AgendaItem[]>;
  onSelectDay: (key: string) => void;
  onOpenItem: (item: AgendaItem) => void;
  maxVisibleItems?: number;
  className?: string;
}

/**
 * Grille mensuelle de l'agenda éditorial (6 semaines, début de semaine
 * configurable). Navigation clavier : flèches (±1 jour / ±7 jours), Début/Fin
 * de semaine, Page précédente/suivante pour changer de mois, Entrée sur un
 * élément pour l'ouvrir. Sur petit écran, les titres laissent place à des
 * pastilles d'état colorées ; le détail du jour s'affiche sous le calendrier.
 */
export function AgendaMonthGrid({
  year,
  month,
  weekStart,
  locale,
  todayKey,
  selectedKey,
  itemsByDay,
  onSelectDay,
  onOpenItem,
  maxVisibleItems = 2,
  className,
}: AgendaMonthGridProps) {
  const gridRef = useRef<HTMLDivElement>(null);
  const weekdays = agendaWeekdayLabels(weekStart, locale, 'short');
  const days = buildAgendaMonthGrid(year, month, weekStart);
  const weeks = Array.from({ length: 6 }, (_, index) => days.slice(index * 7, index * 7 + 7));
  const monthTitle = agendaMonthLabel(year, month, locale);

  const focusDay = (key: string) => {
    if (typeof window === 'undefined') return;
    window.requestAnimationFrame(() => {
      gridRef.current?.querySelector<HTMLElement>(`[data-day-key="${key}"]`)?.focus();
    });
  };

  const moveTo = (target: CivilDate) => {
    const key = civilDateKey(target);
    onSelectDay(key);
    focusDay(key);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement | null;
    if (target?.closest('[data-agenda-item]')) return;
    const base = parseCivilDateKey(selectedKey ?? todayKey) ?? { year, month, day: 1 };
    switch (event.key) {
      case 'ArrowLeft':
        event.preventDefault();
        moveTo(addCivilDays(base, -1));
        return;
      case 'ArrowRight':
        event.preventDefault();
        moveTo(addCivilDays(base, 1));
        return;
      case 'ArrowUp':
        event.preventDefault();
        moveTo(addCivilDays(base, -7));
        return;
      case 'ArrowDown':
        event.preventDefault();
        moveTo(addCivilDays(base, 7));
        return;
      case 'Home':
        event.preventDefault();
        moveTo(startOfAgendaWeek(base, weekStart));
        return;
      case 'End':
        event.preventDefault();
        moveTo(addCivilDays(startOfAgendaWeek(base, weekStart), 6));
        return;
      case 'PageUp': {
        event.preventDefault();
        const prev = addAgendaMonths(base.year, base.month, -1);
        moveTo({ ...prev, day: Math.min(base.day, daysInAgendaMonth(prev.year, prev.month)) });
        return;
      }
      case 'PageDown': {
        event.preventDefault();
        const next = addAgendaMonths(base.year, base.month, 1);
        moveTo({ ...next, day: Math.min(base.day, daysInAgendaMonth(next.year, next.month)) });
        return;
      }
      default:
    }
  };

  return (
    <div
      ref={gridRef}
      role="grid"
      aria-label={monthTitle}
      onKeyDown={handleKeyDown}
      className={cn('overflow-hidden rounded-panel border border-border/60 bg-card', className)}
    >
      <div role="row" className="grid grid-cols-7 border-b border-border/60 bg-muted/20">
        {weekdays.map((label, index) => (
          <div
            key={`${label}-${index}`}
            role="columnheader"
            className="truncate px-1 py-2 text-center type-size-micro font-medium tracking-wide text-muted-foreground uppercase"
          >
            {label}
          </div>
        ))}
      </div>

      {weeks.map((week, weekIndex) => (
        <div
          key={weekIndex}
          role="row"
          className="grid grid-cols-7 border-b border-border/40 last:border-b-0"
        >
          {week.map((day) => {
            const key = civilDateKey(day);
            const inMonth = day.year === year && day.month === month;
            const items = itemsByDay[key] ?? [];
            const selected = selectedKey === key;
            const isToday = todayKey === key;
            const dayLabel = formatAgendaCivilDate(day, locale, {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
            });
            return (
              <div
                key={key}
                role="gridcell"
                aria-selected={selected}
                data-day-cell={key}
                className={cn(
                  'flex min-h-20 min-w-0 flex-col gap-1 border-r border-border/40 p-1 last:border-r-0 sm:min-h-28 sm:p-1.5',
                  !inMonth && 'bg-muted/20',
                  selected && 'bg-primary/5'
                )}
              >
                <Button
                  type="button"
                  variant="ghost"
                  tone="neutral"
                  size="xs"
                  spacing="xs"
                  data-day-key={key}
                  aria-pressed={selected}
                  aria-current={isToday ? 'date' : undefined}
                  aria-label={
                    items.length > 0
                      ? t`${dayLabel}, ${items.length} élément(s)`
                      : t`${dayLabel}, rien de prévu`
                  }
                  onClick={() => onSelectDay(key)}
                  className={cn(
                    'w-full justify-start tabular-nums',
                    inMonth ? 'text-foreground' : 'text-muted-foreground',
                    isToday && 'bg-primary/10 font-semibold text-primary hover:bg-primary/15',
                    selected && !isToday && 'bg-secondary font-semibold'
                  )}
                >
                  {day.day}
                </Button>

                <div className="hidden min-w-0 flex-col gap-0.5 sm:flex">
                  {items.slice(0, maxVisibleItems).map((item) => (
                    <Button
                      key={`${item.kind}-${item.id}`}
                      type="button"
                      data-agenda-item={item.id}
                      variant="soft"
                      tone={AGENDA_STATE_META[item.state].tone}
                      size="xs"
                      spacing="xs"
                      title={item.title}
                      onClick={(event) => {
                        event.stopPropagation();
                        onOpenItem(item);
                      }}
                      className="w-full min-w-0 justify-start"
                    >
                      <span className="min-w-0 truncate">{item.title}</span>
                    </Button>
                  ))}
                  {items.length > maxVisibleItems ? (
                    <Button
                      type="button"
                      variant="ghost"
                      tone="neutral"
                      size="xs"
                      spacing="xs"
                      onClick={() => onSelectDay(key)}
                      className="justify-start text-muted-foreground"
                    >
                      {t`+ ${items.length - maxVisibleItems} autre(s)`}
                    </Button>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-0.5 sm:hidden" aria-hidden="true">
                  {items.slice(0, 4).map((item) => (
                    <span
                      key={`${item.kind}-${item.id}`}
                      className={cn('size-1.5 rounded-full', AGENDA_STATE_META[item.state].dot)}
                    />
                  ))}
                  {items.length > 4 ? (
                    <span className="type-size-micro text-muted-foreground">
                      +{items.length - 4}
                    </span>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

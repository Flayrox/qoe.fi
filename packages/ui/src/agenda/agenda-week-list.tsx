'use client';

import { civilDateKey, formatAgendaCivilDate, type AgendaItem, type CivilDate } from '@qoe/config';
import { cn } from '@qoe/utils/cn';
import { t } from '@lingui/core/macro';
import { Badge } from '../primitives/badge/badge';
import { Button } from '../primitives/button/button';
import { AgendaItemButton } from './agenda-item-button';

export interface AgendaWeekListProps {
  days: CivilDate[];
  locale: string;
  todayKey: string;
  timezone: string;
  itemsByDay: Record<string, AgendaItem[]>;
  onOpenItem: (item: AgendaItem) => void;
  onShowMonthDay?: (key: string) => void;
  className?: string;
}

/**
 * Vue liste de la semaine : sept sections journalières (début de semaine
 * configurable), chacune listant ses éléments ou « rien de prévu ».
 */
export function AgendaWeekList({
  days,
  locale,
  todayKey,
  timezone,
  itemsByDay,
  onOpenItem,
  onShowMonthDay,
  className,
}: AgendaWeekListProps) {
  return (
    <div className={cn('flex flex-col gap-3', className)}>
      {days.map((day) => {
        const key = civilDateKey(day);
        const items = itemsByDay[key] ?? [];
        const isToday = todayKey === key;
        const label = formatAgendaCivilDate(day, locale, {
          weekday: 'long',
          day: 'numeric',
          month: 'long',
        });
        return (
          <section
            key={key}
            aria-label={label}
            data-agenda-day={key}
            className={cn(
              'rounded-xl border border-border/50 bg-card p-4',
              isToday && 'border-primary/40'
            )}
          >
            <header className="mb-2.5 flex items-center justify-between gap-2">
              <h3 className="flex min-w-0 items-center gap-2 text-sm font-semibold text-foreground capitalize">
                <span className="truncate">{label}</span>
                {isToday ? (
                  <Badge variant="soft" tone="brand" size="xs" className="normal-case">
                    {t`Aujourd'hui`}
                  </Badge>
                ) : null}
              </h3>
              {onShowMonthDay ? (
                <Button
                  type="button"
                  variant="link"
                  tone="neutral"
                  size="xs"
                  onClick={() => onShowMonthDay(key)}
                  className="shrink-0"
                >
                  {t`Voir dans le mois`}
                </Button>
              ) : null}
            </header>

            {items.length === 0 ? (
              <p className="type-size-xs text-muted-foreground">{t`Rien de prévu ce jour.`}</p>
            ) : (
              <div className="flex flex-col gap-1.5">
                {items.map((item) => (
                  <AgendaItemButton
                    key={`${item.kind}-${item.id}`}
                    item={item}
                    timezone={timezone}
                    locale={locale}
                    onOpen={onOpenItem}
                  />
                ))}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

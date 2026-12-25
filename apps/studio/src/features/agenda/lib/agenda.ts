import { agendaDateKey, formatAgendaCivilDate, type AgendaItem, type CivilDate } from '@qoe/config';

/** Regroupe les éléments de l'agenda par jour civil dans le fuseau choisi. */
export function groupAgendaItemsByDay(
  items: AgendaItem[],
  timezone: string
): Record<string, AgendaItem[]> {
  const grouped: Record<string, AgendaItem[]> = {};
  for (const item of items) {
    const key = agendaDateKey(item.date, timezone);
    if (!key) continue;
    (grouped[key] ??= []).push(item);
  }
  for (const key of Object.keys(grouped)) {
    grouped[key].sort((a, b) => {
      const diff = new Date(a.date).getTime() - new Date(b.date).getTime();
      return diff !== 0 ? diff : a.id.localeCompare(b.id);
    });
  }
  return grouped;
}

/** « 21 – 27 déc. 2026 » (ou avec les deux mois si la semaine chevauche). */
export function formatAgendaWeekRange(days: CivilDate[], locale: string): string {
  if (days.length === 0) return '';
  const first = days[0];
  const last = days[days.length - 1];
  if (first.year === last.year && first.month === last.month) {
    const start = formatAgendaCivilDate(first, locale, { day: 'numeric' });
    const end = formatAgendaCivilDate(last, locale, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
    return `${start} – ${end}`;
  }
  const start = formatAgendaCivilDate(first, locale, { day: 'numeric', month: 'short' });
  const end = formatAgendaCivilDate(last, locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  return `${start} – ${end}`;
}

export function isEntryItem(item: AgendaItem): boolean {
  return item.kind === 'idea' || item.kind === 'deadline';
}

/**
 * Un article peut être programmé (ou reporté) si l'utilisateur peut publier
 * et que l'article n'est pas en ligne ; une pensée uniquement quand elle est
 * brouillon ou déjà programmée (une pensée publiée ne se replanifie pas).
 */
export function canScheduleAgendaItem(item: AgendaItem, canPublishArticles: boolean): boolean {
  if (item.kind === 'article') {
    return canPublishArticles && (item.state === 'draft' || item.state === 'scheduled');
  }
  if (item.kind === 'thought') {
    return item.state === 'draft' || item.state === 'scheduled';
  }
  return false;
}

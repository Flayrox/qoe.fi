/** Heure locale `HH:mm` d'un instant dans le fuseau de l'agenda. */
export function formatAgendaItemTime(
  value: string | Date,
  timeZone: string,
  locale: string
): string | null {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  try {
    return new Intl.DateTimeFormat(locale, {
      hour: '2-digit',
      minute: '2-digit',
      timeZone,
    }).format(date);
  } catch {
    try {
      return new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(date);
    } catch {
      return null;
    }
  }
}

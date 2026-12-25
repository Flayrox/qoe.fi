// =====================================================================
// 🗓️ Studio mobile — formatage localisé partagé (zéro 'fr-FR' en dur)
// =====================================================================

import { formatDate, formatDateTime, formatCompactCount, timeAgoCompact } from '@qoe/formatters';
import { getI18n } from '@qoe/i18n/core';

/** Locale active issue du singleton Lingui partagé (`fr` par défaut). */
export function getActiveLocale(): string {
  const locale = getI18n().locale?.trim();
  return locale || 'fr';
}

/** Formate un montant en centimes dans la locale active (tabular-nums). */
export function formatStudioCurrency(cents: number, currency = 'EUR'): string {
  const value = Number.isFinite(cents) ? cents / 100 : 0;
  const code = currency && currency.length === 3 ? currency.toUpperCase() : 'EUR';
  const locale = getActiveLocale();
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: code,
      maximumFractionDigits: value % 1 === 0 ? 0 : 2,
    }).format(value);
  } catch {
    return `${value.toFixed(value % 1 === 0 ? 0 : 2)} ${code}`;
  }
}

/** Compteur compact localisé (`1,2 k` / `1.2k`) pour KPIs. */
export function formatStudioCount(count: number | null | undefined): string {
  if (typeof count !== 'number' || !Number.isFinite(count)) return '0';
  return formatCompactCount(count, { locale: getActiveLocale() });
}

/** Date courte localisée (ex. « 14 avr. 2026 » / « Apr 14, 2026 »). */
export function formatStudioDay(value?: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return formatDate(date, { day: 'numeric', month: 'short', year: 'numeric' }, getActiveLocale());
}

/** Date et heure localisées (ex. « 14 avr. 2026, 09:30 »). */
export function formatStudioDateTime(value?: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return formatDateTime(date, undefined, getActiveLocale());
}

/** Temps relatif ultra-compact localisé (`2m`, `4h`, `3j`/`3d`, `12 avr.`). */
export function formatStudioRelative(value?: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return timeAgoCompact(date, { locale: getActiveLocale() });
}

/** Date complète localisée (utilisée pour les métadonnées d'audit/clés). */
export function formatStudioDateOrDash(value?: string | null): string {
  if (!value) return '—';
  const formatted = formatStudioDay(value);
  return formatted || '—';
}

/** Date et heure localisées avec repli « — ». */
export function formatStudioDateTimeOrDash(value?: string | null): string {
  if (!value) return '—';
  const formatted = formatStudioDateTime(value);
  return formatted || '—';
}

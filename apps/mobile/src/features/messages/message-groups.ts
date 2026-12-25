// =====================================================================
// 💬 message-groups.ts — Helpers purs de messagerie directe
// =====================================================================
// - Groupement des bulles consécutives du même auteur (< 3 min) :
//   écart réduit à 2px et coins adaptatifs (18px extérieur, 5px empilé).
// - Séparateurs de date centrés localisés (zéro locale figée en dur).
// - Filtrage instantané des conversations par nom, handle ou extrait.
// =====================================================================

import { formatDate } from '@qoe/formatters';
import type { Conversation, DirectMessage } from '@qoe/sdk/mobile';

/** Fenêtre de regroupement de bulles consécutives du même auteur (3 min). */
export const BUBBLE_GROUP_WINDOW_MS = 3 * 60 * 1000;
export const BUBBLE_RADIUS_OUTER = 18;
export const BUBBLE_RADIUS_STACKED = 5;
export const BUBBLE_GAP_GROUPED = 2;
export const BUBBLE_GAP_SEPARATED = 10;

export type BubbleGroupPosition = 'single' | 'top' | 'middle' | 'bottom';

export interface BubbleRadii {
  borderTopLeftRadius: number;
  borderTopRightRadius: number;
  borderBottomLeftRadius: number;
  borderBottomRightRadius: number;
}

export interface BubbleMeta {
  position: BubbleGroupPosition;
  groupedWithAbove: boolean;
  groupedWithBelow: boolean;
  showDateSeparator: boolean;
  gapTop: number;
  radii: BubbleRadii;
}

function toDate(iso: string | Date): Date | null {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  if (!d || Number.isNaN(d.getTime())) return null;
  return d;
}

export function isSameCalendarDay(a: string | Date, b: string | Date): boolean {
  const da = toDate(a);
  const db = toDate(b);
  if (!da || !db) return false;
  return (
    da.getFullYear() === db.getFullYear() &&
    da.getMonth() === db.getMonth() &&
    da.getDate() === db.getDate()
  );
}

/**
 * Calcule si deux messages consécutifs (chronologiquement `older` puis `newer`)
 * appartiennent au même groupe visuel : même expéditeur, même jour, < 3 min.
 */
export function areMessagesGrouped(
  older: DirectMessage,
  newer: DirectMessage,
  isMine: (m: DirectMessage) => boolean,
  windowMs: number = BUBBLE_GROUP_WINDOW_MS
): boolean {
  if (isMine(older) !== isMine(newer)) return false;
  if (!isSameCalendarDay(older.createdAt, newer.createdAt)) return false;
  const tOlder = toDate(older.createdAt)?.getTime();
  const tNewer = toDate(newer.createdAt)?.getTime();
  if (tOlder === undefined || tNewer === undefined) return false;
  const delta = Math.abs(tNewer - tOlder);
  return delta < windowMs;
}

export function resolveBubbleRadii(mine: boolean, position: BubbleGroupPosition): BubbleRadii {
  const outer = BUBBLE_RADIUS_OUTER;
  const stacked = BUBBLE_RADIUS_STACKED;

  if (position === 'single') {
    return {
      borderTopLeftRadius: outer,
      borderTopRightRadius: outer,
      borderBottomLeftRadius: outer,
      borderBottomRightRadius: outer,
    };
  }

  if (mine) {
    return {
      borderTopLeftRadius: outer,
      borderBottomLeftRadius: outer,
      borderTopRightRadius: position === 'middle' || position === 'bottom' ? stacked : outer,
      borderBottomRightRadius: position === 'top' || position === 'middle' ? stacked : outer,
    };
  }

  return {
    borderTopRightRadius: outer,
    borderBottomRightRadius: outer,
    borderTopLeftRadius: position === 'middle' || position === 'bottom' ? stacked : outer,
    borderBottomLeftRadius: position === 'top' || position === 'middle' ? stacked : outer,
  };
}

/**
 * Résout la position de groupe, les rayons de coins et l'affichage du
 * séparateur de date pour un message dans une liste **inversée** (index 0 =
 * le plus récent, visuellement en bas de l'écran).
 */
export function resolveBubbleMeta(
  invertedMessages: readonly DirectMessage[],
  index: number,
  isMine: (m: DirectMessage) => boolean,
  windowMs: number = BUBBLE_GROUP_WINDOW_MS
): BubbleMeta {
  const current = invertedMessages[index];
  const older = invertedMessages[index + 1]; // visuellement AU-DESSUS
  const newer = invertedMessages[index - 1]; // visuellement EN-DESSOUS
  const mine = isMine(current);

  const groupedWithAbove = older ? areMessagesGrouped(older, current, isMine, windowMs) : false;
  const groupedWithBelow = newer ? areMessagesGrouped(current, newer, isMine, windowMs) : false;
  const showDateSeparator = !older || !isSameCalendarDay(older.createdAt, current.createdAt);

  let position: BubbleGroupPosition = 'single';
  if (groupedWithAbove && groupedWithBelow) position = 'middle';
  else if (groupedWithAbove) position = 'bottom';
  else if (groupedWithBelow) position = 'top';

  return {
    position,
    groupedWithAbove,
    groupedWithBelow,
    showDateSeparator,
    gapTop: groupedWithAbove ? BUBBLE_GAP_GROUPED : BUBBLE_GAP_SEPARATED,
    radii: resolveBubbleRadii(mine, position),
  };
}

/**
 * Libellé centré du séparateur de date d'un fil de conversation :
 * `Aujourd'hui`, `Hier`, puis date localisée selon la locale active.
 */
export function formatMessageDateSeparator(
  iso: string | Date,
  options: {
    locale: string;
    todayLabel: string;
    yesterdayLabel: string;
    now?: number | Date;
  }
): string {
  const date = toDate(iso);
  if (!date) return '';
  const nowDate = options.now
    ? typeof options.now === 'number'
      ? new Date(options.now)
      : options.now
    : new Date();

  if (isSameCalendarDay(date, nowDate)) return options.todayLabel;

  const yesterday = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate() - 1);
  if (isSameCalendarDay(date, yesterday)) return options.yesterdayLabel;

  const sameYear = date.getFullYear() === nowDate.getFullYear();
  return formatDate(
    date,
    sameYear
      ? { day: 'numeric', month: 'long' }
      : { day: 'numeric', month: 'long', year: 'numeric' },
    options.locale
  );
}

/** Formate l'heure courte (`14:32` / `2:32 PM`) selon la locale active. */
export function formatMessageClock(iso: string | Date, locale: string): string {
  return formatDate(iso, { hour: '2-digit', minute: '2-digit' }, locale);
}

/**
 * Filtre en direct une liste de conversations par nom, `@handle` ou extrait
 * du dernier message.
 */
export function filterConversations(
  conversations: readonly Conversation[],
  rawQuery: string
): Conversation[] {
  const normalized = rawQuery.trim().toLowerCase();
  if (!normalized) return [...conversations];
  const handleQuery = normalized.replace(/^@/, '');

  return conversations.filter((conv) => {
    const name = conv.participant.name?.toLowerCase() ?? '';
    const username = conv.participant.username?.toLowerCase() ?? '';
    const lastContent = conv.lastMessage?.content?.toLowerCase() ?? '';
    return (
      name.includes(normalized) ||
      (handleQuery.length > 0 && username.includes(handleQuery)) ||
      lastContent.includes(normalized)
    );
  });
}

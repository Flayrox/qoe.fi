// =====================================================================
// 🛟 support-helpers.ts — Helpers purs pour /support
// =====================================================================

import { formatDate } from '@qoe/formatters';
import { getI18n } from '@qoe/i18n/core';
import { SUPPORT_KINDS_LABELS, type SupportArticle, type SupportKind } from '@qoe/sdk/mobile';

export type SupportTab = 'tickets' | 'help';
export type SupportStatusTone = 'warning' | 'info' | 'success' | 'neutral';

export function getActiveSupportLocale(): string {
  const locale = getI18n().locale?.trim();
  return locale?.toLowerCase().startsWith('en') ? 'en' : 'fr';
}

export function formatSupportDate(iso?: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return formatDate(
    date,
    { day: 'numeric', month: 'short', year: 'numeric' },
    getActiveSupportLocale()
  );
}

export function supportKindLabel(kind: string): string {
  if (kind in SUPPORT_KINDS_LABELS) {
    return SUPPORT_KINDS_LABELS[kind as SupportKind];
  }
  return kind;
}

export function supportStatusTone(status: string): SupportStatusTone {
  switch (status) {
    case 'open':
      return 'warning';
    case 'under_review':
      return 'info';
    case 'closed':
      return 'neutral';
    default:
      return 'neutral';
  }
}

export function localizedSupportArticle(article: SupportArticle, locale: string) {
  const isEn = locale.toLowerCase().startsWith('en');
  return {
    title: (isEn ? article.titleEn : article.titleFr) || article.titleFr || article.titleEn,
    body: (isEn ? article.bodyEn : article.bodyFr) || article.bodyFr || article.bodyEn,
  };
}

export function canSubmitSupportTicket(subject: string, message: string): boolean {
  return subject.trim().length >= 5 && subject.trim().length <= 200 && message.trim().length >= 1;
}

// =====================================================================
// 🧮 article-editor-helpers.ts — Helpers purs de l'éditeur d'articles
// =====================================================================

import type { StudioArticle } from '@qoe/sdk/mobile';

import type { ArticleDraftForm } from '@/features/studio/article-draft';
import { t } from '@/lib/i18n';
import { platformHostname } from '@/lib/links';

export function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function toDateInput(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function toTimeInput(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

export function defaultFutureDate(): Date {
  const next = new Date(Date.now() + 60 * 60 * 1000);
  next.setMinutes(0, 0, 0);
  if (next.getTime() <= Date.now() + 5 * 60 * 1000) {
    next.setHours(next.getHours() + 1);
  }
  return next;
}

export function dateFromScheduleStrings(dateValue: string, timeValue: string): Date {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateValue.trim());
  const timeMatch = /^(\d{2}):(\d{2})$/.exec(timeValue.trim());
  if (!dateMatch) return defaultFutureDate();
  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  const hours = timeMatch ? Number(timeMatch[1]) : 9;
  const minutes = timeMatch ? Number(timeMatch[2]) : 0;
  const parsed = new Date(year, month - 1, day, hours, minutes, 0, 0);
  return Number.isNaN(parsed.getTime()) ? defaultFutureDate() : parsed;
}

export function formatScheduledLabel(value: string | Date | null | undefined): string {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return typeof value === 'string' ? value : '';
  try {
    return new Intl.DateTimeFormat(undefined, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return `${pad2(date.getDate())}/${pad2(date.getMonth() + 1)}/${date.getFullYear()} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
  }
}

export function slugifyTitle(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)+/g, '')
    .slice(0, 120);
}

export function looksLikeNetworkError(message: string): boolean {
  return /(r[ée]seau|network|fetch|timeout|d[ée]lai|abort|connexion|offline|joindre|r[ée]pond|indisponible)/i.test(
    message
  );
}

export function countArticleWords(source: string): number {
  const cleaned = source
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_~`]/g, ' ')
    .trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter(Boolean).length;
}

export function estimateReadingMinutes(wordCount: number): number {
  if (wordCount <= 0) return 0;
  return Math.max(1, Math.round(wordCount / 220));
}

export interface ArticleMeta {
  published: boolean;
  status: string;
  scheduledAt: string | null;
  hasUnpublishedChanges: boolean;
  slug: string;
  seoTitle: string | null;
}

export function metaFromArticle(article: StudioArticle): ArticleMeta {
  return {
    published: Boolean(article.published),
    status: article.status || (article.published ? 'PUBLISHED' : 'DRAFT'),
    scheduledAt: article.scheduledAt ?? null,
    hasUnpublishedChanges: Boolean(article.hasUnpublishedChanges),
    slug: article.slug,
    seoTitle: article.seoTitle ?? null,
  };
}

export function formFromArticle(article: StudioArticle): ArticleDraftForm {
  const scheduledAt = article.scheduledAt;
  return {
    title: article.title ?? '',
    chapo: article.seoDescription ?? '',
    content: article.content ?? '',
    imageUrl: article.imageUrl ?? null,
    categoryId: article.categoryId ?? article.category?.id ?? null,
    isPremium: Boolean(article.isPremium),
    scheduleDate: scheduledAt ? toDateInput(scheduledAt) : '',
    scheduleTime: scheduledAt ? toTimeInput(scheduledAt) : '',
  };
}

/** Détecte un collage contenant du Markdown structuré pour proposer l'aperçu. */
export function looksLikeMarkdownPaste(previous: string, next: string): boolean {
  if (next.length - previous.length < 6) return false;
  return /(\*\*[^*\n]+\*\*|__[^_\n]+__|\[[^\]\n]+\]\([^)\n]+\)|^#{1,6}\s|^>\s|^[-*]\s|`[^`\n]+`)/m.test(
    next
  );
}

/** Libellé lisible d'une raison de version (`ArticleSnapshotItem.reason`). */
export function snapshotReasonLabel(reason: string): string {
  switch (reason) {
    case 'INITIAL':
      return t('studio.snapshot_reason_initial', 'Version initiale');
    case 'PUBLISHED':
      return t('studio.snapshot_reason_published', 'Publication');
    case 'BEFORE_RESTORE':
      return t('studio.snapshot_reason_before_restore', 'Avant restauration');
    case 'BEFORE_REVOCATION':
      return t('studio.snapshot_reason_before_revocation', 'Avant retrait');
    case 'AUTHOR_SWITCH':
      return t('studio.snapshot_reason_author_switch', 'Changement d’auteur');
    case 'MANUAL':
      return t('studio.snapshot_reason_manual', 'Sauvegarde manuelle');
    default:
      return t('studio.snapshot_reason_auto', 'Enregistrement');
  }
}

/** Libellé lisible d'un événement du journal (`ArticleEventItem.type`). */
export function articleEventLabel(type: string): string {
  switch (type) {
    case 'CREATED':
      return t('studio.event_created', 'Créé');
    case 'PUBLISHED':
      return t('studio.event_published', 'Publié');
    case 'LIVE_UPDATED':
      return t('studio.event_live_updated', 'Mis à jour en ligne');
    case 'UNPUBLISHED':
      return t('studio.event_unpublished', 'Dépublié');
    case 'SCHEDULED':
      return t('studio.event_scheduled', 'Programmé');
    case 'RESCHEDULED':
      return t('studio.event_rescheduled', 'Reprogrammé');
    case 'SCHEDULE_CANCELLED':
      return t('studio.event_schedule_cancelled', 'Programmation annulée');
    case 'SCHEDULED_PUBLISHED':
      return t('studio.event_scheduled_published', 'Publié automatiquement');
    case 'SUBMITTED':
      return t('studio.event_submitted', 'Soumis en relecture');
    case 'APPROVED':
      return t('studio.event_approved', 'Approuvé');
    case 'REJECTED':
      return t('studio.event_rejected', 'Refusé');
    default:
      return type;
  }
}

/** URL publique d'un lien d'invitation de collaboration (hôte configurable). */
export function collaborationInviteUrl(token: string): string {
  const host = platformHostname() ?? 'qoe.fi';
  const studioHost = host.startsWith('studio.') ? host : `studio.${host}`;
  return `https://${studioHost}/collaborate/join?token=${encodeURIComponent(token)}`;
}

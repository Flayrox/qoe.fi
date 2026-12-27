// =====================================================================
// 🧮 article-editor-helpers.ts — Helpers purs de l'éditeur d'articles
// =====================================================================

import type { StudioArticle } from '@qoe/sdk/mobile';

import type { ArticleDraftForm } from '@/features/studio/article-draft';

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

export function countArticleWords(markdown: string): number {
  const cleaned = markdown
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

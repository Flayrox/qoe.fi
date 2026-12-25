// =====================================================================
// 📬 admin-email-data — lecture de la santé e-mail et des suppressions
// =====================================================================
// Les lectures passent par `readOr` : un échec rend `{ ok: false }`, jamais
// des zéros silencieux. L'écran distingue donc « rien à signaler » de
// « mesures illisibles ».
// =====================================================================

import { goFetch } from '@qoe/sdk/actions/utils/go-client';
import { readOr, type Read } from '@/lib/read-result';

export type EmailAlertLevel = 'none' | 'warning' | 'critical';

export interface EmailHealthSummary {
  windowDays: number;
  windowStart: string;
  sent: number;
  delivered: number;
  hardBounces: number;
  softBounces: number;
  complaints: number;
  bounceRate: number;
  complaintRate: number;
  bounceThreshold: number;
  complaintThreshold: number;
  bounceAlert: EmailAlertLevel;
  complaintAlert: EmailAlertLevel;
  pausedSubscribers: number;
  suppressedAddresses: number;
  suppressedRows: number;
  clicks: number;
  clickedEmails: number;
  topLinks: EmailTopLink[];
}

export interface EmailTopLink {
  url: string;
  clicks: number;
  uniqueRecipients: number;
}

export interface EmailSuppressionItem {
  id: string;
  email: string;
  scope: string;
  publisherId: string;
  publisherName: string;
  reason: string;
  source: string;
  createdAt: string;
}

export interface EmailSuppressionList {
  items: EmailSuppressionItem[];
  total: number;
}

function toNumber(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function toAlertLevel(value: unknown): EmailAlertLevel {
  return value === 'warning' || value === 'critical' ? value : 'none';
}

function toText(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/** Synthèse santé e-mail (30 jours) : envois, rebonds, plaintes, pauses, suppressions. */
export async function getAdminEmailHealth(): Promise<Read<EmailHealthSummary>> {
  return readOr('la santé des e-mails', async () => {
    const raw = await goFetch<Partial<EmailHealthSummary>>('/v1/admin/email-health');
    return {
      windowDays: toNumber(raw.windowDays) || 30,
      windowStart: toText(raw.windowStart),
      sent: toNumber(raw.sent),
      delivered: toNumber(raw.delivered),
      hardBounces: toNumber(raw.hardBounces),
      softBounces: toNumber(raw.softBounces),
      complaints: toNumber(raw.complaints),
      bounceRate: toNumber(raw.bounceRate),
      complaintRate: toNumber(raw.complaintRate),
      bounceThreshold: toNumber(raw.bounceThreshold) || 0.02,
      complaintThreshold: toNumber(raw.complaintThreshold) || 0.001,
      bounceAlert: toAlertLevel(raw.bounceAlert),
      complaintAlert: toAlertLevel(raw.complaintAlert),
      pausedSubscribers: toNumber(raw.pausedSubscribers),
      suppressedAddresses: toNumber(raw.suppressedAddresses),
      suppressedRows: toNumber(raw.suppressedRows),
      clicks: toNumber(raw.clicks),
      clickedEmails: toNumber(raw.clickedEmails),
      topLinks: Array.isArray(raw.topLinks)
        ? raw.topLinks.map((link) => ({
            url: toText(link?.url),
            clicks: toNumber(link?.clicks),
            uniqueRecipients: toNumber(link?.uniqueRecipients),
          }))
        : [],
    };
  });
}

/** Liste de suppression (filtrée par adresse si `query` est fourni). */
export async function getAdminEmailSuppressions(query = ''): Promise<Read<EmailSuppressionList>> {
  return readOr('la liste de suppression e-mail', async () => {
    const q = query.trim();
    const suffix = q ? `&q=${encodeURIComponent(q)}` : '';
    const raw = await goFetch<{ items?: Partial<EmailSuppressionItem>[] | null; total?: number }>(
      `/v1/admin/email-health/suppressions?limit=200${suffix}`
    );
    const items = Array.isArray(raw.items)
      ? raw.items.map((item) => ({
          id: toText(item.id),
          email: toText(item.email),
          scope: toText(item.scope) || 'global',
          publisherId: toText(item.publisherId),
          publisherName: toText(item.publisherName),
          reason: toText(item.reason),
          source: toText(item.source),
          createdAt: toText(item.createdAt),
        }))
      : [];
    return {
      items,
      total: typeof raw.total === 'number' ? raw.total : items.length,
    };
  });
}

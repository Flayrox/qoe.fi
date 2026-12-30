// =====================================================================
// 🛡️ admin-email-moderation-data — lectures de la modération e-mail
// =====================================================================
// Les lectures passent par `readOr` : un échec rend `{ ok: false }`, jamais
// une liste vide silencieuse. L'écran distingue donc « rien à faire » de
// « lecture impossible ».
// =====================================================================

import { goFetch } from '@qoe/sdk/actions/utils/go-client';
import { readOr, type Read } from '@/lib/read-result';

export interface EmailPublisherState {
  publisherId: string;
  name: string;
  slug: string;
  bulkEnabled: boolean;
  suspended: boolean;
  suspendedReason: string;
  suspendedAt: string;
  requiresReview: boolean;
  trusted: boolean;
  dailyCapOverride?: number | null;
  campaignCapOverride?: number | null;
  dailyCap: number;
  campaignCap: number;
  sentToday: number;
  sent30d: number;
  subscribers: number;
  hardBounces: number;
  softBounces?: number;
  complaints: number;
  pendingReviews: number;
}

export interface PendingNewsletterReview {
  id: string;
  publisherId: string;
  publisherName: string;
  publisherSlug: string;
  subject: string;
  status: string;
  reviewStatus: string;
  reviewNote: string;
  reviewedBy: string;
  reviewedAt: string;
  createdAt: string;
}

export interface EmailModerationLogEntry {
  id: string;
  publisherId: string;
  actorId: string;
  action: string;
  detail: Record<string, unknown>;
  createdAt: string;
}

export interface EmailCapTier {
  maxAgeDays: number;
  minAgeDays: number;
  minDelivered: number;
  maxBadRate?: number;
  dailyCap: number;
  campaignCap: number;
}

export interface EmailPolicySettings {
  caps: { tiers: EmailCapTier[] };
  requireFirstNewsletterApproval: boolean;
  forbiddenNames: string[];
  retention: { emailTracesMonths: number; notificationDays: number };
  webhookStaleHours: number;
}

function toText(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function toNumber(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function toBool(value: unknown, fallback = false): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function optNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** État e-mail de toutes les publications (plafonds effectifs, rebonds, plaintes). */
export async function getAdminEmailPublishers(query = ''): Promise<Read<EmailPublisherState[]>> {
  return readOr('les publications e-mail', async () => {
    const q = query.trim();
    const suffix = q ? `?q=${encodeURIComponent(q)}` : '';
    const raw = await goFetch<{ items?: Partial<EmailPublisherState>[] | null }>(
      `/v1/admin/email/publishers${suffix}`
    );
    const items = Array.isArray(raw.items) ? raw.items : [];
    return items.map((item) => ({
      publisherId: toText(item.publisherId),
      name: toText(item.name),
      slug: toText(item.slug),
      bulkEnabled: toBool(item.bulkEnabled, true),
      suspended: toBool(item.suspended),
      suspendedReason: toText(item.suspendedReason),
      suspendedAt: toText(item.suspendedAt),
      requiresReview: toBool(item.requiresReview, true),
      trusted: toBool(item.trusted),
      dailyCapOverride: optNumber(item.dailyCapOverride),
      campaignCapOverride: optNumber(item.campaignCapOverride),
      dailyCap: toNumber(item.dailyCap),
      campaignCap: toNumber(item.campaignCap),
      sentToday: toNumber(item.sentToday),
      sent30d: toNumber(item.sent30d),
      subscribers: toNumber(item.subscribers),
      hardBounces: toNumber(item.hardBounces),
      complaints: toNumber(item.complaints),
      pendingReviews: toNumber(item.pendingReviews),
    }));
  });
}

/** Newsletters en attente de revue humaine (première newsletter d'une publication). */
export async function getAdminEmailPendingReviews(): Promise<Read<PendingNewsletterReview[]>> {
  return readOr('la file de revue des newsletters', async () => {
    const raw = await goFetch<{ items?: Partial<PendingNewsletterReview>[] | null }>(
      '/v1/admin/email/issues/pending'
    );
    const items = Array.isArray(raw.items) ? raw.items : [];
    return items.map((item) => ({
      id: toText(item.id),
      publisherId: toText(item.publisherId),
      publisherName: toText(item.publisherName),
      publisherSlug: toText(item.publisherSlug),
      subject: toText(item.subject),
      status: toText(item.status),
      reviewStatus: toText(item.reviewStatus),
      reviewNote: toText(item.reviewNote),
      reviewedBy: toText(item.reviewedBy),
      reviewedAt: toText(item.reviewedAt),
      createdAt: toText(item.createdAt),
    }));
  });
}

/** Journal des décisions de modération e-mail (100 dernières). */
export async function getAdminEmailModerationLog(): Promise<Read<EmailModerationLogEntry[]>> {
  return readOr('le journal de modération e-mail', async () => {
    const raw = await goFetch<{ items?: Partial<EmailModerationLogEntry>[] | null }>(
      '/v1/admin/email/moderation-log'
    );
    const items = Array.isArray(raw.items) ? raw.items : [];
    return items.map((item) => ({
      id: toText(item.id),
      publisherId: toText(item.publisherId),
      actorId: toText(item.actorId),
      action: toText(item.action),
      detail:
        item.detail && typeof item.detail === 'object'
          ? (item.detail as Record<string, unknown>)
          : {},
      createdAt: toText(item.createdAt),
    }));
  });
}

/** Réglages e-mail globaux (barème, noms interdits, revue, conservation, webhook). */
export async function getAdminEmailPolicy(): Promise<Read<EmailPolicySettings>> {
  return readOr('les réglages de modération e-mail', async () => {
    const raw = await goFetch<Partial<EmailPolicySettings>>('/v1/admin/email/policy');
    const rawTiers = Array.isArray(raw.caps?.tiers) ? raw.caps.tiers : [];
    return {
      caps: {
        tiers: rawTiers.map((t) => ({
          maxAgeDays: toNumber(t?.maxAgeDays),
          minAgeDays: toNumber(t?.minAgeDays),
          minDelivered: toNumber(t?.minDelivered),
          maxBadRate: optNumber(t?.maxBadRate) ?? undefined,
          dailyCap: toNumber(t?.dailyCap),
          campaignCap: toNumber(t?.campaignCap),
        })),
      },
      requireFirstNewsletterApproval: toBool(raw.requireFirstNewsletterApproval, true),
      forbiddenNames: Array.isArray(raw.forbiddenNames)
        ? raw.forbiddenNames.filter((n): n is string => typeof n === 'string')
        : [],
      retention: {
        emailTracesMonths: toNumber(raw.retention?.emailTracesMonths) || 24,
        notificationDays: toNumber(raw.retention?.notificationDays) || 90,
      },
      webhookStaleHours: toNumber(raw.webhookStaleHours) || 24,
    };
  });
}

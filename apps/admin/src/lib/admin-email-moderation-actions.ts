'use server';

// =====================================================================
// 🛡️ admin-email-moderation-actions — actes de modération e-mail (console)
// =====================================================================
// Défense en profondeur : chaque action revérifie la capacité côté Next ; le
// garde HTTP Go reste le seul juge (capacité + preuve forte N2 selon la route
// + audit avant/après).
// =====================================================================

import { revalidatePath } from 'next/cache';
import { goFetch } from '@qoe/sdk/actions/utils/go-client';
import { assertCapability } from '@/lib/admin-identity';
import { authzTrailers } from '@/lib/action-result';

export interface EmailModerationActionResult {
  ok: boolean;
  error?: string;
  code?: string;
  level?: string;
  action?: string;
  inserted?: number;
  retried?: unknown;
}

function failure(err: unknown, fallback: string): EmailModerationActionResult {
  return {
    ok: false,
    error: err instanceof Error ? err.message : fallback,
    ...authzTrailers(err),
  };
}

function revalidateEmailModeration() {
  revalidatePath('/admin/email-moderation');
  revalidatePath('/admin/email-health');
  revalidatePath('/admin');
}

export interface UpdatePublisherPolicyInput {
  publisherId: string;
  bulkEnabled?: boolean;
  suspended?: boolean;
  suspendedReason?: string;
  dailyCapOverride?: number;
  campaignCapOverride?: number;
  requiresReview?: boolean;
  trusted?: boolean;
  reason?: string;
}

/** Couper/rétablir les envois, suspendre, régler les plafonds d'une publication (N2). */
export async function updateEmailPublisherPolicyAction(
  input: UpdatePublisherPolicyInput
): Promise<EmailModerationActionResult> {
  try {
    await assertCapability('admin.campaigns.write');
    const publisherId = input.publisherId.trim();
    if (!publisherId) return { ok: false, error: 'Publication manquante.' };
    const body: Record<string, unknown> = {};
    if (typeof input.bulkEnabled === 'boolean') body.bulkEnabled = input.bulkEnabled;
    if (typeof input.suspended === 'boolean') body.suspended = input.suspended;
    if (input.suspendedReason !== undefined) body.suspendedReason = input.suspendedReason.trim();
    if (typeof input.requiresReview === 'boolean') body.requiresReview = input.requiresReview;
    if (typeof input.trusted === 'boolean') body.trusted = input.trusted;
    if (typeof input.dailyCapOverride === 'number') {
      if (!Number.isFinite(input.dailyCapOverride) || input.dailyCapOverride < 0) {
        return {
          ok: false,
          error: 'Le plafond par jour doit être un entier positif (ou 0 pour le barème).',
        };
      }
      body.dailyCapOverride = Math.trunc(input.dailyCapOverride);
    }
    if (typeof input.campaignCapOverride === 'number') {
      if (!Number.isFinite(input.campaignCapOverride) || input.campaignCapOverride < 0) {
        return {
          ok: false,
          error: 'Le plafond par campagne doit être un entier positif (ou 0 pour le barème).',
        };
      }
      body.campaignCapOverride = Math.trunc(input.campaignCapOverride);
    }
    if (input.reason !== undefined) body.reason = input.reason.trim();
    await goFetch(`/v1/admin/email/publishers/${encodeURIComponent(publisherId)}`, {
      method: 'PATCH',
      body,
    });
    revalidateEmailModeration();
    return { ok: true };
  } catch (err) {
    return failure(err, 'Modification de la publication impossible.');
  }
}

/** Valider ou refuser une première newsletter (refus avec motif obligatoire, N2). */
export async function reviewEmailIssueAction(input: {
  issueId: string;
  approve: boolean;
  note: string;
}): Promise<EmailModerationActionResult> {
  try {
    await assertCapability('admin.campaigns.write');
    const issueId = input.issueId.trim();
    const note = input.note.trim();
    if (!issueId) return { ok: false, error: 'Newsletter manquante.' };
    if (!input.approve && note.length < 3) {
      return { ok: false, error: 'Un motif de refus d’au moins 3 caractères est requis.' };
    }
    await goFetch(`/v1/admin/email/issues/${encodeURIComponent(issueId)}/review`, {
      method: 'POST',
      body: { approve: input.approve, note },
    });
    revalidateEmailModeration();
    return { ok: true };
  } catch (err) {
    return failure(err, 'Décision de revue impossible.');
  }
}

/** Ajouter une adresse à la liste d'exclusion (globale ou pour une publication, N2). */
export async function addEmailExclusionAction(input: {
  email: string;
  scope: 'global' | 'publisher';
  publisherId?: string;
  reason: string;
}): Promise<EmailModerationActionResult> {
  try {
    await assertCapability('admin.subscriptions.write');
    const email = input.email.trim();
    const reason = input.reason.trim();
    if (!email || !email.includes('@')) return { ok: false, error: 'Adresse e-mail invalide.' };
    if (reason.length < 3) {
      return { ok: false, error: 'Un motif d’au moins 3 caractères est requis.' };
    }
    if (input.scope === 'publisher' && !(input.publisherId ?? '').trim()) {
      return { ok: false, error: 'Choisissez la publication concernée.' };
    }
    const res = await goFetch<{ inserted?: number }>('/v1/admin/email/exclusions', {
      method: 'POST',
      body: {
        email,
        scope: input.scope,
        publisherId: input.scope === 'publisher' ? (input.publisherId ?? '').trim() : '',
        reason,
      },
    });
    revalidateEmailModeration();
    return { ok: true, inserted: typeof res?.inserted === 'number' ? res.inserted : undefined };
  } catch (err) {
    return failure(err, 'Ajout à la liste d’exclusion impossible.');
  }
}

/** Enregistrer les réglages e-mail globaux (barème, noms interdits, revue, conservation). */
export async function updateEmailPolicyAction(input: {
  caps: {
    tiers: {
      maxAgeDays: number;
      minAgeDays: number;
      minDelivered: number;
      maxBadRate?: number;
      dailyCap: number;
      campaignCap: number;
    }[];
  };
  requireFirstNewsletterApproval: boolean;
  forbiddenNames: string[];
  retention: { emailTracesMonths: number; notificationDays: number };
  webhookStaleHours: number;
}): Promise<EmailModerationActionResult> {
  try {
    await assertCapability('admin.config.write');
    const body: Record<string, unknown> = {
      requireFirstNewsletterApproval: input.requireFirstNewsletterApproval,
      forbiddenNames: input.forbiddenNames.map((n) => n.trim()).filter((n) => n.length > 0),
      retention: {
        emailTracesMonths: Math.trunc(input.retention.emailTracesMonths),
        notificationDays: Math.trunc(input.retention.notificationDays),
      },
      webhookStaleHours: Math.trunc(input.webhookStaleHours),
    };
    if (Array.isArray(input.caps?.tiers) && input.caps.tiers.length > 0) {
      body.caps = { tiers: input.caps.tiers };
    }
    await goFetch('/v1/admin/email/policy', { method: 'PUT', body });
    revalidateEmailModeration();
    return { ok: true };
  } catch (err) {
    return failure(err, 'Enregistrement des réglages impossible.');
  }
}

/** Relancer les livraisons e-mail en échec (après une panne passagère). */
export async function retryFailedEmailDeliveriesAction(
  input: {
    publisherId?: string;
  } = {}
): Promise<EmailModerationActionResult> {
  try {
    await assertCapability('admin.deliveries.retry');
    const publisherId = (input.publisherId ?? '').trim();
    const res = await goFetch<Record<string, unknown>>('/v1/admin/email/retry-failed', {
      method: 'POST',
      body: publisherId ? { publisherId } : {},
    });
    revalidateEmailModeration();
    return { ok: true, retried: res };
  } catch (err) {
    return failure(err, 'Relance des livraisons impossible.');
  }
}

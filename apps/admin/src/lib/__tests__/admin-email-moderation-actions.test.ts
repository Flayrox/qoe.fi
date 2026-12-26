// =====================================================================
// 🧪 admin-email-moderation-actions — capacités, validations et chemins
// =====================================================================

import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  goFetch: vi.fn(),
  revalidatePath: vi.fn(),
  assertCapability: vi.fn(),
}));

vi.mock('@qoe/sdk/actions/utils/go-client', () => ({ goFetch: mocks.goFetch }));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock('@/lib/admin-identity', () => ({ assertCapability: mocks.assertCapability }));

import {
  addEmailExclusionAction,
  retryFailedEmailDeliveriesAction,
  reviewEmailIssueAction,
  updateEmailPolicyAction,
  updateEmailPublisherPolicyAction,
} from '../admin-email-moderation-actions';

describe('admin-email-moderation-actions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.assertCapability.mockResolvedValue(undefined);
    mocks.goFetch.mockResolvedValue({ success: true });
  });

  it('coupe les envois d’une publication (capacité campagnes)', async () => {
    const res = await updateEmailPublisherPolicyAction({
      publisherId: ' pub_1 ',
      bulkEnabled: false,
      reason: ' plainte ',
    });
    expect(mocks.assertCapability).toHaveBeenCalledWith('admin.campaigns.write');
    expect(mocks.goFetch).toHaveBeenCalledWith('/v1/admin/email/publishers/pub_1', {
      method: 'PATCH',
      body: { bulkEnabled: false, reason: 'plainte' },
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/admin/email-moderation');
    expect(res).toEqual({ ok: true });
  });

  it('refuse un plafond négatif sans appeler l’API', async () => {
    const res = await updateEmailPublisherPolicyAction({
      publisherId: 'pub_1',
      dailyCapOverride: -5,
    });
    expect(res.ok).toBe(false);
    expect(mocks.goFetch).not.toHaveBeenCalled();
  });

  it('accepte un plafond à 0 (retour au barème)', async () => {
    await updateEmailPublisherPolicyAction({ publisherId: 'pub_1', dailyCapOverride: 0 });
    expect(mocks.goFetch).toHaveBeenCalledWith('/v1/admin/email/publishers/pub_1', {
      method: 'PATCH',
      body: { dailyCapOverride: 0 },
    });
  });

  it('exige un motif pour refuser une newsletter', async () => {
    const res = await reviewEmailIssueAction({ issueId: 'iss_1', approve: false, note: ' no ' });
    expect(res.ok).toBe(false);
    expect(res.error).toContain('au moins 3 caractères');
    expect(mocks.goFetch).not.toHaveBeenCalled();
  });

  it('valide une newsletter', async () => {
    const res = await reviewEmailIssueAction({ issueId: 'iss_1', approve: true, note: ' ok ' });
    expect(mocks.assertCapability).toHaveBeenCalledWith('admin.campaigns.write');
    expect(mocks.goFetch).toHaveBeenCalledWith('/v1/admin/email/issues/iss_1/review', {
      method: 'POST',
      body: { approve: true, note: 'ok' },
    });
    expect(res).toEqual({ ok: true });
  });

  it('ajoute une exclusion globale avec capacité abonnements', async () => {
    mocks.goFetch.mockResolvedValue({ inserted: 1 });
    const res = await addEmailExclusionAction({
      email: ' lecteur@example.test ',
      scope: 'global',
      reason: 'demande support',
    });
    expect(mocks.assertCapability).toHaveBeenCalledWith('admin.subscriptions.write');
    expect(mocks.goFetch).toHaveBeenCalledWith('/v1/admin/email/exclusions', {
      method: 'POST',
      body: {
        email: 'lecteur@example.test',
        scope: 'global',
        publisherId: '',
        reason: 'demande support',
      },
    });
    expect(res).toEqual({ ok: true, inserted: 1 });
  });

  it('refuse une exclusion de publication sans publication', async () => {
    const res = await addEmailExclusionAction({
      email: 'lecteur@example.test',
      scope: 'publisher',
      publisherId: '',
      reason: 'demande support',
    });
    expect(res.ok).toBe(false);
    expect(mocks.goFetch).not.toHaveBeenCalled();
  });

  it('enregistre les réglages globaux avec capacité config', async () => {
    const res = await updateEmailPolicyAction({
      caps: { tiers: [] },
      requireFirstNewsletterApproval: false,
      forbiddenNames: [' admin ', '', 'merde'],
      retention: { emailTracesMonths: 24, notificationDays: 90 },
      webhookStaleHours: 24,
    });
    expect(mocks.assertCapability).toHaveBeenCalledWith('admin.config.write');
    expect(mocks.goFetch).toHaveBeenCalledWith('/v1/admin/email/policy', {
      method: 'PUT',
      body: {
        requireFirstNewsletterApproval: false,
        forbiddenNames: ['admin', 'merde'],
        retention: { emailTracesMonths: 24, notificationDays: 90 },
        webhookStaleHours: 24,
      },
    });
    expect(res).toEqual({ ok: true });
  });

  it('relance les livraisons en échec avec la capacité de relance', async () => {
    await retryFailedEmailDeliveriesAction({ publisherId: 'pub_1' });
    expect(mocks.assertCapability).toHaveBeenCalledWith('admin.deliveries.retry');
    expect(mocks.goFetch).toHaveBeenCalledWith('/v1/admin/email/retry-failed', {
      method: 'POST',
      body: { publisherId: 'pub_1' },
    });
  });

  it('transporte le code d’autorisation et le niveau N2 en cas de refus', async () => {
    mocks.goFetch.mockRejectedValue(
      Object.assign(new Error('Preuve forte requise'), {
        status: 403,
        code: 'needs_step_up',
        level: 'N2',
        action: 'email.moderation',
      })
    );
    const res = await updateEmailPublisherPolicyAction({
      publisherId: 'pub_1',
      bulkEnabled: false,
    });
    expect(res).toMatchObject({
      ok: false,
      error: 'Preuve forte requise',
      code: 'needs_step_up',
      level: 'N2',
      action: 'email.moderation',
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});

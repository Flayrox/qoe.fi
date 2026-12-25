// =====================================================================
// 🧪 admin-email-actions — retrait de suppression motivé, capacité et N2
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

import { removeEmailSuppressionAction } from '../admin-email-actions';

describe('admin-email-actions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.assertCapability.mockResolvedValue(undefined);
    mocks.goFetch.mockResolvedValue({ success: true, removed: 2 });
  });

  it('retire une adresse avec un motif nettoyé, capacité abonnements et revalidation', async () => {
    const res = await removeEmailSuppressionAction({
      email: '  lecteur@example.test ',
      reason: '  Adresse vérifiée par le support  ',
    });

    expect(mocks.assertCapability).toHaveBeenCalledWith('admin.subscriptions.write');
    expect(mocks.goFetch).toHaveBeenCalledWith(
      '/v1/admin/email-health/suppressions/lecteur%40example.test',
      { method: 'DELETE', body: { reason: 'Adresse vérifiée par le support' } }
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/admin/email-health');
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/admin/health');
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/admin');
    expect(res).toEqual({ ok: true, removed: 2 });
  });

  it('refuse un motif trop court sans appeler l’API', async () => {
    const res = await removeEmailSuppressionAction({
      email: 'lecteur@example.test',
      reason: '  no  ',
    });
    expect(res.ok).toBe(false);
    expect(res.error).toContain('au moins 3 caractères');
    expect(mocks.goFetch).not.toHaveBeenCalled();
  });

  it('refuse une adresse vide sans appeler l’API', async () => {
    const res = await removeEmailSuppressionAction({ email: '   ', reason: 'motif valide' });
    expect(res.ok).toBe(false);
    expect(mocks.goFetch).not.toHaveBeenCalled();
  });

  it('transporte le code d’autorisation et le niveau N2 en cas de refus', async () => {
    mocks.goFetch.mockRejectedValue(
      Object.assign(new Error('Preuve forte requise'), {
        status: 403,
        code: 'needs_step_up',
        level: 'N2',
        action: 'email.suppression.remove',
      })
    );
    const res = await removeEmailSuppressionAction({
      email: 'lecteur@example.test',
      reason: 'Adresse vérifiée',
    });
    expect(res).toMatchObject({
      ok: false,
      error: 'Preuve forte requise',
      code: 'needs_step_up',
      level: 'N2',
      action: 'email.suppression.remove',
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});

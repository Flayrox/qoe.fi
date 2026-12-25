// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi, beforeEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const { refundAction, toastSuccess, refresh } = vi.hoisted(() => ({
  refundAction: vi.fn(async () => ({ ok: true })),
  toastSuccess: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock('@qoe/ui/toast', () => ({ toast: { success: toastSuccess, error: vi.fn() } }));
vi.mock('@/lib/authz-feedback', () => ({
  attemptWithStepUp: async (fn: () => Promise<unknown>) => fn(),
  notifyActionFailure: vi.fn(),
  readMessage: () => null,
}));
vi.mock('@/lib/admin-subscription-actions', () => ({
  refundStripePaymentAction: refundAction,
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));

import { StripePaymentsPanel } from '../stripe-payments-panel';

const PAYMENT = {
  id: 'in_1',
  invoiceId: 'in_1',
  chargeId: 'ch_1',
  paymentIntentId: 'pi_1',
  subscriptionId: 'sub_1',
  customerId: 'cus_1',
  email: 'lecteur@test.dev',
  publisherId: 'pub_1',
  ownerId: 'owner_1',
  readerUserId: '',
  tierId: '',
  amountCents: 1000,
  currency: 'eur',
  feePercent: 10,
  feeCents: 100,
  netCents: 900,
  refundedCents: 0,
  disputedCents: 0,
  reversedCents: 0,
  refundableCents: 1000,
  status: 'paid',
  paidAt: '2026-12-25T10:00:00.000Z',
};

const OVERVIEW = {
  stripeConfigured: true,
  plusPriceConfigured: true,
  tiers: [],
  subscriptions: [],
  grants: [],
  payments: [PAYMENT],
  refunds: [],
  payoutFreezes: [],
};

describe('StripePaymentsPanel', () => {
  beforeEach(() => {
    refundAction.mockClear();
    toastSuccess.mockClear();
    refresh.mockClear();
  });
  afterEach(() => cleanup());

  it('exige un motif puis demande une confirmation forte avant de rembourser', async () => {
    render(<StripePaymentsPanel overview={OVERVIEW} canWrite />);

    fireEvent.click(screen.getByTestId('refund-open-in_1'));
    const submit = screen.getByTestId('refund-submit-in_1') as HTMLButtonElement;
    expect(submit.disabled).toBe(true);

    fireEvent.change(screen.getByTestId('refund-reason-in_1'), {
      target: { value: 'demande client' },
    });
    fireEvent.change(screen.getByTestId('refund-amount-in_1'), { target: { value: '4,00' } });
    expect(submit.disabled).toBe(false);

    fireEvent.click(submit);
    expect(refundAction).not.toHaveBeenCalled();
    // Confirmation forte : dialog de confirmation avec le montant.
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog.textContent).toContain('4,00');

    fireEvent.click(screen.getByRole('button', { name: 'Rembourser' }));
    await waitFor(() =>
      expect(refundAction).toHaveBeenCalledWith({
        paymentId: 'in_1',
        amountCents: 400,
        reason: 'demande client',
      })
    );
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it('ne propose pas le remboursement en lecture seule', () => {
    render(<StripePaymentsPanel overview={OVERVIEW} canWrite={false} />);
    expect(screen.queryByTestId('refund-open-in_1')).toBeNull();
  });
});

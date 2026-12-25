import { describe, expect, it } from 'vitest';

import {
  filterWalletTransactions,
  formatCentsLocalized,
  formatSignedCents,
  summarizeWalletTransactions,
  transactionTypeKey,
} from './billing-helpers';

const SAMPLE = [
  { id: '1', type: 'topup', amountCents: 2000, createdAt: '2026-12-01T10:00:00Z' },
  { id: '2', type: 'article_unlock', amountCents: -250, createdAt: '2026-12-02T12:00:00Z' },
  { id: '3', type: 'refund', amountCents: 250, createdAt: '2026-12-03T09:00:00Z' },
];

describe('billing-helpers', () => {
  it('filtre correctement crédits et débits', () => {
    expect(filterWalletTransactions(SAMPLE, 'all')).toHaveLength(3);
    expect(filterWalletTransactions(SAMPLE, 'credits').map((t) => t.id)).toEqual(['1', '3']);
    expect(filterWalletTransactions(SAMPLE, 'debits').map((t) => t.id)).toEqual(['2']);
  });

  it('calcule les totaux crédits/débits', () => {
    expect(summarizeWalletTransactions(SAMPLE)).toEqual({
      totalCount: 3,
      creditsCount: 2,
      debitsCount: 1,
      totalCreditsCents: 2250,
      totalDebitsCents: 250,
    });
  });

  it('formate un montant signé et gère NaN', () => {
    expect(formatSignedCents(500).isCredit).toBe(true);
    expect(formatSignedCents(500).label.startsWith('+')).toBe(true);
    expect(formatSignedCents(-500).isCredit).toBe(false);
    expect(formatSignedCents(-500).label.startsWith('−')).toBe(true);
    expect(formatCentsLocalized(Number.NaN)).toContain('0');
  });

  it('catégorise les types de transactions', () => {
    expect(transactionTypeKey('wallet_topup')).toBe('topup');
    expect(transactionTypeKey('article_unlock')).toBe('unlock');
    expect(transactionTypeKey('refund_partial')).toBe('refund');
    expect(transactionTypeKey('adjustment')).toBe('other');
  });
});

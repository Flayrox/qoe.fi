// =====================================================================
// 💳 billing-helpers.ts — Formatage et helpers purs pour /billing
// =====================================================================

import { formatCurrency, formatDate } from '@qoe/formatters';
import { getI18n } from '@qoe/i18n/core';
import type { ReaderWalletTransaction } from '@qoe/sdk/mobile';

export type BillingTab = 'subscriptions' | 'wallet' | 'plus';
export type BillingTxFilter = 'all' | 'credits' | 'debits';

/** Locale active issue du singleton Lingui partagé (`fr` par défaut). */
export function getActiveLocale(): string {
  const locale = getI18n().locale?.trim();
  return locale || 'fr';
}

/** Formate un montant en centimes dans la locale active. */
export function formatCentsLocalized(cents: number, currency = 'EUR'): string {
  const safe = Number.isFinite(cents) ? cents / 100 : 0;
  return formatCurrency(safe, {
    currency,
    locale: getActiveLocale(),
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/** Formate un montant signé (+/-) pour l'historique du portefeuille. */
export function formatSignedCents(
  cents: number,
  currency = 'EUR'
): {
  label: string;
  isCredit: boolean;
} {
  const safe = Number.isFinite(cents) ? cents : 0;
  const isCredit = safe > 0;
  const formatted = formatCentsLocalized(Math.abs(safe), currency);
  return {
    label: isCredit ? `+${formatted}` : safe < 0 ? `−${formatted}` : formatted,
    isCredit,
  };
}

/** Formate une date ISO dans la locale active. */
export function formatBillingDate(iso?: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return formatDate(date, { day: 'numeric', month: 'short', year: 'numeric' }, getActiveLocale());
}

/** Filtre les transactions du portefeuille. */
export function filterWalletTransactions(
  transactions: readonly ReaderWalletTransaction[],
  filter: BillingTxFilter
): ReaderWalletTransaction[] {
  if (filter === 'credits') return transactions.filter((tx) => tx.amountCents > 0);
  if (filter === 'debits') return transactions.filter((tx) => tx.amountCents <= 0);
  return [...transactions];
}

/** Calcule les compteurs du portefeuille. */
export function summarizeWalletTransactions(transactions: readonly ReaderWalletTransaction[]) {
  let creditsCount = 0;
  let debitsCount = 0;
  let totalCreditsCents = 0;
  let totalDebitsCents = 0;

  for (const tx of transactions) {
    if (tx.amountCents > 0) {
      creditsCount += 1;
      totalCreditsCents += tx.amountCents;
    } else {
      debitsCount += 1;
      totalDebitsCents += Math.abs(tx.amountCents);
    }
  }

  return {
    totalCount: transactions.length,
    creditsCount,
    debitsCount,
    totalCreditsCents,
    totalDebitsCents,
  };
}

/** Libellé humain d'un type de transaction Go. */
export function transactionTypeKey(type: string): 'topup' | 'unlock' | 'refund' | 'other' {
  const lower = type.toLowerCase();
  if (lower.includes('topup') || lower.includes('deposit') || lower.includes('credit')) {
    return 'topup';
  }
  if (lower.includes('unlock') || lower.includes('purchase') || lower.includes('debit')) {
    return 'unlock';
  }
  if (lower.includes('refund')) return 'refund';
  return 'other';
}

'use server';

// =====================================================================
// 💎 admin-subscription-actions — recherche de compte, octrois & litiges
// =====================================================================
// Défense en profondeur : l'action revérifie la capacité côté serveur Next,
// le garde HTTP Go reste le seul juge (et exige N2 sur les mutations).
// =====================================================================

import { revalidatePath } from 'next/cache';
import { goFetch } from '@qoe/sdk/actions/utils/go-client';
import { assertCapability } from '@/lib/admin-identity';
import { authzTrailers } from '@/lib/action-result';

export interface SubscriptionActionResult {
  ok: boolean;
  error?: string;
  code?: string;
  level?: string;
}

export interface SubscriptionAccountSearchItem {
  id: string;
  email: string;
  name: string | null;
  username: string | null;
  role: string;
  createdAt: string;
}

/** Recherche un compte (email, nom, pseudo ou identifiant). */
export async function searchSubscriptionAccountsAction(input: {
  q: string;
}): Promise<SubscriptionActionResult & { items?: SubscriptionAccountSearchItem[] }> {
  try {
    await assertCapability('admin.subscriptions.read');
    const q = input.q.trim();
    if (q.length < 2) return { ok: true, items: [] };
    const res = await goFetch<{ items?: SubscriptionAccountSearchItem[] | null }>(
      `/v1/admin/subscriptions/accounts?q=${encodeURIComponent(q)}`
    );
    return { ok: true, items: Array.isArray(res.items) ? res.items : [] };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Recherche de compte impossible',
      ...authzTrailers(err),
    };
  }
}

/** Réactive un abonné newsletter mis en pause pour inactivité (audité côté Go). */
export async function reactivateSubscriberAction(input: {
  id: string;
}): Promise<SubscriptionActionResult> {
  try {
    await assertCapability('admin.subscriptions.write');
    await goFetch(`/v1/admin/subscribers/${encodeURIComponent(input.id)}/reactivate`, {
      method: 'POST',
    });
    revalidatePath('/admin/subscriptions');
    revalidatePath('/admin');
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Réactivation de l’abonné impossible',
      ...authzTrailers(err),
    };
  }
}

/** Rembourse un paiement Stripe (total ou partiel, motif obligatoire, N2). */
export async function refundStripePaymentAction(input: {
  paymentId: string;
  amountCents: number;
  reason: string;
}): Promise<SubscriptionActionResult> {
  try {
    await assertCapability('admin.subscriptions.write');
    const reason = input.reason.trim();
    if (!reason) return { ok: false, error: 'Motif de remboursement requis' };
    if (!Number.isInteger(input.amountCents) || input.amountCents <= 0) {
      return { ok: false, error: 'Montant de remboursement invalide' };
    }
    await goFetch(`/v1/admin/payments/${encodeURIComponent(input.paymentId)}/refund`, {
      method: 'POST',
      body: { amountCents: input.amountCents, reason },
    });
    revalidatePath('/admin/subscriptions');
    revalidatePath('/admin');
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Remboursement impossible',
      ...authzTrailers(err),
    };
  }
}

/** Marque un litige Stripe comme réglé (suivi humain, audité côté Go). */
export async function resolveStripeDisputeAction(input: {
  id: string;
  note?: string;
}): Promise<SubscriptionActionResult> {
  try {
    await assertCapability('admin.subscriptions.write');
    await goFetch(`/v1/admin/payments/disputes/${encodeURIComponent(input.id)}/resolve`, {
      method: 'POST',
      body: { note: input.note?.trim() ?? '' },
    });
    revalidatePath('/admin/subscriptions');
    revalidatePath('/admin');
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Résolution du litige impossible',
      ...authzTrailers(err),
    };
  }
}

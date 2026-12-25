'use server';

// =====================================================================
// 📬 admin-email-actions — retrait d'une adresse de la liste de suppression
// =====================================================================
// Défense en profondeur : l'action revérifie la capacité côté Next, le garde
// HTTP Go reste le seul juge (capacité admin.subscriptions.write + preuve forte
// N2 + audit avant/après). Un motif d'au moins 3 caractères est obligatoire.
// =====================================================================

import { revalidatePath } from 'next/cache';
import { goFetch } from '@qoe/sdk/actions/utils/go-client';
import { assertCapability } from '@/lib/admin-identity';
import { authzTrailers } from '@/lib/action-result';

export interface EmailHealthActionResult {
  ok: boolean;
  error?: string;
  code?: string;
  level?: string;
  action?: string;
  removed?: number;
}

/** Retire toutes les entrées de suppression d'une adresse (motif audité, N2). */
export async function removeEmailSuppressionAction(input: {
  email: string;
  reason: string;
}): Promise<EmailHealthActionResult> {
  try {
    await assertCapability('admin.subscriptions.write');
    const email = input.email.trim();
    const reason = input.reason.trim();
    if (!email) return { ok: false, error: 'Adresse e-mail manquante.' };
    if (reason.length < 3) {
      return { ok: false, error: 'Un motif de retrait d’au moins 3 caractères est requis.' };
    }
    const res = await goFetch<{ removed?: number }>(
      `/v1/admin/email-health/suppressions/${encodeURIComponent(email)}`,
      {
        method: 'DELETE',
        body: { reason },
      }
    );
    revalidatePath('/admin/email-health');
    revalidatePath('/admin/health');
    revalidatePath('/admin');
    return {
      ok: true,
      removed: typeof res?.removed === 'number' ? res.removed : undefined,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Retrait de l’adresse impossible',
      ...authzTrailers(err),
    };
  }
}

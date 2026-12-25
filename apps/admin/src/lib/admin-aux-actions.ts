'use server';

// =====================================================================
// 🛡️ admin-aux-actions — actions des pages auxiliaires de la console
// =====================================================================
// Go en primaire : endpoints /v1/admin/widgets/*, /v1/admin/config,
// /v1/admin/deliveries/* (module Go `admin`, réservé superadmin).
// =====================================================================

import { revalidatePath, updateTag } from 'next/cache';
import { goFetch } from '@qoe/sdk/actions/utils/go-client';
import { authzTrailers } from '@/lib/action-result';
import { assertCapability } from '@/lib/admin-identity';
import { readOr, type Read } from './read-result';

async function verifySuperadmin() {
  // Go vérifie le rôle superadmin sur chaque route admin (403 sinon).
  try {
    await goFetch('/v1/admin/dashboard');
  } catch (err) {
    const status = (err as { status?: number })?.status;
    if (status === 403) {
      // On normalise le message sans perdre l'enveloppe du garde : `code` et
      // `level` servent à proposer la vérification qui débloque l'acte.
      const denied = new Error('Forbidden') as Error & { status?: number } & Record<
          string,
          unknown
        >;
      const origin = err as { code?: unknown; level?: unknown; action?: unknown };
      denied.status = 403;
      if (typeof origin?.code === 'string') denied.code = origin.code;
      if (typeof origin?.level === 'string') denied.level = origin.level;
      if (typeof origin?.action === 'string') denied.action = origin.action;
      throw denied;
    }
    throw err;
  }
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

// ── Widgets & tendances ──────────────────────────────────────────────────────

export async function toggleFeaturedArticle(articleId: string) {
  try {
    await verifySuperadmin();
    await goFetch('/v1/admin/widgets/featured', {
      method: 'POST',
      body: { articleId, featured: true },
    });
    revalidatePath('/admin/widgets');
    revalidatePath('/home');
    return { success: true as const };
  } catch (error: unknown) {
    console.error(error);
    return {
      success: false as const,
      error: errorMessage(error, 'Erreur de base de données'),
      ...authzTrailers(error),
    };
  }
}

export async function addTrend(hashtag: string, count: number) {
  try {
    await verifySuperadmin();
    let h = hashtag.trim();
    if (!h.startsWith('#')) h = '#' + h;
    if (h.length < 2) return { success: false as const, error: 'Hashtag invalide' };

    await goFetch('/v1/admin/widgets/trends', { method: 'POST', body: { hashtag: h, count } });
    revalidatePath('/admin/widgets');
    revalidatePath('/home');
    return { success: true as const };
  } catch (error: unknown) {
    console.error(error);
    return {
      success: false as const,
      error: errorMessage(error, 'Erreur lors de la création'),
      ...authzTrailers(error),
    };
  }
}

export async function deleteTrend(id: string) {
  try {
    await verifySuperadmin();
    await goFetch(`/v1/admin/widgets/trends/${encodeURIComponent(id)}`, { method: 'DELETE' });
    revalidatePath('/admin/widgets');
    revalidatePath('/home');
    return { success: true as const };
  } catch (error: unknown) {
    console.error(error);
    return {
      success: false as const,
      error: errorMessage(error, 'Erreur de suppression'),
      ...authzTrailers(error),
    };
  }
}

export async function updateTrendCount(id: string, count: number) {
  try {
    await verifySuperadmin();
    await goFetch(`/v1/admin/widgets/trends/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: { count },
    });
    revalidatePath('/admin/widgets');
    revalidatePath('/home');
    return { success: true as const };
  } catch (error: unknown) {
    console.error(error);
    return {
      success: false as const,
      error: errorMessage(error, 'Erreur de mise à jour'),
      ...authzTrailers(error),
    };
  }
}

export async function savePromo(
  id: string | null,
  title: string,
  description: string,
  ctaText: string | null,
  ctaUrl: string | null,
  isActive: boolean,
  imageUrl?: string | null
) {
  try {
    await verifySuperadmin();
    // Un titre fait d'espaces produisait une promo vide à l'écran.
    if (!title?.trim() || !description?.trim())
      return { success: false as const, error: 'Titre et description requis' };
    await goFetch('/v1/admin/widgets/promos', {
      method: 'POST',
      body: { id, title, description, ctaText, ctaUrl, imageUrl: imageUrl || null, isActive },
    });
    revalidatePath('/admin/widgets');
    revalidatePath('/home');
    return { success: true as const };
  } catch (error: unknown) {
    console.error(error);
    return {
      success: false as const,
      error: errorMessage(error, 'Erreur de sauvegarde'),
      ...authzTrailers(error),
    };
  }
}

export async function deletePromo(id: string) {
  try {
    await verifySuperadmin();
    await goFetch(`/v1/admin/widgets/promos/${encodeURIComponent(id)}`, { method: 'DELETE' });
    revalidatePath('/admin/widgets');
    revalidatePath('/home');
    return { success: true as const };
  } catch (error: unknown) {
    console.error(error);
    return {
      success: false as const,
      error: errorMessage(error, 'Erreur de suppression'),
      ...authzTrailers(error),
    };
  }
}

export async function togglePromoActive(id: string, isActive: boolean) {
  try {
    await verifySuperadmin();
    await goFetch(`/v1/admin/widgets/promos/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: { isActive },
    });
    revalidatePath('/admin/widgets');
    revalidatePath('/home');
    return { success: true as const };
  } catch (error: unknown) {
    console.error(error);
    return {
      success: false as const,
      error: errorMessage(error, 'Erreur de mise à jour'),
      ...authzTrailers(error),
    };
  }
}

// ── Feature flags / config / frontend / traductions ─────────────────────────

function validateJson(value: string, key: string) {
  if (!value.trim()) return;
  try {
    JSON.parse(value);
  } catch (e) {
    throw new Error(`Le champ "${key}" doit être un JSON valide. Détails: ${(e as Error).message}`);
  }
}

async function upsertConfigsGo(
  items: { key: string; value: string; description?: string | null }[]
) {
  await goFetch('/v1/admin/config', {
    method: 'PUT',
    body: items.map((i) => ({
      key: i.key,
      value: i.value,
      description: i.description ?? null,
    })),
  });
}

/** 💾 Sauvegarde une config système (page config + traductions). */
export async function setSystemConfigAction(input: {
  key: string;
  value: string;
  description?: string;
}) {
  try {
    await verifySuperadmin();
    await upsertConfigsGo([
      {
        key: input.key.trim().toUpperCase(),
        value: input.value.trim(),
        description: input.description?.trim(),
      },
    ]);
    if (input.key.trim().toUpperCase() === 'TRANSLATIONS_OVERRIDE') {
      // Le layout lit les surcharges via `unstable_cache` : sans invalidation,
      // une sauvegarde ne serait visible qu'au bout du délai de revalidation.
      updateTag('i18n-overrides');
    }
    revalidatePath('/', 'layout');
    return { success: true as const };
  } catch (error: unknown) {
    console.error(error);
    return {
      success: false as const,
      error: errorMessage(error, 'Erreur de sauvegarde'),
      ...authzTrailers(error),
    };
  }
}

/** 🚪 Ouvre/ferme les inscriptions (ALLOW_NEW_REGISTRATIONS=false = privé). */
export async function setRegistrationsOpenAction(open: boolean) {
  try {
    await verifySuperadmin();
    await upsertConfigsGo([
      {
        key: 'ALLOW_NEW_REGISTRATIONS',
        value: open ? 'true' : 'false',
        description: 'Inscriptions ouvertes (true) ou privées sur invitation (false)',
      },
    ]);
    revalidatePath('/', 'layout');
    return { success: true as const };
  } catch (error: unknown) {
    console.error(error);
    return {
      success: false as const,
      error: errorMessage(error, 'Erreur de sauvegarde'),
      ...authzTrailers(error),
    };
  }
}

/** 📩 Invite un email à s'inscrire (accès privé, usage unique). */
export async function addAllowlistAction(email: string, note?: string) {
  try {
    await verifySuperadmin();
    if (!email || !email.includes('@')) return { success: false as const, error: 'Email invalide' };
    await goFetch('/v1/admin/registrations/allowlist', {
      method: 'POST',
      body: { email: email.trim(), note: note?.trim() || null },
    });
    revalidatePath('/admin/config');
    return { success: true as const };
  } catch (error: unknown) {
    console.error(error);
    return {
      success: false as const,
      error: errorMessage(error, "Erreur lors de l'invitation"),
      ...authzTrailers(error),
    };
  }
}

/** 📩 Retire une invitation (le compte déjà créé n'est jamais touché). */
export async function deleteAllowlistAction(email: string) {
  try {
    await verifySuperadmin();
    await goFetch(`/v1/admin/registrations/allowlist/${encodeURIComponent(email)}`, {
      method: 'DELETE',
    });
    revalidatePath('/admin/config');
    return { success: true as const };
  } catch (error: unknown) {
    console.error(error);
    return {
      success: false as const,
      error: errorMessage(error, 'Erreur de suppression'),
      ...authzTrailers(error),
    };
  }
}

export async function updateReservedIdentifiersAction(
  kind: 'username' | 'subdomain',
  values: string[]
) {
  try {
    await verifySuperadmin();
    await goFetch(`/v1/admin/reserved-identifiers/${kind}`, {
      method: 'PUT',
      body: { values },
    });
    revalidatePath('/admin/config');
    return { success: true as const };
  } catch (error: unknown) {
    console.error(error);
    return {
      success: false as const,
      error: errorMessage(error, 'Erreur de sauvegarde'),
      ...authzTrailers(error),
    };
  }
}

export async function deleteSystemConfigAction(key: string) {
  try {
    await verifySuperadmin();
    await goFetch(`/v1/admin/config/${encodeURIComponent(key)}`, { method: 'DELETE' });
    revalidatePath('/', 'layout');
    return { success: true as const };
  } catch (error: unknown) {
    console.error(error);
    return {
      success: false as const,
      error: errorMessage(error, 'Erreur de suppression'),
      ...authzTrailers(error),
    };
  }
}

/** 🎛️ Sauvegarde les modules d'accès API accordables (SystemConfig API_ACCESS_MODULES, JSON). */
export async function saveApiAccessModulesAction(enabled: string[]) {
  try {
    await verifySuperadmin();
    await goFetch('/v1/admin/api-access/modules', {
      method: 'PATCH',
      body: { enabled },
    });
    revalidatePath('/admin/config');
    revalidatePath('/admin/api');
    return { success: true as const };
  } catch (error: unknown) {
    console.error(error);
    return {
      success: false as const,
      error: errorMessage(error, 'Erreur de sauvegarde'),
      ...authzTrailers(error),
    };
  }
}

/** 🛑 Coupure générale de l'API (SystemConfig API_ACCESS_DISABLED). */
export async function setApiAccessDisabledAction(disabled: boolean) {
  try {
    await verifySuperadmin();
    await goFetch('/v1/admin/config', {
      method: 'PUT',
      body: {
        key: 'API_ACCESS_DISABLED',
        value: String(disabled),
        description:
          "Coupure générale de l'API (true = toute l'API refuse les requêtes, sauf console admin / IdP OAuth / webhooks entrants infra / événements internes)",
      },
    });
    revalidatePath('/admin/config');
    return { success: true as const };
  } catch (error: unknown) {
    console.error(error);
    return {
      success: false as const,
      error: errorMessage(error, 'Erreur de sauvegarde'),
      ...authzTrailers(error),
    };
  }
}

/** 🚧 Endpoints désactivés à l'échelle de la plateforme (SystemConfig API_DISABLED_ENDPOINTS, JSON). */
export async function saveApiDisabledEndpointsAction(patterns: string[]) {
  try {
    await verifySuperadmin();
    const clean = patterns
      .map((p) => p.trim())
      .filter((p) => p.startsWith('/'))
      .filter((p, i, arr) => arr.indexOf(p) === i);
    await goFetch('/v1/admin/config', {
      method: 'PUT',
      body: {
        key: 'API_DISABLED_ENDPOINTS',
        value: JSON.stringify(clean),
        description:
          'Endpoints désactivés à l’échelle de la plateforme (JSON array de préfixes de chemins)',
      },
    });
    revalidatePath('/admin/config');
    return { success: true as const, patterns: clean };
  } catch (error: unknown) {
    console.error(error);
    return {
      success: false as const,
      error: errorMessage(error, 'Erreur de sauvegarde'),
      ...authzTrailers(error),
    };
  }
}

/** 🔐 Sauvegarde les méthodes de connexion (clé SystemConfig AUTH_METHODS, JSON). */
export async function saveAuthMethodsAction(methods: {
  google: boolean;
  apple: boolean;
  password: boolean;
  magicLink: boolean;
}) {
  try {
    await verifySuperadmin();
    const value = JSON.stringify(methods);
    validateJson(value, 'AUTH_METHODS');
    await upsertConfigsGo([
      {
        key: 'AUTH_METHODS',
        value,
        description: 'Méthodes de connexion autorisées (JSON {google, apple, password, magicLink})',
      },
    ]);
    revalidatePath('/admin/config');
    return { success: true as const };
  } catch (error: unknown) {
    console.error(error);
    return {
      success: false as const,
      error: errorMessage(error, 'Erreur de sauvegarde'),
      ...authzTrailers(error),
    };
  }
}

/** 🎨 Sauvegarde les configs frontend (page frontend — JSON validé). */
export async function saveMultipleFrontendConfigs(
  configs: Record<string, { value: string; description?: string }>
) {
  try {
    await verifySuperadmin();

    // La validation est DANS le try : un JSON invalide doit revenir comme un
    // échec d'action explicable, pas comme une promesse rejetée.
    for (const [key, item] of Object.entries(configs)) {
      if (
        key.includes('hero_reader_items') ||
        key.includes('creator_hub_tabs') ||
        key.includes('footer_sections')
      ) {
        validateJson(item.value, key);
      }
    }

    await upsertConfigsGo(
      Object.entries(configs).map(([key, item]) => ({
        key,
        value: item.value,
        description: item.description,
      }))
    );
    revalidatePath('/', 'layout');
    revalidatePath('/admin/frontend');
    return { success: true as const };
  } catch (error: unknown) {
    console.error(error);
    return {
      success: false as const,
      error: errorMessage(error, 'Erreur de sauvegarde'),
      ...authzTrailers(error),
    };
  }
}

// ── Notifications & livraisons ───────────────────────────────────────────────

export async function retryNotificationDeliveryAction(deliveryId: string) {
  try {
    await verifySuperadmin();
    await goFetch(`/v1/admin/deliveries/${encodeURIComponent(deliveryId)}/retry`, {
      method: 'POST',
    });
    revalidatePath('/admin/notifications');
    return { success: true as const };
  } catch (error: unknown) {
    console.error(error);
    return {
      success: false as const,
      error: errorMessage(error, 'Relance impossible.'),
      ...authzTrailers(error),
    };
  }
}

/** 📮 Relance toutes les livraisons en échec de l'outbox (optionnellement filtrées par canal). */
export async function retryAllFailedDeliveriesAction(reason?: string, channel?: string) {
  try {
    await assertCapability('admin.deliveries.retry');
    const data = await goFetch<{ success: boolean; retriedCount: number }>(
      '/v1/admin/outbox/retry-all',
      {
        method: 'POST',
        body: {
          reason: reason?.trim() || 'Relance manuelle globale',
          channel: channel?.trim() || undefined,
        },
      }
    );
    revalidatePath('/admin/notifications');
    return { success: true as const, retriedCount: data.retriedCount ?? 0 };
  } catch (error: unknown) {
    console.error(error);
    return {
      success: false as const,
      error: errorMessage(error, 'Relance globale impossible.'),
      ...authzTrailers(error),
    };
  }
}

/** 🔓 Débloque les messages de l'outbox restés coincés en PROCESSING. */
export async function unlockStuckDeliveriesAction(reason?: string) {
  try {
    await assertCapability('admin.deliveries.retry');
    const data = await goFetch<{ success: boolean; unlockedCount: number }>(
      '/v1/admin/outbox/unlock-stuck',
      {
        method: 'POST',
        body: {
          reason: reason?.trim() || 'Déblocage des messages fantômes',
        },
      }
    );
    revalidatePath('/admin/notifications');
    return { success: true as const, unlockedCount: data.unlockedCount ?? 0 };
  } catch (error: unknown) {
    console.error(error);
    return {
      success: false as const,
      error: errorMessage(error, 'Déblocage impossible.'),
      ...authzTrailers(error),
    };
  }
}

/** 📦 Relance par lot d'une sélection de livraisons. */
export async function batchRetryDeliveriesAction(ids: string[], reason?: string) {
  await assertCapability('admin.deliveries.retry');
  if (!ids || ids.length === 0) {
    return { success: false as const, error: 'Aucune livraison sélectionnée.' };
  }
  try {
    const data = await goFetch<{ success: boolean; retriedCount: number }>(
      '/v1/admin/outbox/batch-retry',
      {
        method: 'POST',
        body: {
          ids,
          reason: reason?.trim() || 'Relance par lot d’éléments sélectionnés',
        },
      }
    );
    revalidatePath('/admin/notifications');
    return { success: true as const, retriedCount: data.retriedCount ?? 0 };
  } catch (error: unknown) {
    console.error(error);
    return {
      success: false as const,
      error: errorMessage(error, 'Relance par lot impossible.'),
      ...authzTrailers(error),
    };
  }
}

// ── Feature Flags ────────────────────────────────────────────────────────────

export async function toggleFeatureFlagAction(key: string, isEnabled: boolean) {
  try {
    await assertCapability('admin.flags.write');
    // La route Go exige admin.flags.write + N2 ; aucune écriture Supabase
    // directe ne doit contourner le garde, la preuve ou l'audit.
    await goFetch(`/v1/admin/feature-flags/${encodeURIComponent(key)}`, {
      method: 'PUT',
      body: { enabled: isEnabled },
    });
    revalidatePath('/admin/config');
    revalidatePath('/', 'layout');
    return { success: true as const };
  } catch (error: unknown) {
    return {
      success: false as const,
      error: errorMessage(error, 'Impossible de modifier le flag.'),
      ...authzTrailers(error),
    };
  }
}

// ── Global Announcement (Bandeau à courbure inversée) ────────────────────────

export interface GlobalAnnouncementPayload {
  id: string;
  active: boolean;
  message: string;
  type: 'promo' | 'info' | 'warning' | 'critical';
  linkUrl?: string;
  linkText?: string;
  publishedAt?: string;
  updatedAt?: string;
}

export async function getGlobalAnnouncementAction(): Promise<GlobalAnnouncementPayload | null> {
  try {
    return await goFetch<GlobalAnnouncementPayload | null>('/v1/admin/announcement');
  } catch {
    return null;
  }
}

export async function saveGlobalAnnouncementAction(
  announcement: Omit<GlobalAnnouncementPayload, 'updatedAt'>
) {
  try {
    await assertCapability('admin.campaigns.write');
    const updated = await goFetch<GlobalAnnouncementPayload>('/v1/admin/announcement', {
      method: 'PUT',
      body: announcement,
    });
    revalidatePath('/admin/notifications');
    revalidatePath('/', 'layout');
    return { success: true as const, announcement: updated };
  } catch (error: unknown) {
    console.error('saveGlobalAnnouncementAction error:', error);
    return {
      success: false as const,
      error: errorMessage(error, 'Sauvegarde de l’annonce impossible.'),
      ...authzTrailers(error),
    };
  }
}

// ── In-App Placements (Licorne 2027) ─────────────────────────────────────────

export interface AdminPlacementPayload {
  id?: string;
  slot: string;
  format: 'notch_banner' | 'card' | 'callout' | 'modal';
  type: 'promo' | 'info' | 'warning' | 'critical';
  title: string;
  body: string;
  ctaLabel?: string;
  ctaUrl?: string;
  targetAudience: 'all' | 'free_only' | 'plus_only' | 'pro_only';
  priority: number;
  isActive: boolean;
  dismissible: boolean;
  startsAt?: string;
  endsAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

export async function listPlacementsAdminAction(): Promise<Read<AdminPlacementPayload[]>> {
  await verifySuperadmin();
  return readOr('les emplacements d’annonce', async () => {
    const res = await goFetch<{ placements: AdminPlacementPayload[] }>('/v1/admin/placements');
    return res.placements || [];
  });
}

export async function createPlacementAdminAction(data: AdminPlacementPayload) {
  try {
    await verifySuperadmin();
    const created = await goFetch<AdminPlacementPayload>('/v1/admin/placements', {
      method: 'POST',
      body: data,
    });
    revalidatePath('/admin/notifications');
    revalidatePath('/', 'layout');
    return { success: true as const, placement: created };
  } catch (error: unknown) {
    console.error('createPlacementAdminAction error:', error);
    return {
      success: false as const,
      error: errorMessage(error, 'Création du placement impossible'),
      ...authzTrailers(error),
    };
  }
}

export async function updatePlacementAdminAction(id: string, data: Partial<AdminPlacementPayload>) {
  try {
    await verifySuperadmin();
    const updated = await goFetch<AdminPlacementPayload>(
      `/v1/admin/placements/${encodeURIComponent(id)}`,
      {
        method: 'PUT',
        body: data,
      }
    );
    revalidatePath('/admin/notifications');
    revalidatePath('/', 'layout');
    return { success: true as const, placement: updated };
  } catch (error: unknown) {
    console.error('updatePlacementAdminAction error:', error);
    return {
      success: false as const,
      error: errorMessage(error, 'Mise à jour impossible'),
      ...authzTrailers(error),
    };
  }
}

export async function deletePlacementAdminAction(id: string) {
  try {
    await verifySuperadmin();
    await goFetch(`/v1/admin/placements/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    revalidatePath('/admin/notifications');
    revalidatePath('/', 'layout');
    return { success: true as const };
  } catch (error: unknown) {
    console.error('deletePlacementAdminAction error:', error);
    return {
      success: false as const,
      error: errorMessage(error, 'Suppression impossible'),
      ...authzTrailers(error),
    };
  }
}

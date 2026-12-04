'use server';

import { createClient as createServerClient } from '@qoe/supabase/server';
import { goFetch } from '@qoe/sdk/actions/utils/go-client';
import { revalidatePath } from 'next/cache';
import { t } from '@lingui/core/macro';

// 🔔 Les notifications d'invitation média sont émises côté Go
// (InsertMediaInviteNotification / InsertMediaMemberJoinedNotification),
// avec dédup et préférences utilisateur gérées en SQL.

async function getAuthUser() {
  const supabase = await createServerClient();
  const {
    data: { user: authUser },
  } = await supabase.auth.getUser();
  if (!authUser) throw new Error(t`Non authentifié`);
  return authUser;
}

/**
 * Échec d'action pour les routes média.
 *
 * Le garde d'autorisation Go (apps/api/internal/authz) refuse une écriture
 * sensible en expliquant pourquoi — `needs_step_up`, `deny_weak_auth`,
 * `deny_no_resource_permission`… Ce code est conservé dans l'échec renvoyé au
 * client pour qu'il puisse proposer le parcours utile (vérifier un facteur)
 * au lieu d'un simple message d'erreur.
 */
function failure(err: unknown, fallback: string): { success: false; error: string; code?: string } {
  const code = (err as { code?: string } | null)?.code;
  return {
    success: false as const,
    error: err instanceof Error ? err.message : fallback,
    ...(code ? { code } : {}),
  };
}

/**
 * 🏢 Créer un nouveau Profil Média / Journal collectif
 * Crée la Publication (type MEDIA) + le Media + le membre owner (POST /v1/media).
 */
export async function createMediaAction(
  name: string,
  slug: string,
  bio?: string,
  logoUrl?: string
) {
  try {
    await getAuthUser();

    const media = await goFetch<{ id: string; publisherId: string }>('/v1/media', {
      method: 'POST',
      body: { name, slug, bio: bio ?? '', logoUrl: logoUrl ?? '' },
    });
    revalidatePath('/settings');
    return { success: true as const, media };
  } catch (err: unknown) {
    console.error('[Create Media Error]', err);
    return failure(err, t`Impossible de créer le profil Média`);
  }
}

/**
 * 👥 Récupérer tous les Workspaces de l'utilisateur (Profil personnel + Médias)
 */
export interface WorkspaceInfo {
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  type: 'PERSONAL' | 'MEDIA';
  role?: string;
}

export type GetUserWorkspacesResponse =
  | { success: true; personal: WorkspaceInfo; medias: WorkspaceInfo[] }
  | { success: false; error: string };

export async function getUserWorkspacesAction(): Promise<GetUserWorkspacesResponse> {
  try {
    await getAuthUser();

    // Go : GET /v1/media/workspaces.
    const res = await goFetch<{ personal: WorkspaceInfo; medias: WorkspaceInfo[] }>(
      '/v1/media/workspaces'
    );
    return { success: true, personal: res.personal, medias: res.medias };
  } catch (err: unknown) {
    console.error('[Get Workspaces Error]', err);
    return {
      success: false,
      error: err instanceof Error ? err.message : t`Erreur de récupération des workspaces`,
    };
  }
}

// Forme Go du détail média (parité include Prisma consommé par MediaStudioClient).
export interface GoMediaDetail {
  id: string;
  publisher: {
    id: string;
    name: string;
    slug: string;
    subdomain: string | null;
    customDomain: string | null;
    bio: string | null;
    logoUrl: string | null;
    heroText: string | null;
    headerImageUrl: string | null;
    footerText: string | null;
    accentColor: string | null;
    themeMode: string | null;
    layoutStyle: string | null;
    seoTitle: string | null;
    seoDescription: string | null;
    allowIndexing: boolean;
    supportUrl: string | null;
    fontFamily: string | null;
    _count: { articles: number };
  };
  members: Array<{
    id: string;
    role: string;
    permissions: string[];
    status: string;
    joinedAt: string;
    user: { id: string; name: string | null; username: string | null; logoUrl: string | null };
  }>;
}

/**
 * 🎯 Récupérer un Média complet (publication + membres) pour le studio média.
 */
export async function getMediaByIdAction(mediaId: string) {
  try {
    await getAuthUser();

    // Go : GET /v1/media/{id}.
    const res = await goFetch<{
      media: GoMediaDetail;
      myRole: string;
      canManageApiKeys?: boolean;
      canViewAudit?: boolean;
    }>(`/v1/media/${encodeURIComponent(mediaId)}`);
    return {
      success: true as const,
      media: res.media,
      articlesCount: res.media.publisher._count.articles,
      myRole: res.myRole,
      canManageApiKeys: res.canManageApiKeys ?? false,
      canViewAudit: res.canViewAudit ?? false,
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : t`Erreur de récupération du Média`,
    };
  }
}

/**
 * 📜 Journal d'activité du média (réglages, équipe, articles, transferts).
 * RBAC : manage_settings, manage_members ou edit:any (vérifié côté Go).
 */
export interface MediaAuditEntry {
  id: string;
  action: string;
  metadata: Record<string, unknown> | null;
  createdAt: string;
  actor: {
    id: string;
    name: string | null;
    username: string | null;
    logoUrl: string | null;
  } | null;
}

export interface MediaAuditPage {
  entries: MediaAuditEntry[];
  total: number;
  limit: number;
  offset: number;
}

export interface MediaAuditQuery {
  limit?: number;
  offset?: number;
  category?: string;
  query?: string;
}

export async function listMediaAuditLogAction(mediaId: string, options: MediaAuditQuery = {}) {
  try {
    await getAuthUser();
    const params = new URLSearchParams();
    if (options.limit) params.set('limit', String(options.limit));
    if (options.offset) params.set('offset', String(options.offset));
    if (options.category && options.category !== 'all') params.set('category', options.category);
    if (options.query) params.set('q', options.query);
    const qs = params.toString();
    const res = await goFetch<MediaAuditPage>(
      `/v1/media/${encodeURIComponent(mediaId)}/audit${qs ? `?${qs}` : ''}`
    );
    return {
      success: true as const,
      entries: res.entries ?? [],
      total: res.total ?? res.entries?.length ?? 0,
      limit: res.limit ?? options.limit ?? 50,
      offset: res.offset ?? options.offset ?? 0,
    };
  } catch (err: unknown) {
    return {
      success: false as const,
      entries: [] as MediaAuditEntry[],
      total: 0,
      limit: options.limit ?? 50,
      offset: options.offset ?? 0,
      error: err instanceof Error ? err.message : t`Erreur de chargement du journal`,
    };
  }
}

/**
 * 🎯 Résout la publication d'un média (pour le studio / tenant).
 */
export async function getMediaPublisherAction(mediaId: string) {
  try {
    // Go : GET /v1/media/{id}.
    const res = await goFetch<{ media: GoMediaDetail }>(`/v1/media/${encodeURIComponent(mediaId)}`);
    return { success: true as const, publisher: res.media.publisher };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : t`Erreur de récupération`,
    };
  }
}

/**
 * ➕ Ajouter un collaborateur dans un Média par son @username
 * (confidentiel : aucun email requis ni divulgué).
 * RBAC : manage_members (vérifié côté Go).
 */
export async function inviteMediaMemberAction(
  mediaId: string,
  username: string,
  role: string = 'writer'
) {
  try {
    await getAuthUser();

    // Go : POST /v1/media/{id}/invites.
    const res = await goFetch<{ success: boolean; alreadyMember?: boolean }>(
      `/v1/media/${encodeURIComponent(mediaId)}/invites`,
      { method: 'POST', body: { username, role } }
    );
    revalidatePath('/media');
    return { success: true as const, alreadyMember: res.alreadyMember === true };
  } catch (err: unknown) {
    console.error('[Invite Media Member Error]', err);
    return failure(err, t`Échec de l'invitation`);
  }
}

export interface PendingMediaInvite {
  mediaId: string;
  mediaName: string;
  role: string;
  invitedAt: string;
  inviterName?: string;
}

/**
 * 📥 Lister mes invitations média en attente (fiche 05 §6).
 * Lecture seule : c'est ici que l'invité découvre ses invitations.
 */
export async function listPendingMediaInvitesAction() {
  try {
    await getAuthUser();
    const res = await goFetch<{ items: PendingMediaInvite[] }>('/v1/media/invites/pending');
    return { success: true as const, items: res.items ?? [] };
  } catch (err: unknown) {
    console.error('[Pending Media Invites Error]', err);
    return {
      success: false as const,
      items: [] as PendingMediaInvite[],
      error: err instanceof Error ? err.message : t`Échec du chargement`,
    };
  }
}

/**
 * ✅ Accepter mon invitation à un média (fiche 05 §6).
 * Le backend exige une session fortement vérifiée (garde N1) : sans MFA, le
 * refus propose le parcours de vérification au lieu d'un 403 muet.
 */
export async function acceptMediaInviteAction(mediaId: string) {
  try {
    await getAuthUser();
    const res = await goFetch<{ success: boolean; role: string }>(
      `/v1/media/${encodeURIComponent(mediaId)}/join`,
      { method: 'POST', body: {} }
    );
    revalidatePath('/media');
    return { success: true as const, role: res.role };
  } catch (err: unknown) {
    console.error('[Accept Media Invite Error]', err);
    return failure(err, t`Échec de l'acceptation`);
  }
}

/**
 * 🔁 Changer le rôle d'un membre.
 * RBAC : manage_members (vérifié côté Go).
 */
export async function updateMediaMemberRoleAction(
  mediaId: string,
  memberUserId: string,
  role: string
) {
  try {
    await getAuthUser();

    // Go : PATCH /v1/media/{id}/members/{userId}.
    await goFetch(
      `/v1/media/${encodeURIComponent(mediaId)}/members/${encodeURIComponent(memberUserId)}`,
      {
        method: 'PATCH',
        body: { role },
      }
    );
    revalidatePath('/media');
    return { success: true as const };
  } catch (err: unknown) {
    return failure(err, t`Échec du changement de rôle`);
  }
}

/**
 * ⚙️ Mettre à jour les permissions granulaires d'un membre.
 * RBAC : manage_members (vérifié côté Go).
 */
export async function updateMediaMemberPermissionsAction(
  mediaId: string,
  memberUserId: string,
  permissions: string[]
) {
  try {
    await getAuthUser();

    // Go : PATCH /v1/media/{id}/members/{userId}/permissions.
    await goFetch(
      `/v1/media/${encodeURIComponent(mediaId)}/members/${encodeURIComponent(memberUserId)}/permissions`,
      { method: 'PATCH', body: { permissions } }
    );
    revalidatePath('/media');
    return { success: true as const };
  } catch (err: unknown) {
    return failure(err, t`Échec de la mise à jour des permissions`);
  }
}

/**
 * 🗑️ Retirer un membre du Média.
 * RBAC : manage_members. Impossible de retirer l'owner (vérifié côté Go).
 */
export async function removeMediaMemberAction(mediaId: string, memberUserId: string) {
  try {
    await getAuthUser();

    // Go : DELETE /v1/media/{id}/members/{userId}.
    await goFetch(
      `/v1/media/${encodeURIComponent(mediaId)}/members/${encodeURIComponent(memberUserId)}`,
      { method: 'DELETE' }
    );
    revalidatePath('/media');
    return { success: true as const };
  } catch (err: unknown) {
    return failure(err, t`Échec du retrait`);
  }
}

/**
 * 🎨 Mettre à jour les réglages d'un Média (identité, design, SEO).
 * RBAC : manage_settings (vérifié côté Go).
 */
export async function updateMediaSettingsAction(
  mediaId: string,
  data: {
    name?: string;
    bio?: string | null;
    logoUrl?: string | null;
    subdomain?: string | null;
    customDomain?: string | null;
    accentColor?: string | null;
    heroText?: string | null;
    headerImageUrl?: string | null;
    footerText?: string | null;
    themeMode?: string | null;
    layoutStyle?: string | null;
    seoTitle?: string | null;
    seoDescription?: string | null;
    allowIndexing?: boolean;
    fontFamily?: string | null;
    supportUrl?: string | null;
  }
) {
  try {
    await getAuthUser();

    // Go : PATCH /v1/media/{id}/settings.
    const res = await goFetch<{ success: boolean; publisher: GoMediaDetail['publisher'] }>(
      `/v1/media/${encodeURIComponent(mediaId)}/settings`,
      { method: 'PATCH', body: data }
    );
    revalidatePath('/settings');
    return { success: true as const, publisher: res.publisher };
  } catch (err: unknown) {
    return failure(err, t`Échec de la mise à jour`);
  }
}

export interface MediaApiKeyInfo {
  id: string;
  name: string;
  keyPrefix: string;
  scopes: string[];
  createdAt: string;
  lastUsedAt?: string | null;
  createdByUserId?: string | null;
  createdByName?: string | null;
  createdByUsername?: string | null;
}

export interface MediaApiKeyCreatedInfo extends MediaApiKeyInfo {
  secret: string;
}

/**
 * 🔑 Récupérer les clés API d'un Média.
 * RBAC : api_keys:manage (vérifié côté Go).
 */
export async function listMediaApiKeysAction(mediaId: string) {
  try {
    await getAuthUser();
    const res = await goFetch<{ keys: MediaApiKeyInfo[] }>(
      `/v1/media/${encodeURIComponent(mediaId)}/api-keys`
    );
    return { success: true as const, keys: res.keys };
  } catch (err: unknown) {
    return {
      success: false as const,
      error: err instanceof Error ? err.message : t`Impossible de récupérer les clés API`,
    };
  }
}

/**
 * 🔑 Créer une nouvelle clé API pour un Média.
 * RBAC : api_keys:manage.
 */
export async function createMediaApiKeyAction(mediaId: string, name: string, scopes: string[]) {
  try {
    await getAuthUser();
    const res = await goFetch<MediaApiKeyCreatedInfo>(
      `/v1/media/${encodeURIComponent(mediaId)}/api-keys`,
      {
        method: 'POST',
        body: { name, scopes },
      }
    );
    revalidatePath('/media');
    return { success: true as const, key: res };
  } catch (err: unknown) {
    return failure(err, t`Échec de la création de la clé API`);
  }
}

/**
 * ✏️ Renommer une clé API de Média.
 * RBAC : api_keys:manage.
 */
export async function updateMediaApiKeyAction(mediaId: string, keyId: string, name: string) {
  try {
    await getAuthUser();
    await goFetch(
      `/v1/media/${encodeURIComponent(mediaId)}/api-keys/${encodeURIComponent(keyId)}`,
      {
        method: 'PATCH',
        body: { name },
      }
    );
    revalidatePath('/media');
    return { success: true as const };
  } catch (err: unknown) {
    return failure(err, t`Échec du renommage de la clé API`);
  }
}

/**
 * 🔄 Faire tourner le secret d'une clé API de Média.
 * RBAC : api_keys:manage.
 */
export async function rotateMediaApiKeyAction(mediaId: string, keyId: string) {
  try {
    await getAuthUser();
    const res = await goFetch<MediaApiKeyCreatedInfo>(
      `/v1/media/${encodeURIComponent(mediaId)}/api-keys/${encodeURIComponent(keyId)}/rotate`,
      {
        method: 'POST',
      }
    );
    revalidatePath('/media');
    return { success: true as const, key: res };
  } catch (err: unknown) {
    return failure(err, t`Échec de la rotation de la clé API`);
  }
}

/**
 * 🗑️ Révoquer une clé API de Média.
 * RBAC : api_keys:manage.
 */
export async function revokeMediaApiKeyAction(mediaId: string, keyId: string) {
  try {
    await getAuthUser();
    await goFetch(
      `/v1/media/${encodeURIComponent(mediaId)}/api-keys/${encodeURIComponent(keyId)}`,
      {
        method: 'DELETE',
      }
    );
    revalidatePath('/media');
    return { success: true as const };
  } catch (err: unknown) {
    return failure(err, t`Échec de la révocation de la clé API`);
  }
}

// =====================================================================
// 🔗 Media Invite Links & Invite Revocation (API Go /v1/media)
// =====================================================================

export interface MediaInviteLinkDTO {
  id: string;
  mediaId: string;
  token: string;
  role: string;
  expiresAt: string | null;
  maxUses: number;
  usedCount: number;
  isRevoked: boolean;
  createdAt: string;
}

export interface MediaInviteLinkPreview {
  mediaId: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  heroText?: string | null;
  role: string;
  inviter?: {
    id: string;
    name: string | null;
    username: string | null;
    logoUrl: string | null;
  };
  expiresAt?: string | null;
  maxUses: number;
  usedCount: number;
  isValid: boolean;
  statusText: string;
}

/**
 * 🔗 Générer un lien d'invitation pour le média
 */
export async function createMediaInviteLinkAction(
  mediaId: string,
  role: string = 'writer',
  expiresInHours: number = 24,
  maxUses: number = 1
) {
  try {
    await getAuthUser();
    const res = await goFetch<{ success: boolean; link: MediaInviteLinkDTO }>(
      `/v1/media/${encodeURIComponent(mediaId)}/links`,
      {
        method: 'POST',
        body: { role, expiresInHours, maxUses },
      }
    );
    revalidatePath('/media');
    return { success: true as const, link: res.link };
  } catch (err: unknown) {
    return failure(err, t`Échec de la création du lien`);
  }
}

/**
 * 📋 Lister les liens d'invitation actifs du média
 */
export async function listMediaInviteLinksAction(mediaId: string) {
  try {
    await getAuthUser();
    const res = await goFetch<{ links: MediaInviteLinkDTO[] }>(
      `/v1/media/${encodeURIComponent(mediaId)}/links`
    );
    return { success: true as const, links: res.links ?? [] };
  } catch (err: unknown) {
    return {
      success: false as const,
      error: err instanceof Error ? err.message : t`Échec de la récupération des liens`,
      links: [] as MediaInviteLinkDTO[],
    };
  }
}

/**
 * 🚫 Révoquer un lien d'invitation de média
 */
export async function revokeMediaInviteLinkAction(mediaId: string, linkId: string) {
  try {
    await getAuthUser();
    await goFetch(
      `/v1/media/${encodeURIComponent(mediaId)}/links/${encodeURIComponent(linkId)}/revoke`,
      { method: 'POST' }
    );
    revalidatePath('/media');
    return { success: true as const };
  } catch (err: unknown) {
    return failure(err, t`Échec de la révocation du lien`);
  }
}

/**
 * 🔍 Consulter la prévisualisation d'un lien d'invitation média (public)
 */
export async function getMediaInviteLinkPreviewAction(token: string) {
  try {
    const res = await goFetch<MediaInviteLinkPreview>(
      `/v1/media/invites/link/${encodeURIComponent(token)}`
    );
    return { success: true as const, preview: res };
  } catch (err: unknown) {
    return {
      success: false as const,
      error: err instanceof Error ? err.message : t`Lien introuvable ou expiré`,
    };
  }
}

/**
 * 🚀 Accepter et rejoindre un média via son lien d'invitation
 */
export async function joinMediaByLinkAction(token: string) {
  try {
    await getAuthUser();
    const res = await goFetch<{ success: boolean; mediaId: string }>(
      `/v1/media/invites/link/${encodeURIComponent(token)}/join`,
      { method: 'POST' }
    );
    revalidatePath('/media');
    return { success: true as const, mediaId: res.mediaId };
  } catch (err: unknown) {
    return failure(err, t`Impossible de rejoindre le média`);
  }
}

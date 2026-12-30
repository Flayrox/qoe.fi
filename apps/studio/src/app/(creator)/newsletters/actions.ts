'use server';

import { createClient } from '@qoe/supabase/server';
import { revalidatePath } from 'next/cache';
import { getActiveWorkspace } from '@/lib/active-workspace';
import { goFetch } from '@qoe/sdk/actions/utils/go-client';
import { t } from '@lingui/core/macro';
import { normalizeNewsletterArticles, type NewsletterArticleOption } from './newsletter-article';

/**
 * Échec d'action : conserve le code du garde d'autorisation Go
 * (`needs_step_up` sur l'envoi d'une campagne, par ex.) pour que le client
 * puisse proposer le parcours utile au lieu d'un message muet.
 */
function failure(err: unknown, fallback: string): { success: false; error: string; code?: string } {
  const code = (err as { code?: string } | null)?.code;
  return {
    success: false as const,
    error: err instanceof Error ? err.message : fallback,
    ...(code ? { code } : {}),
  };
}

async function getContext() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error(t`Non authentifié`);
  const workspace = await getActiveWorkspace(user.id);
  return { user, publisherId: workspace.publisherId, workspaceName: workspace.name };
}

export interface EmailLinkStat {
  url: string;
  clicks: number;
  uniqueRecipients: number;
}

export interface EmailMessageStat {
  messageType: string;
  messageId: string;
  title: string;
  clicks: number;
  uniqueRecipients: number;
}

export interface NewsletterClickStats {
  clicks: number;
  uniqueRecipients: number;
  links: EmailLinkStat[];
  messages: EmailMessageStat[];
}

function toNumber(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function toText(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

export interface NewsletterIssue {
  id: string;
  publisherId: string;
  subject: string;
  previewText: string | null;
  html: string;
  /** Article annoncé. null = message libre (Pro) ou digest. */
  articleId: string | null;
  /** Brouillon généré depuis plusieurs articles (ouvert à tous). */
  isDigest?: boolean;
  status: string;
  totalRecipients: number;
  sentCount: number;
  failedCount: number;
  createdAt: string;
  updatedAt: string;
  sentAt: string | null;
}

export async function listNewslettersAction() {
  const { publisherId } = await getContext();
  try {
    const res = await goFetch<{ items: NewsletterIssue[] }>(
      `/v1/newsletters?publisherId=${encodeURIComponent(publisherId)}`
    );
    return { success: true as const, items: res.items ?? [] };
  } catch (err) {
    return failure(err, t`Erreur serveur`);
  }
}

export async function getNewsletterClickStatsAction(): Promise<
  | {
      success: true;
      stats: NewsletterClickStats;
    }
  | { success: false; error: string; code?: string }
> {
  const { publisherId } = await getContext();
  try {
    const raw = await goFetch<Partial<NewsletterClickStats>>(
      `/v1/newsletters/stats?publisherId=${encodeURIComponent(publisherId)}`
    );
    return {
      success: true as const,
      stats: {
        clicks: toNumber(raw.clicks),
        uniqueRecipients: toNumber(raw.uniqueRecipients),
        links: Array.isArray(raw.links)
          ? raw.links.map((link) => ({
              url: toText(link?.url),
              clicks: toNumber(link?.clicks),
              uniqueRecipients: toNumber(link?.uniqueRecipients),
            }))
          : [],
        messages: Array.isArray(raw.messages)
          ? raw.messages.map((message) => ({
              messageType: toText(message?.messageType),
              messageId: toText(message?.messageId),
              title: toText(message?.title),
              clicks: toNumber(message?.clicks),
              uniqueRecipients: toNumber(message?.uniqueRecipients),
            }))
          : [],
      },
    };
  } catch (err) {
    return failure(err, t`Statistiques de clics indisponibles`);
  }
}

export interface NewsletterSenderIdentity {
  localPart: string;
  address: string;
}

export async function getNewsletterSenderAction(): Promise<
  { success: true; sender: NewsletterSenderIdentity } | { success: false; error: string }
> {
  const { publisherId } = await getContext();
  try {
    const raw = await goFetch<{ localPart?: unknown; address?: unknown }>(
      `/v1/newsletters/sender?publisherId=${encodeURIComponent(publisherId)}`
    );
    return {
      success: true as const,
      sender: {
        localPart: toText(raw.localPart),
        address: toText(raw.address),
      },
    };
  } catch (err) {
    return failure(err, t`Adresse d'envoi indisponible`);
  }
}

export async function listNewsletterArticlesAction(): Promise<
  { success: true; items: NewsletterArticleOption[] } | { success: false; error: string }
> {
  const { publisherId } = await getContext();
  try {
    const res = await goFetch<{ items?: unknown }>(
      `/v1/newsletters/articles?publisherId=${encodeURIComponent(publisherId)}`
    );
    return { success: true as const, items: normalizeNewsletterArticles(res.items) };
  } catch (err) {
    return failure(err, t`Articles indisponibles`);
  }
}

export async function createNewsletterAction(input: {
  subject: string;
  previewText: string;
  html: string;
  articleId?: string | null;
}) {
  const { publisherId } = await getContext();
  const subject = input.subject?.trim();
  const html = input.html?.trim();
  if (!subject || !html) return { success: false as const, error: t`Sujet et contenu requis` };

  try {
    const issue = await goFetch<NewsletterIssue>('/v1/newsletters', {
      method: 'POST',
      body: {
        publisherId,
        subject,
        previewText: input.previewText?.trim() ?? '',
        html,
        articleId: input.articleId ?? null,
      },
    });
    revalidatePath('/newsletters');
    // L'issue créée est renvoyée : le compositeur peut enchaîner sur un
    // envoi sans relire toute la liste pour retrouver l'identifiant.
    return { success: true as const, issue };
  } catch (err) {
    return failure(err, t`Erreur serveur`);
  }
}

export async function createDigestAction(days = 7) {
  const { publisherId } = await getContext();
  try {
    const issue = await goFetch<NewsletterIssue>('/v1/newsletters/digest', {
      method: 'POST',
      body: { publisherId, days, limit: 5 },
    });
    revalidatePath('/newsletters');
    return { success: true as const, issue };
  } catch (err) {
    return failure(err, t`Erreur serveur`);
  }
}

export async function updateNewsletterAction(
  id: string,
  input: { subject: string; previewText: string; html: string; articleId?: string | null }
) {
  const { publisherId } = await getContext();
  const subject = input.subject?.trim();
  const html = input.html?.trim();
  if (!subject || !html) return { success: false as const, error: t`Sujet et contenu requis` };

  try {
    const issue = await goFetch<NewsletterIssue>(`/v1/newsletters/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: {
        publisherId,
        subject,
        previewText: input.previewText?.trim() ?? '',
        html,
        articleId: input.articleId ?? null,
      },
    });
    revalidatePath('/newsletters');
    return { success: true as const, issue };
  } catch (err) {
    return failure(err, t`Erreur serveur`);
  }
}

export async function deleteNewsletterAction(id: string) {
  await getContext();
  try {
    await goFetch(`/v1/newsletters/${encodeURIComponent(id)}`, { method: 'DELETE' });
    revalidatePath('/newsletters');
    return { success: true as const };
  } catch (err) {
    return failure(err, t`Erreur serveur`);
  }
}

export async function sendNewsletterAction(id: string) {
  await getContext();
  try {
    await goFetch(`/v1/newsletters/${encodeURIComponent(id)}/send`, { method: 'POST' });
    revalidatePath('/newsletters');
    return { success: true as const };
  } catch (err) {
    return failure(err, t`Erreur serveur`);
  }
}

// =====================================================================
// 📬 Page Newsletters — Hub de configuration & d'envoi
// =====================================================================
// 1. Configuration de diffusion & identité d'expéditeur (nom, logo, footer).
// 2. Message direct (Broadcast réservé aux abonnés PRO).
// 3. Historique & métriques des campagnes envoyées.

import { redirect } from 'next/navigation';
import { requireUser } from '@qoe/auth/current-user';
import { getActiveWorkspace } from '@/lib/active-workspace';
import {
  getNewsletterClickStatsAction,
  getNewsletterSenderAction,
  listNewsletterArticlesAction,
  listNewslettersAction,
  type NewsletterClickStats,
  type NewsletterIssue,
} from './actions';
import { getEmailSettingsAction, type PublisherEmailSettings } from '@/features/settings/actions';
import { NewsletterClient } from './NewsletterClient';
import { t } from '@lingui/core/macro';

interface NewslettersPageProps {
  searchParams?: Promise<{ articleId?: string }>;
}

export default async function NewslettersPage({ searchParams }: NewslettersPageProps) {
  const user = await requireUser();
  if (!user) redirect('/login');
  const { articleId } = (await searchParams) ?? {};

  const workspace = await getActiveWorkspace(user.id);
  const [newslettersRes, emailSettingsRes, clickStatsRes, articlesRes, senderRes] =
    await Promise.all([
      listNewslettersAction(),
      getEmailSettingsAction(workspace.publisherId).catch(() => null),
      getNewsletterClickStatsAction().catch(() => null),
      listNewsletterArticlesAction().catch(() => null),
      getNewsletterSenderAction().catch(() => null),
    ]);

  const items: NewsletterIssue[] = newslettersRes.success ? newslettersRes.items : [];
  const clickStats: NewsletterClickStats | null = clickStatsRes?.success
    ? clickStatsRes.stats
    : null;
  const emailSettings: PublisherEmailSettings | null = emailSettingsRes
    ? emailSettingsRes.emailSettings
    : null;
  const emailPro = Boolean(emailSettingsRes?.emailPro);
  const publisherName = emailSettingsRes?.publisherName || workspace.name || t`Votre média`;
  const articles = articlesRes?.success ? articlesRes.items : [];
  const senderAddress = senderRes?.success ? senderRes.sender.address : null;

  return (
    <NewsletterClient
      initialIssues={items}
      initialArticles={articles}
      initialArticleId={articleId ?? null}
      initialClickStats={clickStats}
      publisherId={workspace.publisherId}
      publisherName={publisherName}
      senderAddress={senderAddress}
      initialEmailSettings={emailSettings}
      emailPro={emailPro}
      locales={emailSettingsRes?.locales ?? ['fr', 'en']}
      accentColor={emailSettingsRes?.accentColor}
      logoUrl={emailSettingsRes?.logoUrl}
    />
  );
}

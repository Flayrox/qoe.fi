import type { Metadata } from 'next';
import { ExitCard } from '@qoe/ui';
import { t } from '@lingui/core/macro';
import { initI18n } from '@qoe/i18n/server';

interface PageProps {
  searchParams: Promise<{ url?: string }>;
}

export async function generateMetadata(): Promise<Metadata> {
  await initI18n();
  return {
    title: t`Redirection externe | Qoefi`,
    description: t`Avertissement avant redirection vers un site externe.`,
    robots: { index: false, follow: false },
  };
}

export default async function CoreExitPage({ searchParams }: PageProps) {
  const { url: rawTargetUrl } = await searchParams;

  return (
    <div className="container mx-auto px-4 py-8">
      <ExitCard targetUrl={rawTargetUrl} publisherName="Qoefi" onBackUrl="/home" />
    </div>
  );
}

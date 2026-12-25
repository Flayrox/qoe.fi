// =====================================================================
// 📰 /quoi-de-neuf — historique public des versions (vitrine)
// =====================================================================
// Le contenu vient de `@qoe/config/changelog` (fichier versionné) : la page
// ne charge rien en base et reste accessible à tous les visiteurs.
// =====================================================================

import type { Metadata } from 'next';
import { getLanguage } from '@qoe/i18n/server';
import { WhatsNewView } from '@qoe/ui';

const landingUrl = (process.env.NEXT_PUBLIC_LANDING_URL || 'https://hi.qoe.fi').replace(/\/$/, '');

export async function generateMetadata(): Promise<Metadata> {
  const isFr = (await getLanguage()) !== 'en';
  const title = isFr ? 'Quoi de neuf — qoefi' : 'What’s new — qoefi';
  const description = isFr
    ? 'Nouveautés, améliorations et correctifs de la plateforme qoefi, datés et classés par version.'
    : 'New features, improvements and fixes on the qoefi platform, dated and sorted by version.';

  return {
    title,
    description,
    alternates: { canonical: `${landingUrl}/quoi-de-neuf` },
    robots: { index: true, follow: true },
    openGraph: {
      type: 'website',
      title,
      description,
      url: `${landingUrl}/quoi-de-neuf`,
      siteName: 'qoefi',
      images: [{ url: `${landingUrl}/sahara-4-3.jpeg`, width: 1200, height: 900, alt: title }],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [`${landingUrl}/sahara-4-3.jpeg`],
    },
  };
}

export default async function WhatsNewPage() {
  const locale = await getLanguage();
  return <WhatsNewView locale={locale} homeHref="/" supportHref="/support" />;
}

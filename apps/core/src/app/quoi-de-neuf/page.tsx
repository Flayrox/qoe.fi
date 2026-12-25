// =====================================================================
// 📰 /quoi-de-neuf — historique public des versions (lecteur)
// =====================================================================
// Même page que la vitrine, servie sur qoe.fi pour que le lien par défaut de
// la bannière d'annonce fonctionne quel que soit l'hôte. Hors du groupe
// (reader) : aucun compte ni coquille de navigation requis.
// =====================================================================

import type { Metadata } from 'next';
import { getLanguage } from '@qoe/i18n/server';
import { WhatsNewView } from '@qoe/ui';

const appUrl = (process.env.NEXT_PUBLIC_APP_URL || 'https://qoe.fi').replace(/\/$/, '');

export async function generateMetadata(): Promise<Metadata> {
  const isFr = (await getLanguage()) !== 'en';
  const title = isFr ? 'Quoi de neuf — qoefi' : 'What’s new — qoefi';
  const description = isFr
    ? 'Nouveautés, améliorations et correctifs de la plateforme qoefi, datés et classés par version.'
    : 'New features, improvements and fixes on the qoefi platform, dated and sorted by version.';

  return {
    title,
    description,
    alternates: { canonical: `${appUrl}/quoi-de-neuf` },
    robots: { index: true, follow: true },
    openGraph: {
      type: 'website',
      title,
      description,
      url: `${appUrl}/quoi-de-neuf`,
      siteName: 'qoefi',
    },
    twitter: {
      card: 'summary',
      title,
      description,
    },
  };
}

export default async function WhatsNewPage() {
  const locale = await getLanguage();
  return (
    <WhatsNewView
      locale={locale}
      homeHref="/home"
      supportHref="/support"
      mainId="contenu-principal"
    />
  );
}

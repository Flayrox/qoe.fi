// =====================================================================
// 🩺 /statut — état public du service (vitrine)
// =====================================================================
// Page sobre, sans compte : elle sonde l'API au chargement, affiche aussi
// l'incident global actif (annonce de type alerte / urgent) et renvoie vers
// le support en cas de problème.
// =====================================================================

import type { Metadata } from 'next';
import { getLanguage } from '@qoe/i18n/server';
import { fetchPublicAnnouncement } from '@qoe/config/announcement';
import { checkApiStatus } from '@/lib/service-status';
import { ServiceStatusView } from '@qoe/ui';

const landingUrl = (process.env.NEXT_PUBLIC_LANDING_URL || 'https://hi.qoe.fi').replace(/\/$/, '');

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const isFr = (await getLanguage()) !== 'en';
  const title = isFr ? 'État du service — qoefi' : 'Service status — qoefi';
  const description = isFr
    ? 'État public des services qoefi : disponibilité de l’API et informations en cas d’incident.'
    : 'Public status of qoefi services: API availability and information during incidents.';

  return {
    title,
    description,
    alternates: { canonical: `${landingUrl}/statut` },
    robots: { index: true, follow: true },
    openGraph: {
      type: 'website',
      title,
      description,
      url: `${landingUrl}/statut`,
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

export default async function StatusPage() {
  const locale = await getLanguage();
  const [status, incident] = await Promise.all([checkApiStatus(), fetchPublicAnnouncement()]);

  return (
    <ServiceStatusView
      status={status}
      locale={locale}
      incident={incident}
      supportHref="/support"
      whatsNewHref="/quoi-de-neuf"
      homeHref="/"
    />
  );
}

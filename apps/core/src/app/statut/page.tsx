// =====================================================================
// 🩺 /statut — état public du service (lecteur)
// =====================================================================
// Même page que la vitrine : sonde /healthz + incident global actif.
// Hors du groupe (reader) : aucun compte ni coquille de navigation requis.
// =====================================================================

import type { Metadata } from 'next';
import { getLanguage } from '@qoe/i18n/server';
import { fetchPublicAnnouncement } from '@qoe/config/announcement';
import { checkApiStatus } from '@qoe/config/service-status';
import { ServiceStatusView } from '@qoe/ui';

const appUrl = (process.env.NEXT_PUBLIC_APP_URL || 'https://qoe.fi').replace(/\/$/, '');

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
    alternates: { canonical: `${appUrl}/statut` },
    robots: { index: true, follow: true },
    openGraph: {
      type: 'website',
      title,
      description,
      url: `${appUrl}/statut`,
      siteName: 'qoefi',
      images: [
        {
          url: `${(process.env.NEXT_PUBLIC_LANDING_URL || 'https://hi.qoe.fi').replace(/\/$/, '')}/sahara-4-3.jpeg`,
          width: 1200,
          height: 900,
          alt: title,
        },
      ],
    },
    twitter: { card: 'summary_large_image', title, description },
    // (image OG par défaut de la vitrine, partagée par le lecteur)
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
      homeHref="/home"
      mainId="contenu-principal"
    />
  );
}

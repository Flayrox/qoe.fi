// =====================================================================
// 📴 /hors-ligne — page publique quand le réseau du visiteur est coupé
// =====================================================================
// Précachée par le service worker (`public/sw.js`) et servie en repli
// lorsqu'une navigation échoue hors ligne. Aucun accès base ni API.
// =====================================================================

import type { Metadata } from 'next';
import { getLanguage } from '@qoe/i18n/server';
import { getLandingAppUrl } from '@qoe/config';
import { OfflineView } from '@qoe/ui';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const isFr = (await getLanguage()) !== 'en';
  return {
    title: isFr ? 'Hors ligne — qoefi' : 'Offline — qoefi',
    description: isFr
      ? 'Vous n’êtes pas connecté à Internet. Reconnectez-vous puis réessayez.'
      : 'You are not connected to the Internet. Reconnect and try again.',
    robots: { index: false, follow: false },
  };
}

export default async function OfflinePage() {
  const locale = await getLanguage();
  const landingUrl = getLandingAppUrl();
  return <OfflineView locale={locale} homeHref="/" statusHref={`${landingUrl}/statut`} />;
}

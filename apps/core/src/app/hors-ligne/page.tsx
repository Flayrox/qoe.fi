// =====================================================================
// 📴 /hors-ligne — page publique quand le réseau du visiteur est coupé
// =====================================================================

import type { Metadata } from 'next';
import { getLanguage } from '@qoe/i18n/server';
import { OfflineView } from '@qoe/ui';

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
  return (
    <OfflineView locale={locale} homeHref="/home" statusHref="/statut" mainId="contenu-principal" />
  );
}

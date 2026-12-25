// =====================================================================
// 🛠️ /maintenance — page stable de maintenance (apps/tenants)
// =====================================================================
// Servie par le proxy quand QOE_MAINTENANCE_MODE=1, sur les domaines tenants
// comme sur les domaines système. Aucun accès base ni API : elle doit rester
// disponible même quand le reste de la plateforme est arrêté.
// =====================================================================

import type { Metadata } from 'next';
import { getLanguage } from '@qoe/i18n/server';
import { getLandingAppUrl } from '@qoe/config';
import { parseMaintenanceConfig } from '@qoe/config/service-status';
import { MaintenanceView } from '@qoe/ui';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const isFr = (await getLanguage()) !== 'en';
  return {
    title: 'Maintenance — qoefi',
    description: isFr
      ? 'qoefi est momentanément en maintenance. Le service revient dans un instant.'
      : 'qoefi is temporarily under maintenance. The service will be back shortly.',
    robots: { index: false, follow: false },
  };
}

export default async function MaintenancePage() {
  const locale = await getLanguage();
  const config = parseMaintenanceConfig();
  const landingUrl = getLandingAppUrl();
  return (
    <MaintenanceView
      locale={locale}
      message={config.message}
      until={config.until}
      statusHref={`${landingUrl}/statut`}
      supportHref={`${landingUrl}/support`}
      homeHref="/"
    />
  );
}

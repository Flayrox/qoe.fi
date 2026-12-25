// =====================================================================
// 🛠️ /maintenance — page publique de maintenance (pilotée par env)
// =====================================================================
// QOE_MAINTENANCE_MODE=1 active le proxy de maintenance ; ce message et la
// date de retour éventuelle viennent de QOE_MAINTENANCE_MESSAGE / _UNTIL.
// =====================================================================

import type { Metadata } from 'next';
import { getLanguage } from '@qoe/i18n/server';
import { parseMaintenanceConfig } from '@qoe/config/service-status';
import { MaintenanceView } from '@qoe/ui';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const isFr = (await getLanguage()) !== 'en';
  return {
    title: isFr ? 'Maintenance — qoefi' : 'Maintenance — qoefi',
    description: isFr
      ? 'qoefi est momentanément en maintenance. Le service revient dans un instant.'
      : 'qoefi is temporarily under maintenance. The service will be back shortly.',
    robots: { index: false, follow: false },
  };
}

export default async function MaintenancePage() {
  const locale = await getLanguage();
  const config = parseMaintenanceConfig();
  return (
    <MaintenanceView
      locale={locale}
      message={config.message}
      until={config.until}
      statusHref="/statut"
      supportHref="/support"
      homeHref="/"
    />
  );
}

import { t } from '@lingui/core/macro';
import { initI18n } from '@qoe/i18n/server';
import AccountSettingsRoute from '../page';

export async function generateMetadata() {
  await initI18n();
  return {
    title: t`Mes newsletters | qoefi`,
    description: t`Gérez vos abonnements aux newsletters et vos préférences de réception par e-mail sur qoefi.`,
  };
}

// La navigation des réglages reste persistante sur toutes les sections :
// /settings/subscriptions réutilise le shell Core complet.
export default function SubscriptionsSettingsPage() {
  return AccountSettingsRoute();
}

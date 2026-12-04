// =====================================================================
// ⚖️ Mes recours — contester les mesures visant mon compte (tranche 6)
// =====================================================================
// L'ouverture d'un recours ne lève jamais rien : seule une décision staff
// overturned lève (faux positif avéré). Y compris suspendu : contester
// reste possible (l'auth n'exclut pas les suspendus).
// =====================================================================

import { createClient } from '@qoe/supabase/server';
import { Scale } from 'lucide-react';
import { listMyAppealsAction } from '@qoe/sdk';
import { getLanguage } from '@qoe/i18n/server';
import { t } from '@lingui/core/macro';
import { AppealsApp } from './components/appeals-app';

export async function generateMetadata() {
  const isFr = (await getLanguage()) === 'fr';
  return {
    title: isFr ? 'Mes recours | qoefi' : 'My appeals | qoefi',
    description: isFr
      ? 'Contestez les mesures de modération visant votre compte et suivez vos dossiers.'
      : 'Appeal moderation measures against your account and track your cases.',
  };
}

export default async function RecoursPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return (
      <div className="max-w-3xl mx-auto p-8 text-center">
        <Scale className="w-8 h-8 mx-auto mb-3 opacity-50 text-muted-foreground" />
        <p className="text-muted-foreground">{t`Connectez-vous pour accéder à vos recours.`}</p>
      </div>
    );
  }

  const res = await listMyAppealsAction({ limit: 20 });
  const initialItems = res.ok && Array.isArray(res.data?.items) ? res.data.items : [];

  return <AppealsApp userId={user.id} initialItems={initialItems} />;
}

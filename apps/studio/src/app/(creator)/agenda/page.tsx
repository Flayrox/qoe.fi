// =====================================================================
// 🗓️ Agenda Page — apps/studio/src/app/(creator)/agenda/page.tsx
// =====================================================================
// Page serveur : résout l'utilisateur, sa publication active et charge
// l'agenda (articles, pensées, idées, échéances, préférences) via Go.
// =====================================================================

import { t } from '@lingui/core/macro';
import { getAgendaAction } from '@qoe/sdk/actions/agenda';
import { getEditorCapabilitiesAction } from '@qoe/sdk/actions/articles';
import { createClient } from '@qoe/supabase/server';
import { getLanguage } from '@qoe/i18n/server';
import { normalizeAgendaPreferences, type AgendaPayload } from '@qoe/config';
import { getActiveWorkspace } from '@/lib/active-workspace';
import { AgendaClient } from './agenda-client';

export default async function AgendaPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const language = await getLanguage().catch(() => 'fr');
  const locale = language === 'en' ? 'en-US' : 'fr-FR';

  let publisherId = 'default';
  let publisherName = '';
  let publisherType = 'PERSONAL';
  let canPublish = false;

  if (user) {
    try {
      const workspace = await getActiveWorkspace(user.id);
      publisherId = workspace.publisherId;
      publisherName = workspace.name;
      publisherType = workspace.type;
    } catch {
      // Workspace indisponible : l'agenda se charge avec un état vide.
    }
  }

  const [agendaRes, capsRes] = await Promise.all([
    publisherId !== 'default'
      ? getAgendaAction({ publisherId })
      : Promise.resolve({
          ok: false as const,
          error: { message: t`Impossible de charger l'agenda.` },
        }),
    getEditorCapabilitiesAction().catch(() => null),
  ]);

  const initialData: AgendaPayload =
    agendaRes && agendaRes.ok
      ? {
          ...agendaRes.data,
          preferences: normalizeAgendaPreferences(agendaRes.data.preferences),
        }
      : {
          items: [],
          publications:
            publisherId !== 'default'
              ? [
                  {
                    id: publisherId,
                    name: publisherName || t`Publication`,
                    type: publisherType,
                  },
                ]
              : [],
          preferences: normalizeAgendaPreferences({
            publisherId: publisherId !== 'default' ? publisherId : undefined,
          }),
        };

  if (capsRes && capsRes.ok) {
    canPublish = Boolean(capsRes.data?.canPublish);
  }

  return (
    <div className="py-4">
      <AgendaClient
        key={publisherId}
        initialData={initialData}
        publisherId={publisherId}
        canPublish={canPublish}
        locale={locale}
      />
    </div>
  );
}

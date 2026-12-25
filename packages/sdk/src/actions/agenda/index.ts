'use server';

// =====================================================================
// 🗓️ actions/agenda — Server Actions de l'agenda éditorial
// =====================================================================
// Contrat fin au-dessus de l'API Go (/v1/agenda) :
//   - lecture agrégée (articles, pensées, idées, échéances, préférences)
//   - préférences serveur (fuseau, début de semaine, vue par défaut)
//   - idées et échéances (création, modification, suppression)
// La programmation des articles et des pensées passe par les actions
// dédiées (`scheduleArticleAction`, `schedulePostAction`).
// =====================================================================

import type { AgendaItem, AgendaPayload, AgendaPreferences } from '@qoe/config';
import { revalidatePath } from 'next/cache';
import { goFetch } from '../utils/go-client';
import { safeAction } from '../utils/safe-action';

export interface AgendaInput {
  publisherId?: string;
}

export interface AgendaPreferencesInput extends AgendaInput {
  timezone?: string;
  weekStart?: 0 | 1 | 6;
  defaultView?: 'month' | 'week';
}

export interface CreateAgendaEntryInput extends AgendaInput {
  kind: 'idea' | 'deadline';
  title: string;
  notes?: string;
  /** Date/heure RFC3339 (UTC) de l'échéance. */
  dueAt?: string;
}

export interface UpdateAgendaEntryInput {
  id: string;
  title?: string;
  /** Chaîne vide pour effacer les notes. */
  notes?: string;
  /** Chaîne vide pour effacer la date (idées uniquement). */
  dueAt?: string;
}

function agendaQuery(publisherId?: string): string {
  const clean = publisherId?.trim();
  return clean ? `?publisherId=${encodeURIComponent(clean)}` : '';
}

/** Charge complète de l'agenda de la publication active. */
export const getAgendaAction = safeAction<AgendaInput, AgendaPayload>(async (input) => {
  return goFetch<AgendaPayload>(`/v1/agenda${agendaQuery(input?.publisherId)}`, {
    method: 'GET',
  });
});

/** Préférences d'agenda enregistrées pour la publication. */
export const getAgendaPreferencesAction = safeAction<AgendaInput, AgendaPreferences>(
  async (input) => {
    return goFetch<AgendaPreferences>(`/v1/agenda/preferences${agendaQuery(input?.publisherId)}`, {
      method: 'GET',
    });
  }
);

/** Enregistre tout ou partie des préférences d'agenda. */
export const updateAgendaPreferencesAction = safeAction<AgendaPreferencesInput, AgendaPreferences>(
  async (input) => {
    const body: Record<string, unknown> = {};
    if (input.publisherId) body.publisherId = input.publisherId;
    if (input.timezone !== undefined) body.timezone = input.timezone;
    if (input.weekStart !== undefined) body.weekStart = input.weekStart;
    if (input.defaultView !== undefined) body.defaultView = input.defaultView;
    const res = await goFetch<AgendaPreferences>('/v1/agenda/preferences', {
      method: 'PATCH',
      body,
    });
    revalidatePath('/agenda');
    revalidatePath('/settings');
    return res;
  }
);

/** Ajoute une idée ou une échéance dans l'agenda. */
export const createAgendaEntryAction = safeAction<CreateAgendaEntryInput, AgendaItem>(
  async (input) => {
    const body: Record<string, unknown> = {
      kind: input.kind,
      title: input.title,
    };
    if (input.publisherId) body.publisherId = input.publisherId;
    if (input.notes !== undefined) body.notes = input.notes;
    if (input.dueAt !== undefined) body.dueAt = input.dueAt;
    const res = await goFetch<AgendaItem>('/v1/agenda/entries', { method: 'POST', body });
    revalidatePath('/agenda');
    return res;
  }
);

/** Modifie une idée ou une échéance. */
export const updateAgendaEntryAction = safeAction<UpdateAgendaEntryInput, AgendaItem>(
  async (input) => {
    const body: Record<string, unknown> = {};
    if (input.title !== undefined) body.title = input.title;
    if (input.notes !== undefined) body.notes = input.notes;
    if (input.dueAt !== undefined) body.dueAt = input.dueAt;
    const res = await goFetch<AgendaItem>(`/v1/agenda/entries/${encodeURIComponent(input.id)}`, {
      method: 'PATCH',
      body,
    });
    revalidatePath('/agenda');
    return res;
  }
);

/** Supprime une idée ou une échéance. */
export const deleteAgendaEntryAction = safeAction<string, { deleted: boolean }>(async (id) => {
  const res = await goFetch<{ deleted: boolean }>(`/v1/agenda/entries/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  revalidatePath('/agenda');
  return res;
});

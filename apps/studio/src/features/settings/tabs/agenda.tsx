'use client';

import React, { useMemo, useState } from 'react';
import { t } from '@lingui/core/macro';
import { CalendarDays } from 'lucide-react';
import {
  AGENDA_COMMON_TIMEZONES,
  listAgendaTimezones,
  normalizeAgendaPreferences,
  type AgendaPreferences,
  type AgendaView,
  type AgendaWeekStart,
} from '@qoe/config';
import { Button } from '@qoe/ui/button';
import { Select } from '@qoe/ui/select';
import { Tab, TabList, Tabs } from '@qoe/ui/tabs';
import { toast } from '@qoe/ui/toast';
import { updateAgendaPreferencesAction } from '@qoe/sdk/actions/agenda';
import { StudioRow, StudioRowList, StudioSection } from '@/components/studio-page';

export interface AgendaTabProps {
  publisherId: string;
  initialPreferences: AgendaPreferences;
  onSaved?: (preferences: AgendaPreferences) => void;
}

/**
 * Réglages de l'agenda éditorial : fuseau horaire, jour de début de semaine
 * et vue par défaut. Enregistrés côté serveur (PATCH /v1/agenda/preferences)
 * par publication ; les valeurs viennent de la couche partagée @qoe/config.
 */
export function AgendaTab({ publisherId, initialPreferences, onSaved }: AgendaTabProps) {
  const normalizedInitial = useMemo(
    () => normalizeAgendaPreferences({ ...initialPreferences, publisherId }),
    [initialPreferences, publisherId]
  );
  const [baseline, setBaseline] = useState<AgendaPreferences>(normalizedInitial);
  const [prefs, setPrefs] = useState<AgendaPreferences>(normalizedInitial);
  const [saving, setSaving] = useState(false);

  const hasChanges =
    prefs.timezone !== baseline.timezone ||
    prefs.weekStart !== baseline.weekStart ||
    prefs.defaultView !== baseline.defaultView;

  const timezoneOptions = useMemo(() => {
    const merged = Array.from(new Set([...AGENDA_COMMON_TIMEZONES, ...listAgendaTimezones()]));
    if (prefs.timezone && !merged.includes(prefs.timezone)) {
      merged.unshift(prefs.timezone);
    }
    return merged.map((timezone) => ({ id: timezone, label: timezone }));
  }, [prefs.timezone]);

  const weekStartOptions = useMemo(
    () => [
      { id: '1', label: t`Lundi` },
      { id: '0', label: t`Dimanche` },
      { id: '6', label: t`Samedi` },
    ],
    []
  );

  const handleSave = async () => {
    if (saving || !hasChanges) return;
    setSaving(true);
    try {
      const res = await updateAgendaPreferencesAction({
        publisherId,
        timezone: prefs.timezone,
        weekStart: prefs.weekStart,
        defaultView: prefs.defaultView,
      });
      if (!res.ok) {
        toast.error(res.error.message || t`Impossible d'enregistrer les préférences de l'agenda.`);
        return;
      }
      const saved = normalizeAgendaPreferences({ ...res.data, publisherId });
      setBaseline(saved);
      setPrefs(saved);
      onSaved?.(saved);
      toast.success(t`Préférences de l'agenda enregistrées`);
    } catch {
      toast.error(t`Impossible d'enregistrer les préférences de l'agenda.`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <StudioSection
        title={t`Agenda éditorial`}
        icon={CalendarDays}
        actions={
          <Button
            type="button"
            variant="solid"
            tone="brand"
            size="sm"
            onClick={() => void handleSave()}
            loading={saving}
            disabled={!hasChanges || saving}
          >
            {t`Enregistrer les préférences`}
          </Button>
        }
      >
        <StudioRowList>
          <StudioRow
            title={t`Fuseau horaire`}
            description={t`Les dates et heures de l'agenda — et les programmations créées depuis l'agenda — suivent ce fuseau.`}
            htmlFor="agenda-timezone"
          >
            <Select
              id="agenda-timezone"
              label={t`Fuseau horaire`}
              hideLabel
              options={timezoneOptions}
              value={prefs.timezone}
              onValueChange={(value) => setPrefs((prev) => ({ ...prev, timezone: value }))}
              size="sm"
              className="w-64 max-w-full"
            />
          </StudioRow>

          <StudioRow
            title={t`Début de la semaine`}
            description={t`Premier jour affiché dans la grille du mois et dans la vue liste de la semaine.`}
            htmlFor="agenda-week-start"
          >
            <Select
              id="agenda-week-start"
              label={t`Début de la semaine`}
              hideLabel
              options={weekStartOptions}
              value={String(prefs.weekStart)}
              onValueChange={(value) =>
                setPrefs((prev) => ({
                  ...prev,
                  weekStart: Number(value) as AgendaWeekStart,
                }))
              }
              size="sm"
              className="w-44"
            />
          </StudioRow>

          <StudioRow
            title={t`Affichage par défaut`}
            description={t`Vue ouverte quand vous arrivez sur l'agenda.`}
          >
            <Tabs
              variant="segmented"
              size="sm"
              value={prefs.defaultView}
              onValueChange={(value) =>
                setPrefs((prev) => ({
                  ...prev,
                  defaultView: (value === 'week' ? 'week' : 'month') as AgendaView,
                }))
              }
            >
              <TabList aria-label={t`Affichage par défaut de l'agenda`}>
                <Tab id="month">{t`Mois`}</Tab>
                <Tab id="week">{t`Semaine`}</Tab>
              </TabList>
            </Tabs>
          </StudioRow>
        </StudioRowList>
      </StudioSection>

      <p className="type-size-xs leading-relaxed text-muted-foreground">
        {t`Ces réglages sont enregistrés côté serveur pour cette publication. Vous pouvez aussi basculer entre la vue Mois et la vue Semaine directement depuis l'agenda.`}
      </p>
    </div>
  );
}

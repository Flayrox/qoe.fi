'use client';

import React, { useCallback, useMemo, useState } from 'react';
import Link from 'next/link';
import { t } from '@lingui/core/macro';
import {
  addAgendaMonths,
  addCivilDays,
  agendaDateKey,
  agendaMonthLabel,
  buildAgendaWeek,
  civilDateKey,
  formatAgendaCivilDate,
  normalizeAgendaPreferences,
  parseCivilDateKey,
  routes,
  type AgendaItem,
  type AgendaItemState,
  type AgendaPayload,
  type AgendaView,
  type CivilDate,
} from '@qoe/config';
import {
  AgendaItemButton,
  AgendaMonthGrid,
  AgendaStateBadge,
  AgendaWeekList,
  Icon,
  IconButton,
} from '@qoe/ui';
import { Button } from '@qoe/ui/button';
import { Select } from '@qoe/ui/select';
import { Tab, TabList, Tabs } from '@qoe/ui/tabs';
import { toast } from '@qoe/ui/toast';
import { getAgendaAction, updateAgendaPreferencesAction } from '@qoe/sdk/actions/agenda';
import { StudioHeader, StudioPage } from '@/components/studio-page';
import { AgendaEntryDialog } from '@/features/agenda/components/AgendaEntryDialog';
import { AgendaItemDetailsDialog } from '@/features/agenda/components/AgendaItemDetailsDialog';
import { SchedulePublicationDialog } from '@/features/agenda/components/SchedulePublicationDialog';
import {
  canScheduleAgendaItem,
  formatAgendaWeekRange,
  groupAgendaItemsByDay,
} from '@/features/agenda/lib/agenda';
import { todayCivil } from '@/features/agenda/lib/schedule';

const LEGEND_STATES: AgendaItemState[] = ['draft', 'scheduled', 'published', 'idea', 'deadline'];

export interface AgendaClientProps {
  initialData: AgendaPayload;
  publisherId: string;
  canPublish: boolean;
  locale?: string;
}

export function AgendaClient({
  initialData,
  publisherId,
  canPublish,
  locale = 'fr-FR',
}: AgendaClientProps) {
  const [data, setData] = useState<AgendaPayload>(() => ({
    ...initialData,
    preferences: normalizeAgendaPreferences(initialData.preferences),
  }));
  const [activePublisherId, setActivePublisherId] = useState(
    initialData.preferences.publisherId ?? publisherId
  );
  const [view, setView] = useState<AgendaView>(initialData.preferences.defaultView);
  const timezone = data.preferences.timezone;
  const weekStart = data.preferences.weekStart;

  const initialToday = todayCivil(timezone);
  const [cursor, setCursor] = useState<CivilDate>(initialToday);
  const [selectedKey, setSelectedKey] = useState<string>(civilDateKey(initialToday));
  const [switching, setSwitching] = useState(false);

  const [detailsItem, setDetailsItem] = useState<AgendaItem | null>(null);
  const [scheduleTarget, setScheduleTarget] = useState<AgendaItem | null>(null);
  const [entryDialog, setEntryDialog] = useState<{
    entry: AgendaItem | null;
    kind: 'idea' | 'deadline';
  } | null>(null);

  const todayKey = useMemo(
    () => agendaDateKey(new Date(), timezone) ?? civilDateKey(initialToday),
    // initialToday est dérivé du fuseau courant : un seul recalcul par fuseau.
    [timezone]
  );

  const itemsByDay = useMemo(
    () => groupAgendaItemsByDay(data.items, timezone),
    [data.items, timezone]
  );
  const weekDays = useMemo(() => buildAgendaWeek(cursor, weekStart), [cursor, weekStart]);
  const periodLabel =
    view === 'month'
      ? agendaMonthLabel(cursor.year, cursor.month, locale)
      : formatAgendaWeekRange(weekDays, locale);

  const selectedCivil = parseCivilDateKey(selectedKey) ?? todayCivil(timezone);
  const selectedLabel = formatAgendaCivilDate(selectedCivil, locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const selectedItems = itemsByDay[selectedKey] ?? [];

  const refreshAgenda = useCallback(
    async (publisher = activePublisherId) => {
      const res = await getAgendaAction({ publisherId: publisher });
      if (!res.ok) {
        toast.error(res.error.message || t`Impossible de charger l'agenda.`);
        return;
      }
      setData({
        ...res.data,
        preferences: normalizeAgendaPreferences(res.data.preferences),
      });
    },
    [activePublisherId]
  );

  const handlePublicationChange = async (next: string) => {
    if (next === activePublisherId || switching) return;
    setSwitching(true);
    try {
      const res = await getAgendaAction({ publisherId: next });
      if (!res.ok) {
        toast.error(res.error.message || t`Impossible de charger cette publication.`);
        return;
      }
      const prefs = normalizeAgendaPreferences(res.data.preferences);
      setData({ ...res.data, preferences: prefs });
      setActivePublisherId(prefs.publisherId ?? next);
      setView(prefs.defaultView);
      const today = todayCivil(prefs.timezone);
      setCursor(today);
      setSelectedKey(civilDateKey(today));
      setDetailsItem(null);
      setScheduleTarget(null);
      setEntryDialog(null);
    } catch {
      toast.error(t`Impossible de charger cette publication.`);
    } finally {
      setSwitching(false);
    }
  };

  const handleViewChange = (value: string) => {
    const nextView: AgendaView = value === 'week' ? 'week' : 'month';
    if (nextView === view) return;
    const previous = view;
    setView(nextView);
    setData((prev) => ({
      ...prev,
      preferences: { ...prev.preferences, defaultView: nextView },
    }));
    void updateAgendaPreferencesAction({
      publisherId: activePublisherId,
      defaultView: nextView,
    }).then((res) => {
      if (!res.ok) {
        setView(previous);
        setData((prev) => ({
          ...prev,
          preferences: { ...prev.preferences, defaultView: previous },
        }));
        toast.error(res.error.message || t`Impossible d'enregistrer la préférence d'affichage.`);
      }
    });
  };

  const goToday = () => {
    const today = todayCivil(timezone);
    setCursor(today);
    setSelectedKey(civilDateKey(today));
  };

  const navigatePeriod = (delta: number) => {
    if (view === 'month') {
      const next = addAgendaMonths(cursor.year, cursor.month, delta);
      setCursor({ year: next.year, month: next.month, day: 1 });
      const today = todayCivil(timezone);
      const inTodayMonth = today.year === next.year && today.month === next.month;
      setSelectedKey(
        inTodayMonth
          ? civilDateKey(today)
          : civilDateKey({ year: next.year, month: next.month, day: 1 })
      );
      return;
    }
    const next = addCivilDays(cursor, delta * 7);
    setCursor(next);
    setSelectedKey(civilDateKey(next));
  };

  const handleSelectDay = (key: string) => {
    const civil = parseCivilDateKey(key);
    if (!civil) return;
    setSelectedKey(key);
    if (view === 'month') {
      setCursor(civil);
    }
  };

  const handleShowMonthDay = (key: string) => {
    const civil = parseCivilDateKey(key);
    if (!civil) return;
    setSelectedKey(key);
    setCursor(civil);
    handleViewChange('month');
  };

  const openCreateEntry = (kind: 'idea' | 'deadline') => {
    setEntryDialog({ entry: null, kind });
  };

  const openEditEntry = (item: AgendaItem) => {
    setEntryDialog({
      entry: item,
      kind: item.kind === 'deadline' ? 'deadline' : 'idea',
    });
  };

  const publicationOptions = useMemo(() => {
    const options = data.publications.map((pub) => ({ id: pub.id, label: pub.name }));
    if (!options.some((option) => option.id === activePublisherId)) {
      const current = data.items.find((item) => item.publisherId === activePublisherId);
      options.unshift({
        id: activePublisherId,
        label: current?.publisherName || data.publications[0]?.name || t`Publication`,
      });
    }
    return options;
  }, [data.publications, data.items, activePublisherId]);

  const scheduleTimezone = timezone;
  const entryDefaultDateKey = view === 'month' ? selectedKey : todayKey;

  return (
    <StudioPage>
      <StudioHeader
        title={t`Agenda`}
        description={t`Brouillons, publications, idées et échéances de votre publication, réunis au même endroit.`}
        actions={
          <>
            {publicationOptions.length > 1 ? (
              <Select
                label={t`Publication`}
                hideLabel
                options={publicationOptions}
                value={activePublisherId}
                onValueChange={(value) => void handlePublicationChange(value)}
                size="sm"
                disabled={switching}
                className="w-full sm:w-52"
              />
            ) : null}
            <Button
              type="button"
              variant="solid"
              tone="brand"
              size="sm"
              onClick={() => openCreateEntry('idea')}
            >
              <Icon name="plus" size="xs" />
              {t`Ajouter`}
            </Button>
          </>
        }
      />

      <div className="flex flex-col gap-3 rounded-xl border border-border/50 bg-card p-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <Tabs variant="segmented" size="sm" value={view} onValueChange={handleViewChange}>
            <TabList aria-label={t`Affichage de l'agenda`}>
              <Tab id="month">{t`Mois`}</Tab>
              <Tab id="week">{t`Semaine`}</Tab>
            </TabList>
          </Tabs>

          <div className="flex items-center justify-between gap-1 sm:justify-center">
            <IconButton
              label={t`Période précédente`}
              variant="ghost"
              size="sm"
              onClick={() => navigatePeriod(-1)}
            >
              <Icon name="chevron-left" size="sm" />
            </IconButton>
            <h2
              className="min-w-0 flex-1 text-center text-sm font-semibold text-foreground capitalize sm:min-w-44"
              aria-live="polite"
            >
              {periodLabel}
            </h2>
            <IconButton
              label={t`Période suivante`}
              variant="ghost"
              size="sm"
              onClick={() => navigatePeriod(1)}
            >
              <Icon name="chevron-right" size="sm" />
            </IconButton>
            <Button type="button" variant="outline" size="sm" onClick={goToday}>
              {t`Aujourd'hui`}
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/40 pt-3">
          <div className="flex flex-wrap items-center gap-1.5" aria-label={t`Légende des états`}>
            {LEGEND_STATES.map((state) => (
              <AgendaStateBadge key={state} state={state} />
            ))}
          </div>
          <div className="flex items-center gap-2 type-size-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <Icon name="globe" size="xs" />
              {timezone}
            </span>
            <Button asChild variant="link" tone="brand" size="xs">
              <Link href={`${routes.studio.settings()}#agenda`}>{t`Réglages de l'agenda`}</Link>
            </Button>
          </div>
        </div>
      </div>

      {data.items.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border/60 bg-muted/20 px-4 py-3 text-sm text-muted-foreground">
          {t`Aucun élément daté pour cette publication. Ajoutez une idée ou une échéance, ou programmez un article.`}
        </p>
      ) : null}

      {view === 'month' ? (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <AgendaMonthGrid
            year={cursor.year}
            month={cursor.month}
            weekStart={weekStart}
            locale={locale}
            todayKey={todayKey}
            selectedKey={selectedKey}
            itemsByDay={itemsByDay}
            onSelectDay={handleSelectDay}
            onOpenItem={setDetailsItem}
          />

          <aside aria-label={t`Éléments du jour sélectionné`} className="min-w-0">
            <div className="rounded-xl border border-border/50 bg-card p-4">
              <header className="mb-3 flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-foreground capitalize">
                  {selectedLabel}
                </h2>
                {selectedItems.length > 0 ? (
                  <span className="shrink-0 type-size-xs text-muted-foreground">
                    {t`${selectedItems.length} élément(s)`}
                  </span>
                ) : null}
              </header>
              {selectedItems.length === 0 ? (
                <p className="type-size-xs text-muted-foreground">{t`Rien de prévu ce jour.`}</p>
              ) : (
                <div className="flex flex-col gap-1.5">
                  {selectedItems.map((item) => (
                    <AgendaItemButton
                      key={`${item.kind}-${item.id}`}
                      item={item}
                      timezone={timezone}
                      locale={locale}
                      onOpen={setDetailsItem}
                    />
                  ))}
                </div>
              )}
            </div>
          </aside>
        </div>
      ) : (
        <AgendaWeekList
          days={weekDays}
          locale={locale}
          todayKey={todayKey}
          timezone={timezone}
          itemsByDay={itemsByDay}
          onOpenItem={setDetailsItem}
          onShowMonthDay={handleShowMonthDay}
        />
      )}

      <AgendaItemDetailsDialog
        open={Boolean(detailsItem)}
        onOpenChange={(open) => {
          if (!open) setDetailsItem(null);
        }}
        item={detailsItem}
        timezone={timezone}
        locale={locale}
        canSchedule={detailsItem ? canScheduleAgendaItem(detailsItem, canPublish) : false}
        onSchedule={(item) => setScheduleTarget(item)}
        onEditEntry={openEditEntry}
        onChanged={() => refreshAgenda()}
      />

      <SchedulePublicationDialog
        open={Boolean(scheduleTarget)}
        onOpenChange={(open) => {
          if (!open) setScheduleTarget(null);
        }}
        kind={scheduleTarget?.kind === 'thought' ? 'thought' : 'article'}
        itemId={scheduleTarget?.id ?? ''}
        title={scheduleTarget?.title ?? ''}
        currentScheduledAt={scheduleTarget?.scheduledAt ?? null}
        timezone={scheduleTimezone}
        locale={locale}
        onChanged={() => refreshAgenda()}
      />

      <AgendaEntryDialog
        open={Boolean(entryDialog)}
        onOpenChange={(open) => {
          if (!open) setEntryDialog(null);
        }}
        publisherId={activePublisherId}
        timezone={timezone}
        entry={entryDialog?.entry ?? null}
        initialKind={entryDialog?.kind ?? 'idea'}
        defaultDateKey={entryDefaultDateKey}
        onSaved={() => refreshAgenda()}
      />
    </StudioPage>
  );
}

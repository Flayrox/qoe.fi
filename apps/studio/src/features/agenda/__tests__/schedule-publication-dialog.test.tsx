import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

const articlesActions = vi.hoisted(() => ({ scheduleArticleAction: vi.fn() }));
const feedActions = vi.hoisted(() => ({ schedulePostAction: vi.fn() }));
const toastMock = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
  warning: vi.fn(),
}));

vi.mock('@qoe/sdk/actions/articles', () => articlesActions);
vi.mock('@qoe/sdk/actions/feed', () => feedActions);
vi.mock('@qoe/ui/toast', () => ({ toast: toastMock }));

import { addCivilDays, civilDateKey, toCivilDate, zonedDateTimeToUtc } from '@qoe/config';
import { SchedulePublicationDialog } from '../components/SchedulePublicationDialog';

function expectedTomorrowNineInParis(): string {
  const today = toCivilDate(new Date(), 'Europe/Paris');
  if (!today) throw new Error('date du jour indisponible');
  const tomorrow = addCivilDays(today, 1);
  const utc = zonedDateTimeToUtc(civilDateKey(tomorrow), '09:00', 'Europe/Paris');
  if (!utc) throw new Error('conversion UTC impossible');
  return utc.toISOString();
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
});

describe('SchedulePublicationDialog', () => {
  it('programme un article à la date préremplie (demain 9 h, fuseau de l’agenda)', async () => {
    articlesActions.scheduleArticleAction.mockResolvedValue({
      ok: true,
      data: { scheduled: true, scheduledAt: expectedTomorrowNineInParis() },
    });
    const onChanged = vi.fn();
    const onOpenChange = vi.fn();

    render(
      <SchedulePublicationDialog
        open
        onOpenChange={onOpenChange}
        kind="article"
        itemId="art_1"
        title="Mon article"
        timezone="Europe/Paris"
        onChanged={onChanged}
      />
    );

    expect(screen.getByText(/Mon article/)).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Programmer' }));

    await waitFor(() =>
      expect(articlesActions.scheduleArticleAction).toHaveBeenCalledWith({
        id: 'art_1',
        scheduledAt: expectedTomorrowNineInParis(),
      })
    );
    expect(onOpenChange).toHaveBeenCalledWith(false);
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(toastMock.success).toHaveBeenCalled();
  });

  it('replanifie une pensée programmée et permet le retour en brouillon', async () => {
    feedActions.schedulePostAction.mockResolvedValue({
      ok: true,
      data: { postId: 'post_1', scheduled: false, scheduledAt: null },
    });
    const onOpenChange = vi.fn();
    const onChanged = vi.fn();

    render(
      <SchedulePublicationDialog
        open
        onOpenChange={onOpenChange}
        kind="thought"
        itemId="post_1"
        title="Une pensée"
        currentScheduledAt="2026-12-31T08:30:00.000Z"
        timezone="Europe/Paris"
        onChanged={onChanged}
      />
    );

    expect(screen.getByRole('button', { name: 'Mettre à jour' })).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Repasser en brouillon' }));

    await waitFor(() =>
      expect(feedActions.schedulePostAction).toHaveBeenCalledWith({
        id: 'post_1',
        scheduledAt: null,
      })
    );
    expect(onOpenChange).toHaveBeenCalledWith(false);
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
  });

  it('affiche le refus du serveur sans fermer le dialogue', async () => {
    articlesActions.scheduleArticleAction.mockResolvedValue({
      ok: false,
      error: { message: 'Date refusée par le serveur.' },
    });
    const onOpenChange = vi.fn();

    render(
      <SchedulePublicationDialog
        open
        onOpenChange={onOpenChange}
        kind="article"
        itemId="art_1"
        title="Mon article"
        timezone="Europe/Paris"
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Programmer' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Date refusée par le serveur.');
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });
});

// @vitest-environment jsdom
// =====================================================================
// 🧪 PausedSubscribersPanel — réactivation d'un abonné en pause
// =====================================================================

import { afterEach, describe, expect, it, vi, beforeEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const { reactivateAction, toastSuccess } = vi.hoisted(() => ({
  reactivateAction: vi.fn(async () => ({ ok: true })),
  toastSuccess: vi.fn(),
}));

vi.mock('@qoe/ui/toast', () => ({ toast: { success: toastSuccess, error: vi.fn() } }));
vi.mock('@/components/security/step-up', () => ({ requestStepUp: vi.fn(async () => false) }));
vi.mock('@/lib/admin-subscription-actions', () => ({
  reactivateSubscriberAction: reactivateAction,
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

import { PausedSubscribersPanel } from '../paused-subscribers-panel';

const ITEM = {
  id: 'sub_1',
  email: 'lecteur@example.test',
  publisherId: 'pub_1',
  publisherName: 'La Publication',
  pausedAt: '2026-12-01T10:00:00.000Z',
  inactivityReminderSentAt: '2026-11-01T10:00:00.000Z',
  lastActivityAt: '2026-05-01T10:00:00.000Z',
  confirmedAt: '2025-01-01T10:00:00.000Z',
  locale: 'fr',
};

describe('PausedSubscribersPanel', () => {
  beforeEach(() => {
    reactivateAction.mockClear();
    toastSuccess.mockClear();
  });
  afterEach(() => cleanup());

  it('affiche l’abonné en pause puis le retire après réactivation', async () => {
    render(<PausedSubscribersPanel items={[ITEM]} total={1} canWrite />);

    expect(screen.getByText('lecteur@example.test')).toBeTruthy();
    expect(screen.getByText('La Publication')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Réactiver/ }));

    await waitFor(() => expect(reactivateAction).toHaveBeenCalledWith({ id: 'sub_1' }));
    await waitFor(() => expect(screen.queryByText('lecteur@example.test')).toBeNull());
    expect(
      screen.getByText(/Les abonnés sans activité depuis longtemps apparaissent ici/)
    ).toBeTruthy();
    expect(screen.getAllByText('Aucun abonné en pause')).toHaveLength(2);
  });

  it('ne propose pas la réactivation en lecture seule', () => {
    render(<PausedSubscribersPanel items={[ITEM]} total={1} canWrite={false} />);
    expect(screen.queryByRole('button', { name: /Réactiver/ })).toBeNull();
    expect(screen.getByText('Lecture seule.')).toBeTruthy();
  });
});

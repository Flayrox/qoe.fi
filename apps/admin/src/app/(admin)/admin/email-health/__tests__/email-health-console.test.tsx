// @vitest-environment jsdom
// =====================================================================
// 🧪 EmailHealthConsole — chiffres honnêtes, retrait motivé et lecture seule
// =====================================================================

import React from 'react';
import { afterEach, describe, expect, it, vi, beforeEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const { removeAction, toastSuccess, refresh } = vi.hoisted(() => ({
  removeAction: vi.fn(async () => ({ ok: true, removed: 2 })),
  toastSuccess: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock('@qoe/ui/toast', () => ({ toast: { success: toastSuccess, error: vi.fn() } }));
vi.mock('@/components/security/step-up', () => ({ requestStepUp: vi.fn(async () => false) }));
vi.mock('@/lib/admin-email-actions', () => ({
  removeEmailSuppressionAction: removeAction,
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }));

import {
  EmailHealthConsole,
  formatEmailRate,
  suppressionReasonLabel,
} from '../email-health-console';
import type { EmailHealthSummary, EmailSuppressionItem } from '@/lib/admin-email-data';

const HEALTH: EmailHealthSummary = {
  windowDays: 30,
  windowStart: '2026-11-25T10:00:00Z',
  sent: 1234,
  delivered: 1200,
  hardBounces: 42,
  softBounces: 8,
  complaints: 3,
  bounceRate: 0.04,
  complaintRate: 0.00236,
  bounceThreshold: 0.02,
  complaintThreshold: 0.001,
  bounceAlert: 'warning',
  complaintAlert: 'warning',
  pausedSubscribers: 17,
  suppressedAddresses: 9,
  suppressedRows: 12,
  clicks: 48,
  clickedEmails: 21,
  topLinks: [
    { url: 'https://lagazette.qoe.fi/article-test', clicks: 30, uniqueRecipients: 14 },
    { url: 'https://lagazette.qoe.fi/', clicks: 18, uniqueRecipients: 9 },
  ],
};

const ITEM: EmailSuppressionItem = {
  id: 'supp_1',
  email: 'lecteur@example.test',
  scope: 'publisher',
  publisherId: 'pub_1',
  publisherName: 'La Publication',
  reason: 'hard_bounce',
  source: 'resend',
  createdAt: '2026-12-01T10:00:00.000Z',
};

const ITEM_2: EmailSuppressionItem = {
  id: 'supp_2',
  email: 'autre@example.test',
  scope: 'global',
  publisherId: '',
  publisherName: '',
  reason: 'complaint',
  source: '',
  createdAt: '2026-12-02T10:00:00.000Z',
};

describe('EmailHealthConsole', () => {
  beforeEach(() => {
    removeAction.mockClear();
    toastSuccess.mockClear();
    refresh.mockClear();
  });
  afterEach(() => cleanup());

  it('affiche les compteurs, les taux, les seuils et l’alerte', () => {
    render(<EmailHealthConsole health={HEALTH} initialSuppressions={[ITEM]} total={1} canWrite />);

    expect(screen.getByTestId('email-health-sent').textContent).toContain('1');
    expect(screen.getByTestId('email-health-hard-bounces').textContent).toContain('42');
    expect(screen.getByTestId('email-health-soft-bounces').textContent).toContain('8');
    expect(screen.getByTestId('email-health-complaints').textContent).toContain('3');
    expect(screen.getByTestId('email-health-paused').textContent).toContain('17');
    expect(screen.getByTestId('email-health-suppressed').textContent).toContain('9');
    expect(screen.getByTestId('email-health-clicks').textContent).toContain('48');
    expect(screen.getByTestId('email-health-clickers').textContent).toContain('21');
    expect(screen.getByTestId('email-click-links').textContent).toContain(
      'https://lagazette.qoe.fi/article-test'
    );
    expect(screen.getByTestId('email-click-links').textContent).toContain('30 clics');
    expect(screen.getByTestId('email-health-alert').textContent).toContain(
      'Seuils de délivrabilité dépassés'
    );
    expect(screen.getByTestId('email-health-alert').textContent).toContain('4,00 %');
    expect(screen.getByTestId('email-health-alert').textContent).toContain('0,24 %');
    expect(screen.getByText('Rebond dur')).toBeTruthy();
    expect(screen.getByText(/Publication · La Publication/)).toBeTruthy();
  });

  it('n’invente pas de zéros quand les mesures sont illisibles', () => {
    render(
      <EmailHealthConsole
        health={null}
        initialSuppressions={[]}
        total={0}
        canWrite={false}
        suppressionsUnavailable
      />
    );
    expect(screen.getByTestId('email-health-unavailable').textContent).toContain(
      'Mesures de santé e-mail indisponibles'
    );
    expect(screen.queryByTestId('email-health-sent')).toBeNull();
    expect(screen.queryByText('Aucune adresse en liste de suppression')).toBeNull();
    expect(screen.getByText(/La liste de suppression n’a pas pu être lue/)).toBeTruthy();
  });

  it('exige un motif puis retire l’adresse après succès', async () => {
    render(
      <EmailHealthConsole health={HEALTH} initialSuppressions={[ITEM, ITEM_2]} total={2} canWrite />
    );

    const row = screen.getByTestId('email-suppression-lecteur@example.test');
    fireEvent.click(within(row).getByRole('button', { name: /Retirer/ }));

    const input = within(row).getByLabelText('Motif du retrait pour lecteur@example.test');
    fireEvent.click(within(row).getByRole('button', { name: /Confirmer le retrait/ }));
    expect(within(row).getByRole('alert').textContent).toContain('au moins 3 caractères');
    expect(removeAction).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: 'Adresse vérifiée par le support' } });
    fireEvent.click(within(row).getByRole('button', { name: /Confirmer le retrait/ }));

    await waitFor(() =>
      expect(removeAction).toHaveBeenCalledWith({
        email: 'lecteur@example.test',
        reason: 'Adresse vérifiée par le support',
      })
    );
    await waitFor(() =>
      expect(screen.queryByTestId('email-suppression-lecteur@example.test')).toBeNull()
    );
    expect(screen.getByTestId('email-suppression-autre@example.test')).toBeTruthy();
    expect(refresh).toHaveBeenCalled();
    expect(row.isConnected).toBe(false);
  });

  it('filtre la liste par adresse', () => {
    render(
      <EmailHealthConsole
        health={HEALTH}
        initialSuppressions={[ITEM, ITEM_2]}
        total={2}
        canWrite={false}
      />
    );
    fireEvent.change(screen.getByLabelText('Filtrer la liste de suppression'), {
      target: { value: 'autre@' },
    });
    expect(screen.queryByTestId('email-suppression-lecteur@example.test')).toBeNull();
    expect(screen.getByTestId('email-suppression-autre@example.test')).toBeTruthy();
  });

  it('ne propose pas le retrait en lecture seule', () => {
    render(
      <EmailHealthConsole health={HEALTH} initialSuppressions={[ITEM]} total={1} canWrite={false} />
    );
    expect(screen.queryByRole('button', { name: /Retirer/ })).toBeNull();
    expect(screen.getByText('Lecture seule.')).toBeTruthy();
  });

  it('formate les taux et les motifs en français', () => {
    expect(formatEmailRate(0.02)).toBe('2,00 %');
    expect(suppressionReasonLabel('hard_bounce')).toBe('Rebond dur');
    expect(suppressionReasonLabel('inconnu')).toBe('inconnu');
  });
});

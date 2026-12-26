// @vitest-environment jsdom
// =====================================================================
// 🧪 EmailModerationConsole — garde-fous e-mail, revue et lecture seule
// =====================================================================

import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
  toggleAction: vi.fn(async () => ({ ok: true })),
  reviewAction: vi.fn(async () => ({ ok: true })),
  exclusionAction: vi.fn(async () => ({ ok: true, inserted: 1 })),
  retryAction: vi.fn(async () => ({ ok: true })),
  toastSuccess: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock('@qoe/ui/toast', () => ({ toast: { success: mocks.toastSuccess, error: vi.fn() } }));
vi.mock('@/components/security/step-up', () => ({ requestStepUp: vi.fn(async () => false) }));
vi.mock('@/lib/admin-email-moderation-actions', () => ({
  updateEmailPublisherPolicyAction: mocks.toggleAction,
  reviewEmailIssueAction: mocks.reviewAction,
  addEmailExclusionAction: mocks.exclusionAction,
  retryFailedEmailDeliveriesAction: mocks.retryAction,
  updateEmailPolicyAction: vi.fn(async () => ({ ok: true })),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh, push: vi.fn() }),
}));

import { EmailModerationConsole, moderationActionLabel } from '../email-moderation-console';
import type {
  EmailModerationLogEntry,
  EmailPolicySettings,
  EmailPublisherState,
  PendingNewsletterReview,
} from '@/lib/admin-email-moderation-data';

const PUB: EmailPublisherState = {
  publisherId: 'pub_1',
  name: 'La Gazette',
  slug: 'la-gazette',
  bulkEnabled: true,
  suspended: false,
  suspendedReason: '',
  suspendedAt: '',
  requiresReview: true,
  trusted: false,
  dailyCapOverride: null,
  campaignCapOverride: null,
  dailyCap: 100,
  campaignCap: 300,
  sentToday: 12,
  sent30d: 240,
  subscribers: 180,
  hardBounces: 2,
  complaints: 1,
  pendingReviews: 1,
};

const REVIEW: PendingNewsletterReview = {
  id: 'iss_1',
  publisherId: 'pub_1',
  publisherName: 'La Gazette',
  publisherSlug: 'la-gazette',
  subject: 'Première édition',
  status: 'DRAFT',
  reviewStatus: 'pending',
  reviewNote: '',
  reviewedBy: '',
  reviewedAt: '',
  createdAt: '2026-12-20T10:00:00Z',
};

const LOG: EmailModerationLogEntry = {
  id: 'log_1',
  publisherId: 'pub_1',
  actorId: 'staff_1',
  action: 'sends_cut',
  detail: { reason: 'plainte' },
  createdAt: '2026-12-21T10:00:00Z',
};

const POLICY: EmailPolicySettings = {
  caps: {
    tiers: [
      {
        maxAgeDays: 7,
        minAgeDays: 0,
        minDelivered: 0,
        maxBadRate: 0.02,
        dailyCap: 100,
        campaignCap: 300,
      },
    ],
  },
  requireFirstNewsletterApproval: true,
  forbiddenNames: ['admin', 'merde'],
  retention: { emailTracesMonths: 24, notificationDays: 90 },
  webhookStaleHours: 24,
};

function renderConsole(
  overrides: Partial<React.ComponentProps<typeof EmailModerationConsole>> = {}
) {
  return render(
    <EmailModerationConsole
      initialPublishers={[PUB]}
      initialPending={[REVIEW]}
      initialLog={[LOG]}
      initialPolicy={POLICY}
      canModerate
      canExclude
      canConfig
      canRetry
      {...overrides}
    />
  );
}

describe('EmailModerationConsole', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
  afterEach(() => cleanup());

  it('affiche les plafonds, les taux, la revue en attente et le journal', () => {
    renderConsole();
    const pub = screen.getByTestId('email-mod-publisher-la-gazette');
    expect(pub.textContent).toContain('180');
    expect(pub.textContent).toContain('12 / 100');
    expect(pub.textContent).toContain('300');
    expect(pub.textContent).toContain('Rebonds durs');
    expect(pub.textContent).toContain('Revue obligatoire');
    expect(screen.getByTestId('email-mod-review-iss_1').textContent).toContain('Première édition');
    expect(screen.getByTestId('email-mod-log').textContent).toContain('Envois coupés');
    expect(moderationActionLabel('inconnu')).toBe('inconnu');
  });

  it('coupe les envois d’une publication', async () => {
    renderConsole();
    const pub = screen.getByTestId('email-mod-publisher-la-gazette');
    fireEvent.click(within(pub).getByRole('button', { name: /Couper les envois/ }));
    await waitFor(() =>
      expect(mocks.toggleAction).toHaveBeenCalledWith({
        publisherId: 'pub_1',
        bulkEnabled: false,
        reason: 'coupé depuis la console',
      })
    );
    await waitFor(() =>
      expect(within(pub).getByRole('button', { name: /Rétablir les envois/ })).toBeTruthy()
    );
  });

  it('refuse de refuser une newsletter sans motif, puis valide après saisie', async () => {
    renderConsole();
    const card = screen.getByTestId('email-mod-review-iss_1');
    fireEvent.click(within(card).getByRole('button', { name: /Refuser/ }));
    expect(within(card).getByRole('alert').textContent).toContain('au moins 3 caractères');
    expect(mocks.reviewAction).not.toHaveBeenCalled();

    fireEvent.change(within(card).getByLabelText('Note de revue pour Première édition'), {
      target: { value: 'Bien pour un premier envoi' },
    });
    fireEvent.click(within(card).getByRole('button', { name: /Valider/ }));
    await waitFor(() =>
      expect(mocks.reviewAction).toHaveBeenCalledWith({
        issueId: 'iss_1',
        approve: true,
        note: 'Bien pour un premier envoi',
      })
    );
    await waitFor(() => expect(screen.queryByTestId('email-mod-review-iss_1')).toBeNull());
  });

  it('ajoute une adresse à la liste d’exclusion globale', async () => {
    renderConsole();
    const section = screen.getByTestId('email-mod-exclusions');
    fireEvent.change(within(section).getByLabelText('Adresse à exclure'), {
      target: { value: 'lecteur@example.test' },
    });
    fireEvent.change(within(section).getByLabelText('Motif de l’exclusion'), {
      target: { value: 'demande au support' },
    });
    fireEvent.click(within(section).getByRole('button', { name: /Exclure/ }));
    await waitFor(() =>
      expect(mocks.exclusionAction).toHaveBeenCalledWith({
        email: 'lecteur@example.test',
        scope: 'global',
        publisherId: undefined,
        reason: 'demande au support',
      })
    );
  });

  it('déclenche la relance des livraisons en échec', async () => {
    renderConsole();
    fireEvent.click(screen.getByRole('button', { name: /Relancer les livraisons en échec/ }));
    await waitFor(() => expect(mocks.retryAction).toHaveBeenCalledWith({}));
  });

  it('n’affiche aucun bouton d’acte en lecture seule', () => {
    renderConsole({ canModerate: false, canExclude: false, canConfig: false, canRetry: false });
    expect(screen.queryByRole('button', { name: /Couper les envois/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Valider/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Exclure/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Relancer/ })).toBeNull();
    expect(screen.getAllByText('Lecture seule.').length).toBeGreaterThan(0);
  });

  it('dit explicitement quand une lecture est impossible', () => {
    renderConsole({
      initialPublishers: [],
      initialPending: [],
      initialLog: [],
      initialPolicy: null,
      publishersUnavailable: true,
      pendingUnavailable: true,
      logUnavailable: true,
      policyUnavailable: true,
    });
    expect(screen.getByTestId('email-mod-publishers').textContent).toContain('Lecture impossible');
    expect(screen.getByTestId('email-mod-pending').textContent).toContain('Lecture impossible');
    expect(screen.getByTestId('email-mod-log').textContent).toContain('Lecture impossible');
    expect(screen.getByTestId('email-mod-policy').textContent).toContain('n’ont pas pu être lus');
  });
});

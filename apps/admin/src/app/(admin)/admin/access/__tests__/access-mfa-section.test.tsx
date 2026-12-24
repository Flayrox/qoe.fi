// @vitest-environment jsdom
// =====================================================================
// 🧪 Exigence MFA — état affiché, inventaire et bascule confirmée
// =====================================================================
// Ce que ces tests verrouillent : l'écran montre l'état réel du flag, chaque
// compte staff avec son état MFA, la bascule demande une confirmation avant
// d'envoyer la nouvelle valeur, et un compte sans droit d'attribution ne peut
// pas basculer.
// =====================================================================

import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const setMfaEnforcementAction = vi.fn<
  (input: { enabled: boolean; reason?: string }) => Promise<{ ok: boolean }>
>(async () => ({ ok: true }));
const refresh = vi.fn();

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));
vi.mock('@/lib/admin-access-actions', () => ({
  setMfaEnforcementAction: (input: { enabled: boolean; reason?: string }) =>
    setMfaEnforcementAction(input),
}));
vi.mock('@/components/queue/useStaffAction', () => ({
  useStaffAction: () => ({
    loadingId: null,
    run: async (_id: string, fn: () => Promise<unknown>) => fn(),
  }),
}));

import { AccessMfaSection } from '../components/access-mfa-section';
import type { AccessMfaOverview } from '@/lib/admin-access-data';

const overview: AccessMfaOverview = {
  enforced: false,
  mfaInventoryAvailable: true,
  staff: [
    {
      userId: 'user_admin',
      email: 'admin@qoe.test',
      name: 'Admin',
      username: 'admin',
      roles: [],
      legacySuperadmin: true,
      mfaEnabled: true,
      mfaMethods: ['totp'],
    },
    {
      userId: 'user_reader',
      email: 'reader@qoe.test',
      name: null,
      username: 'reader',
      roles: ['analyst'],
      legacySuperadmin: false,
      mfaEnabled: false,
      mfaMethods: [],
    },
  ],
};

describe('AccessMfaSection', () => {
  afterEach(() => {
    cleanup();
    setMfaEnforcementAction.mockClear();
    refresh.mockClear();
  });

  it('affiche l’état du flag et l’état MFA de chaque compte staff', () => {
    render(<AccessMfaSection overview={overview} canGrant />);
    expect(screen.getByTestId('access-mfa-status').textContent).toContain('MFA non exigée');
    expect(screen.getByTestId('access-mfa-state-user_admin').textContent).toContain('vérifiée');
    expect(screen.getByTestId('access-mfa-state-user_reader').textContent).toContain('absente');
    expect(screen.getByTestId('access-mfa-count').textContent).toContain('1 / 2');
    expect(screen.getByTestId('access-mfa-row-user_reader').textContent).toContain('analyst');
  });

  it('demande confirmation puis active l’exigence avec le motif saisi', async () => {
    render(<AccessMfaSection overview={overview} canGrant />);
    fireEvent.click(screen.getByTestId('access-mfa-toggle'));
    expect(setMfaEnforcementAction).not.toHaveBeenCalled();
    fireEvent.change(screen.getByTestId('access-mfa-reason'), {
      target: { value: 'avant mise en production' },
    });
    fireEvent.click(screen.getByTestId('access-mfa-confirm'));
    await waitFor(() => expect(setMfaEnforcementAction).toHaveBeenCalledTimes(1));
    expect(setMfaEnforcementAction.mock.calls[0]?.[0]).toEqual({
      enabled: true,
      reason: 'avant mise en production',
    });
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it('propose de désactiver quand l’exigence est active', async () => {
    render(<AccessMfaSection overview={{ ...overview, enforced: true }} canGrant />);
    expect(screen.getByTestId('access-mfa-status').textContent).toContain('MFA exigée');
    fireEvent.click(screen.getByTestId('access-mfa-toggle'));
    fireEvent.click(screen.getByTestId('access-mfa-confirm'));
    await waitFor(() => expect(setMfaEnforcementAction).toHaveBeenCalledTimes(1));
    expect(setMfaEnforcementAction.mock.calls[0]?.[0]).toMatchObject({ enabled: false });
  });

  it('empêche la bascule sans capacité d’attribution', () => {
    render(<AccessMfaSection overview={overview} canGrant={false} />);
    expect((screen.getByTestId('access-mfa-toggle') as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId('access-mfa-readonly')).toBeTruthy();
  });

  it('dit explicitement quand l’inventaire des facteurs est illisible', () => {
    render(<AccessMfaSection overview={{ ...overview, mfaInventoryAvailable: false }} canGrant />);
    expect(screen.getByTestId('access-mfa-inventory-unavailable')).toBeTruthy();
    expect(screen.queryByTestId('access-mfa-state-user_reader')).toBeNull();
  });
});

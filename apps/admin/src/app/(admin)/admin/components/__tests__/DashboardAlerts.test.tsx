// @vitest-environment jsdom
// =====================================================================
// 🧪 Alertes du tableau de bord — visibles, triées, jamais inventées
// =====================================================================
// Le tableau de bord réutilise le rapport SLO du serveur : critique d'abord,
// lien vers l'écran détaillé selon la surface, et « surveillance indisponible »
// quand le rapport manque — jamais un faux « aucune alerte ».
// =====================================================================

import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { DashboardAlerts, dashboardAlertHref, sortDashboardAlerts } from '../DashboardAlerts';
import type { PlatformAlert, PlatformSLOReport } from '@/lib/admin-infra-data';

const alert = (
  id: string,
  severity: PlatformAlert['severity'],
  surface: string
): PlatformAlert => ({
  id,
  severity,
  surface,
  title: `Titre ${id}`,
  message: `Message ${id}`,
  recommendation: `Action ${id}`,
  triggeredAt: '2026-12-24T10:00:00Z',
});

const report: PlatformSLOReport = {
  generatedAt: '2026-12-24T10:00:00Z',
  globalStatus: 'warning',
  surfaces: [
    {
      id: 'api_latency',
      name: 'Latence API & Base',
      target: 'p95 < 200 ms',
      currentValue: '42 ms',
      status: 'nominal',
      errorBudgetRemaining: 94,
      details: {},
    },
    {
      id: 'outbox',
      name: "Boîte d'envoi (Outbox)",
      target: 'Délai < 60 s',
      currentValue: '3 en attente · 10 livrés (24h)',
      status: 'warning',
      errorBudgetRemaining: 50,
      details: {},
    },
  ],
  alerts: [
    alert('warn-outbox', 'warning', 'outbox'),
    alert('crit-pg', 'critical', 'api_latency'),
    alert('warn-email', 'warning', 'email_deliverability'),
  ],
};

describe('DashboardAlerts', () => {
  afterEach(() => cleanup());

  it('affiche « surveillance indisponible » sans rapport, pas un faux tout-va-bien', () => {
    render(<DashboardAlerts report={null} />);
    expect(screen.getByTestId('dashboard-alerts').textContent).toContain(
      'Surveillance des alertes indisponible'
    );
    expect(screen.getByTestId('dashboard-alerts').textContent).not.toContain('Aucune alerte');
  });

  it('affiche les alertes triées critique d’abord avec un lien vers l’écran détaillé', () => {
    render(<DashboardAlerts report={report} />);
    const alertIds = screen
      .getAllByTestId(/^dashboard-alert-(?!link-)/)
      .map((node) => node.getAttribute('data-testid'));
    expect(alertIds).toEqual([
      'dashboard-alert-crit-pg',
      'dashboard-alert-warn-outbox',
      'dashboard-alert-warn-email',
    ]);
    expect(screen.getByTestId('dashboard-alert-link-crit-pg').getAttribute('href')).toBe(
      '/admin/health'
    );
    expect(screen.getByTestId('dashboard-alert-link-warn-email').getAttribute('href')).toBe(
      '/admin/email-health'
    );
    expect(screen.getByTestId('dashboard-alert-link-warn-outbox').getAttribute('href')).toBe(
      '/admin/notifications'
    );
    expect(screen.getByTestId('dashboard-alert-warn-outbox').textContent).toContain(
      'Action warn-outbox'
    );
  });

  it('affiche une ligne verte avec les surfaces quand il n’y a aucune alerte', () => {
    render(
      <DashboardAlerts
        report={{ ...report, globalStatus: 'nominal', alerts: [], surfaces: report.surfaces }}
      />
    );
    expect(screen.getByTestId('dashboard-alerts').textContent).toContain('Aucune alerte active');
    expect(screen.getByTestId('dashboard-alerts').textContent).toContain('Latence API & Base');
    expect(screen.getByTestId('dashboard-alerts').textContent).toContain('3 en attente');
  });

  it('trie les sévérités et mappe les surfaces vers leur écran', () => {
    const sorted = sortDashboardAlerts(report.alerts);
    expect(sorted.map((item) => item.id)).toEqual(['crit-pg', 'warn-outbox', 'warn-email']);
    expect(dashboardAlertHref('outbox')).toBe('/admin/notifications');
    expect(dashboardAlertHref('email_deliverability')).toBe('/admin/email-health');
    expect(dashboardAlertHref('migration')).toBe('/admin/health');
    expect(dashboardAlertHref('error_rate')).toBe('/admin/health');
  });
});

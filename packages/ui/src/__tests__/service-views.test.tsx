// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { ServiceStatusView } from '../content/ServiceStatusView';
import { MaintenanceView, OfflineView, OfflineNotice } from '../content/ServiceMessageView';

beforeEach(() => {
  cleanup();
});

afterEach(() => {
  cleanup();
});

describe('ServiceStatusView', () => {
  it('affiche l’état opérationnel sans incident', () => {
    render(<ServiceStatusView status="operational" locale="fr" homeHref="/" />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Disponibilité de qoefi');
    expect(screen.getByText('Tous les services répondent')).toBeDefined();
    expect(screen.queryByText('Incident en cours')).toBeNull();
  });

  it('affiche l’incident global actif avec sa date et son lien', () => {
    const incident = {
      id: 'ann_1',
      message: 'Coupure en cours sur le lecteur.',
      type: 'critical' as const,
      linkUrl: '/statut',
      linkText: 'Suivre l’incident',
      publishedAt: '2026-12-24T10:00:00Z',
    };
    render(<ServiceStatusView status="degraded" locale="fr" incident={incident} />);
    expect(screen.getByText('Incident en cours')).toBeDefined();
    expect(screen.getByText('Coupure en cours sur le lecteur.')).toBeDefined();
    const link = screen.getByRole('link', { name: 'Suivre l’incident' });
    expect(link.getAttribute('href')).toBe('/statut');
    expect(screen.getByText('Service dégradé')).toBeDefined();
  });

  it("n'affiche pas une annonce promo comme un incident", () => {
    render(
      <ServiceStatusView
        status="operational"
        locale="fr"
        incident={{
          id: 'ann_2',
          message: 'Nouveautés de décembre',
          type: 'promo',
          publishedAt: '2026-12-20T10:00:00Z',
        }}
      />
    );
    expect(screen.queryByText('Incident en cours')).toBeNull();
    expect(screen.queryByText('Nouveautés de décembre')).toBeNull();
  });

  it('parle anglais quand demandé', () => {
    render(<ServiceStatusView status="unavailable" locale="en" />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('qoefi availability');
    expect(screen.getByText('Service temporarily unavailable')).toBeDefined();
  });
});

describe('ServiceMessageView', () => {
  it('affiche le message de maintenance et la date de retour', () => {
    render(
      <MaintenanceView
        locale="fr"
        message="Mise à jour des serveurs."
        until="2026-12-31T10:00:00Z"
      />
    );
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
      'qoefi revient dans un instant'
    );
    expect(screen.getByText('Mise à jour des serveurs.')).toBeDefined();
    expect(screen.getByText(/Retour prévu/)).toBeDefined();
    expect(screen.getByRole('link', { name: /État du service/ }).getAttribute('href')).toBe(
      '/statut'
    );
  });

  it('affiche la page hors ligne et son bouton Réessayer', () => {
    render(<OfflineView locale="fr" homeHref="/" statusHref="/statut" />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
      'Vous n’êtes pas connecté à Internet'
    );
    expect(screen.getByRole('button', { name: 'Réessayer' })).toBeDefined();
    expect(screen.getByRole('link', { name: 'Retour à l’accueil' }).getAttribute('href')).toBe('/');
  });

  it('le bandeau hors ligne apparaît et disparaît avec les événements réseau', () => {
    const { container } = render(<OfflineNotice locale="fr" />);
    expect(container.textContent).toBe('');

    fireEvent(window, new Event('offline'));
    expect(screen.getByRole('status').textContent).toContain('Vous êtes hors ligne');
    expect(screen.getByRole('button', { name: 'Réessayer' })).toBeDefined();

    fireEvent(window, new Event('online'));
    expect(container.textContent).toBe('');
  });

  it('le bandeau hors ligne parle anglais', () => {
    render(<OfflineNotice locale="en" />);
    fireEvent(window, new Event('offline'));
    expect(screen.getByRole('status').textContent).toContain('You are offline');
  });
});

// Silence le lint sur vi importé pour des usages futurs
void vi;

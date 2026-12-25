import React from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { WhatsNewView } from '../content/WhatsNewView';

const ENTRIES = [
  {
    id: '2026-12-01-ancienne',
    date: '2026-12-01',
    version: '2026.11',
    kind: 'fix' as const,
    title: { fr: 'Ancienne entrée', en: 'Older entry' },
    summary: { fr: 'Résumé ancien', en: 'Older summary' },
    highlights: [{ fr: 'Point ancien', en: 'Older point' }],
  },
  {
    id: '2026-12-24-recente',
    date: '2026-12-24',
    version: '2026.12',
    kind: 'feature' as const,
    title: { fr: 'Nouvelle entrée', en: 'Newer entry' },
    summary: { fr: 'Résumé récent', en: 'Newer summary' },
    highlights: [{ fr: 'Point récent', en: 'Newer point' }],
  },
];

describe('WhatsNewView — page publique Quoi de neuf', () => {
  it('rend les entrées de la plus récente à la plus ancienne en français', () => {
    render(<WhatsNewView locale="fr" entries={ENTRIES} homeHref="/home" />);

    expect(screen.getByRole('heading', { level: 1, name: /nouveautés de qoefi/i })).toBeDefined();
    const titles = screen.getAllByRole('heading', { level: 2 }).map((node) => node.textContent);
    expect(titles).toEqual(['Nouvelle entrée', 'Ancienne entrée']);
    expect(screen.getByText('Nouveauté')).toBeDefined();
    expect(screen.getByText('Correctif')).toBeDefined();
    expect(screen.getByText('Point récent')).toBeDefined();
    const dates = screen.getAllByText(/décembre 2026/i);
    expect(dates).toHaveLength(2);
    expect(dates[0].closest('time')?.getAttribute('datetime')).toBe('2026-12-24');
    expect(screen.getByRole('link', { name: 'Retour à l’accueil' }).getAttribute('href')).toBe(
      '/home'
    );
    expect(screen.getByRole('link', { name: 'Signaler un problème' }).getAttribute('href')).toBe(
      '/support'
    );
  });

  it('bascule toute la copie en anglais quand la locale est en', () => {
    render(<WhatsNewView locale="en" entries={ENTRIES} />);

    expect(screen.getByRole('heading', { level: 1, name: /what’s new in qoefi/i })).toBeDefined();
    expect(screen.getByText('Newer entry')).toBeDefined();
    expect(screen.getByText('New')).toBeDefined();
    expect(screen.getAllByText(/December 2026/)).toHaveLength(2);
    expect(screen.getByText('Newer point')).toBeDefined();
  });

  it('affiche un message dédié quand le journal est vide', () => {
    render(<WhatsNewView locale="fr" entries={[]} />);
    expect(screen.getByText('Les premières nouveautés arrivent bientôt.')).toBeDefined();
  });
});

// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

const setThemeMock = vi.fn();
vi.mock('next-themes', () => ({
  useTheme: () => ({ resolvedTheme: 'light', setTheme: setThemeMock }),
}));

import { WelcomeGate, WelcomeDialog } from '../welcome/WelcomeFlow';

const storageMock: Record<string, string> = {};
beforeEach(() => {
  cleanup();
  setThemeMock.mockReset();
  for (const key in storageMock) delete storageMock[key];
  Object.defineProperty(window, 'localStorage', {
    value: {
      getItem: (key: string) => storageMock[key] ?? null,
      setItem: (key: string, value: string) => {
        storageMock[key] = value;
      },
      removeItem: (key: string) => {
        delete storageMock[key];
      },
      clear: () => {
        for (const key in storageMock) delete storageMock[key];
      },
    },
    writable: true,
  });
});

function readStored() {
  const raw = localStorage.getItem('qoe_welcome_v1');
  return raw ? JSON.parse(raw) : null;
}

describe('WelcomeFlow', () => {
  it("s'ouvre à la première visite et mémorise le parcours terminé", () => {
    const navigate = vi.fn();
    render(<WelcomeGate feedHref="https://qoe.fi/home" locale="fr" navigate={navigate} />);

    expect(screen.getByText('Un espace calme pour lire et écrire.')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: /Choisir mon thème/ }));

    fireEvent.click(screen.getByRole('button', { name: /Sombre/ }));
    expect(setThemeMock).toHaveBeenCalledWith('dark');
    fireEvent.click(screen.getByRole('button', { name: /Continuer/ }));

    const tech = screen.getByRole('button', { name: 'Tech & IA' });
    fireEvent.click(tech);
    expect(tech.getAttribute('aria-pressed')).toBe('true');

    const feed = screen.getByRole('link', { name: /Ouvrir le fil/ });
    expect(feed.getAttribute('href')).toBe('https://qoe.fi/home');
    fireEvent.click(feed);

    expect(navigate).toHaveBeenCalledWith('https://qoe.fi/home');
    expect(readStored()).toEqual({
      version: 1,
      status: 'done',
      theme: 'dark',
      interests: ['tech'],
    });
    expect(screen.queryByText('Un espace calme pour lire et écrire.')).toBeNull();
  });

  it('ne réaffiche pas la visite quand elle est déjà terminée', () => {
    localStorage.setItem(
      'qoe_welcome_v1',
      JSON.stringify({ version: 1, status: 'done', interests: [] })
    );
    render(<WelcomeGate feedHref="/home" locale="fr" />);
    expect(screen.queryByText('Un espace calme pour lire et écrire.')).toBeNull();
  });

  it('mémorise « Plus tard » et ne revient pas', () => {
    const { container } = render(<WelcomeGate feedHref="/home" locale="fr" />);
    fireEvent.click(screen.getByRole('button', { name: 'Passer pour l’instant' }));
    expect(readStored()).toMatchObject({ status: 'dismissed', interests: [] });
    expect(container.textContent).not.toContain('Choisir mon thème');
  });

  it("s'ouvre en français ou en anglais selon la locale", () => {
    render(<WelcomeDialog open feedHref="/home" locale="en" navigate={vi.fn()} />);
    expect(screen.getByText('A calm space to read and write.')).toBeDefined();
    expect(screen.getByRole('button', { name: /Choose my theme/ })).toBeDefined();
  });

  it('ne dépasse pas 4 centres d’intérêt', () => {
    render(<WelcomeDialog open feedHref="/home" locale="fr" navigate={vi.fn()} onDone={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Choisir mon thème/ }));
    fireEvent.click(screen.getByRole('button', { name: /Continuer/ }));

    const labels = [
      'Tech & IA',
      'Économie & finance',
      'Société & géopolitique',
      'Culture & création',
      'Philosophie & esprit',
    ];
    for (const label of labels) {
      fireEvent.click(screen.getByRole('button', { name: label }));
    }
    expect(screen.getByRole('button', { name: labels[3] }).getAttribute('aria-pressed')).toBe(
      'true'
    );
    expect(screen.getByRole('button', { name: labels[4] }).getAttribute('aria-pressed')).toBe(
      'false'
    );
    expect(screen.getByText('4/4 sélectionnés')).toBeDefined();
  });
});

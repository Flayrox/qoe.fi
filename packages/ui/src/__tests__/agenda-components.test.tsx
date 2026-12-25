// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import {
  AgendaItemButton,
  AgendaMonthGrid,
  AgendaStateBadge,
  AgendaWeekList,
  agendaStateLabel,
} from '../index';
import type { AgendaItem } from '@qoe/config';

afterEach(() => cleanup());

function makeItem(overrides: Partial<AgendaItem> = {}): AgendaItem {
  return {
    id: 'item_1',
    kind: 'article',
    state: 'draft',
    title: 'Un article à finir',
    date: '2026-12-25T09:30:00.000Z',
    createdAt: '2026-12-20T09:00:00.000Z',
    updatedAt: '2026-12-24T09:00:00.000Z',
    publisherId: 'pub_1',
    publisherName: 'Mon carnet',
    publisherType: 'PERSONAL',
    ...overrides,
  };
}

describe('AgendaStateBadge', () => {
  it('affiche le libellé de chaque état', () => {
    expect(agendaStateLabel('draft')).toBe('Brouillon');
    expect(agendaStateLabel('scheduled')).toBe('Programmé');
    expect(agendaStateLabel('published')).toBe('Publié');
    expect(agendaStateLabel('idea')).toBe('Idée');
    expect(agendaStateLabel('deadline')).toBe('Échéance');

    render(<AgendaStateBadge state="scheduled" />);
    expect(screen.getByText('Programmé')).toBeDefined();
  });
});

describe('AgendaMonthGrid', () => {
  const baseProps = {
    year: 2026,
    month: 12,
    weekStart: 1 as const,
    locale: 'fr-FR',
    todayKey: '2026-12-25',
    selectedKey: '2026-12-25',
  };

  it('rend la grille du mois et les éléments par jour', () => {
    const onSelectDay = vi.fn();
    const onOpenItem = vi.fn();
    const item = makeItem({ title: 'Publier le dossier' });
    render(
      <AgendaMonthGrid
        {...baseProps}
        itemsByDay={{ '2026-12-25': [item] }}
        onSelectDay={onSelectDay}
        onOpenItem={onOpenItem}
      />
    );

    expect(screen.getByRole('grid')).toBeDefined();
    expect(screen.getAllByRole('gridcell')).toHaveLength(42);
    // 25 décembre 2026 est un vendredi : la grille commence le lundi 30 nov.
    const dayButton = screen.getByRole('button', { name: /vendredi 25 décembre, 1 élément/ });
    expect(dayButton.getAttribute('aria-current')).toBe('date');
    fireEvent.click(dayButton);
    expect(onSelectDay).toHaveBeenCalledWith('2026-12-25');

    fireEvent.click(screen.getByTitle('Publier le dossier'));
    expect(onOpenItem).toHaveBeenCalledWith(item);
  });

  it('se déplace au clavier avec les flèches', () => {
    const onSelectDay = vi.fn();
    const { rerender } = render(
      <AgendaMonthGrid
        {...baseProps}
        itemsByDay={{}}
        onSelectDay={onSelectDay}
        onOpenItem={vi.fn()}
      />
    );
    const selectedButton = screen.getByRole('button', { name: /vendredi 25 décembre/ });
    selectedButton.focus();
    fireEvent.keyDown(selectedButton, { key: 'ArrowRight' });
    expect(onSelectDay).toHaveBeenCalledWith('2026-12-26');

    rerender(
      <AgendaMonthGrid
        {...baseProps}
        selectedKey="2026-12-26"
        itemsByDay={{}}
        onSelectDay={onSelectDay}
        onOpenItem={vi.fn()}
      />
    );
    fireEvent.keyDown(screen.getByRole('button', { name: /samedi 26 décembre/ }), {
      key: 'ArrowDown',
    });
    expect(onSelectDay).toHaveBeenLastCalledWith('2027-01-02');
  });

  it('signale les jours sans élément et les débordements', () => {
    const items = [
      makeItem({ id: 'a', title: 'Un' }),
      makeItem({ id: 'b', title: 'Deux' }),
      makeItem({ id: 'c', title: 'Trois' }),
    ];
    render(
      <AgendaMonthGrid
        {...baseProps}
        itemsByDay={{ '2026-12-25': items }}
        onSelectDay={vi.fn()}
        onOpenItem={vi.fn()}
      />
    );
    expect(screen.getByRole('button', { name: /vendredi 25 décembre, 3 élément/ })).toBeDefined();
    expect(screen.getByText('+ 1 autre(s)')).toBeDefined();
    expect(screen.getByRole('button', { name: /lundi 30 novembre, rien de prévu/ })).toBeDefined();
  });
});

describe('AgendaItemButton et AgendaWeekList', () => {
  it('affiche l’heure dans le fuseau de l’agenda', () => {
    const onOpen = vi.fn();
    const item = makeItem({ date: '2026-12-25T08:30:00.000Z', state: 'scheduled' });
    render(<AgendaItemButton item={item} timezone="Europe/Paris" locale="fr-FR" onOpen={onOpen} />);
    // 08:30 UTC = 09:30 à Paris en hiver.
    expect(screen.getByText('09:30')).toBeDefined();
    expect(screen.getByText('Programmé')).toBeDefined();
    fireEvent.click(screen.getByRole('button'));
    expect(onOpen).toHaveBeenCalledWith(item);
  });

  it('liste les sept jours de la semaine avec un état vide lisible', () => {
    const onOpenItem = vi.fn();
    const onShowMonthDay = vi.fn();
    const item = makeItem({
      id: 'idea_1',
      kind: 'idea',
      state: 'idea',
      title: 'Dossier de janvier',
    });
    const days = [
      { year: 2026, month: 12, day: 21 },
      { year: 2026, month: 12, day: 22 },
      { year: 2026, month: 12, day: 23 },
      { year: 2026, month: 12, day: 24 },
      { year: 2026, month: 12, day: 25 },
      { year: 2026, month: 12, day: 26 },
      { year: 2026, month: 12, day: 27 },
    ];
    render(
      <AgendaWeekList
        days={days}
        locale="fr-FR"
        todayKey="2026-12-25"
        timezone="Europe/Paris"
        itemsByDay={{ '2026-12-25': [item] }}
        onOpenItem={onOpenItem}
        onShowMonthDay={onShowMonthDay}
      />
    );
    expect(screen.getAllByRole('region')).toHaveLength(7);
    expect(screen.getAllByText('Rien de prévu ce jour.')).toHaveLength(6);
    expect(screen.getAllByText("Aujourd'hui")).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: /Dossier de janvier/ }));
    expect(onOpenItem).toHaveBeenCalledWith(item);
    fireEvent.click(screen.getAllByRole('button', { name: 'Voir dans le mois' })[0]);
    expect(onShowMonthDay).toHaveBeenCalledWith('2026-12-21');
  });
});

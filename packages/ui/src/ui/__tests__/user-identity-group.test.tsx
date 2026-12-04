// @vitest-environment jsdom
// =====================================================================
// 🧑‍🤝‍🧑 UserIdentityGroup — la pile et son compteur
// =====================================================================
// Le groupe existe pour une raison mesurable : « +3 » sans les noms ne
// veut rien dire pour un lecteur d'écran, et trois surfaces comptaient
// les absents différemment.
// =====================================================================

import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('../../social/ProfileHoverCard', () => ({
  ProfileHoverCard: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

import { UserIdentityGroup } from '../UserIdentityGroup';

const PEOPLE = [
  { id: 'u-1', name: 'Ada Lovelace', username: 'ada', type: 'PERSONAL' as const },
  { id: 'u-2', name: 'Camille Roux', username: 'camille', type: 'PERSONAL' as const },
  { id: 'u-3', name: 'Le Journal Éco', username: 'journaleco', type: 'MEDIA' as const },
  { id: 'u-4', name: 'Sam Altman', username: 'sam', type: 'PERSONAL' as const },
];

describe('UserIdentityGroup', () => {
  it('affiche `max` visages puis le nombre de masqués', () => {
    render(<UserIdentityGroup users={PEOPLE} max={2} totalCount={7} />);

    expect(screen.getByText('+5')).toBeTruthy();
    // Les visages sont des images nommées, pas des cases muettes.
    expect(screen.getByLabelText('Ada Lovelace')).toBeTruthy();
    expect(screen.getByLabelText('Camille Roux')).toBeTruthy();
    expect(screen.queryByLabelText('Sam Altman')).toBeNull();
  });

  it('annonce les personnes masquées dans le compteur', () => {
    render(<UserIdentityGroup users={PEOPLE} max={2} />);

    expect(screen.getByText('+2')).toBeTruthy();
    // Le fait complet est annoncé une fois : le compteur visuel est décoratif.
    const hidden = screen.getByText(/2 autres personnes/);
    expect(hidden.textContent).toContain('Le Journal Éco');
    expect(hidden.textContent).toContain('Sam Altman');
    expect(screen.getByText('+2').closest('[aria-hidden="true"]')).not.toBeNull();
  });

  it('ne rend rien sans visage, et pas de compteur quand tout est visible', () => {
    const { rerender } = render(<UserIdentityGroup users={[]} />);
    expect(screen.queryByText(/^\+/)).toBeNull();

    rerender(<UserIdentityGroup users={PEOPLE.slice(0, 2)} max={3} />);
    expect(screen.queryByText(/^\+/)).toBeNull();
  });

  it('respecte le total de l’appelant quand la liste est déjà tronquée', () => {
    render(<UserIdentityGroup users={PEOPLE.slice(0, 2)} totalCount={4} max={2} />);
    expect(screen.getByText('+2')).toBeTruthy();
  });
});

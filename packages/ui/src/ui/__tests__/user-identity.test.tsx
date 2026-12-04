// @vitest-environment jsdom
// =====================================================================
// 🪪 UserIdentity — ce que le nom promet doit être vrai
// =====================================================================
// Le composant existe pour supprimer une classe de bugs : une surface
// qui recompose « nom + ✓ » oublie un jour le badge, le handle ou le
// clic. Ces tests fixent les contrats qui ne doivent plus dépendre de
// la surface : badge annoncé une fois, replis stables, handle non
// redondant, et mode d'interaction honnête.
//
// ⚠️ Le paquet @qoe/ui n'installe pas jest-dom : on reste sur les
// assertions natives de Vitest, comme les autres tests du dossier.
// =====================================================================

import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('../../social/ProfileHoverCard', () => ({
  ProfileHoverCard: ({
    children,
    triggerTabIndex,
  }: {
    children: React.ReactNode;
    triggerTabIndex?: number;
  }) => (
    <span data-testid="preview-trigger" data-tabindex={String(triggerTabIndex)}>
      {children}
    </span>
  ),
}));

import { UserIdentity } from '../UserIdentity';

const ADA = {
  id: 'u-ada',
  name: 'Ada Lovelace',
  username: 'ada',
  logoUrl: null,
  isCertified: true,
  type: 'PERSONAL' as const,
};

describe('UserIdentity', () => {
  it('annonce la certification une seule fois, badge décoratif', () => {
    render(<UserIdentity user={ADA} />);

    expect(screen.getByText('Ada Lovelace')).toBeTruthy();
    // Le fait est annoncé en texte, une seule fois.
    expect(screen.getByText('compte certifié')).toBeTruthy();
    // Le badge reste dans le DOM (survol) mais hors de l'arbre
    // d'accessibilité : deux annonces pour un seul fait rendent une liste
    // illisible.
    const badge = screen.queryByLabelText('Auteur certifié');
    expect(badge?.closest('[aria-hidden="true"]')).not.toBeNull();
  });

  it('replie sur le pseudo, puis sur un libellé explicite', () => {
    const { rerender } = render(<UserIdentity user={{ username: 'ada' }} />);
    expect(screen.getByText('ada')).toBeTruthy();

    rerender(<UserIdentity user={{}} />);
    expect(screen.getByText('Utilisateur')).toBeTruthy();

    rerender(<UserIdentity user={{}} fallbackName="Un utilisateur" />);
    expect(screen.getByText('Un utilisateur')).toBeTruthy();
  });

  it('masque un handle qui répète le nom affiché', () => {
    const { rerender } = render(
      <UserIdentity user={{ name: 'camille', username: 'camille' }} handle="inline" />
    );
    expect(screen.queryByText('@camille')).toBeNull();

    rerender(<UserIdentity user={{ name: 'Camille Roux', username: 'camille' }} handle="inline" />);
    expect(screen.getByText('@camille')).toBeTruthy();
  });

  it('rend un lien en mode `link`, sans second arrêt de tabulation', () => {
    render(<UserIdentity user={ADA} interactive="link" href="/ada" />);

    const link = screen.getByRole('link', { name: /Ada Lovelace/ });
    expect(link.getAttribute('href')).toBe('/ada');
    // Aucun déclencheur d'aperçu n'est focusable : le lien l'est déjà.
    for (const trigger of screen.getAllByTestId('preview-trigger')) {
      expect(trigger.getAttribute('data-tabindex')).toBe('-1');
    }
  });

  it('ne crée aucun lien ni arrêt de tabulation en mode `inherit`', () => {
    render(<UserIdentity user={ADA} interactive="inherit" />);

    expect(screen.queryByRole('link')).toBeNull();
    // L'ancêtre porte le focus : l'identité n'ajoute aucun arrêt.
    for (const trigger of screen.getAllByTestId('preview-trigger')) {
      expect(trigger.getAttribute('data-tabindex')).toBe('-1');
    }
  });

  it('ne crée qu’un seul arrêt de tabulation en mode `preview`', () => {
    render(<UserIdentity user={ADA} interactive="preview" />);

    const stops = screen
      .getAllByTestId('preview-trigger')
      .map((trigger) => trigger.getAttribute('data-tabindex'));
    expect(stops.filter((stop) => stop === '0')).toHaveLength(1);
  });

  it('ne rend jamais de lien quand la surface le dit (`none`)', () => {
    render(<UserIdentity user={ADA} interactive="none" href="/ada" />);

    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.queryByTestId('preview-trigger')).toBeNull();
  });

  it('ne montre la pastille Média que sur demande explicite', () => {
    const { rerender } = render(<UserIdentity user={{ ...ADA, type: 'MEDIA' }} />);
    // Défaut : une byline ou une phrase ne porte pas la pastille.
    expect(screen.queryByText('Média')).toBeNull();

    rerender(<UserIdentity user={{ ...ADA, type: 'MEDIA' }} mediaTag />);
    expect(screen.getByText('Média')).toBeTruthy();

    rerender(<UserIdentity user={ADA} mediaTag />);
    expect(screen.queryByText('Média')).toBeNull();
  });

  it('lie le handle quand la surface fournit une destination', () => {
    const { rerender } = render(
      <UserIdentity user={ADA} handle="inline" interactive="link" href="/ada" />
    );

    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(2);
    // Même destination, mais le handle ne crée pas un second arrêt de
    // tabulation : le nom le porte déjà.
    expect(links[1]?.getAttribute('href')).toBe('/ada');
    expect(links[1]?.getAttribute('tabindex')).toBe('-1');

    rerender(<UserIdentity user={ADA} handle="inline" handleHref="/ada" interactive="none" />);
    expect(screen.getAllByRole('link')).toHaveLength(1);
  });

  it('laisse l’ancêtre décider de la navigation sans en ajouter une', () => {
    render(
      <a href="#ligne">
        <UserIdentity user={ADA} interactive="inherit" />
      </a>
    );

    expect(screen.getAllByRole('link')).toHaveLength(1);
  });
});

// @vitest-environment jsdom
// =====================================================================
// 📑 CraftSidebarDrawer — fermé = hors du focus, ouvert = navigable
// =====================================================================
// 📖 Ce que ces tests verrouillent :
//    1. fermé, le sommaire ne prend aucun arrêt de tabulation (`inert`) ;
//    2. un chapitre sans `href` est un vrai bouton — et un libellé, pas un
//       contrôle mort, quand il n'a aucune action ;
//    3. ouvert, c'est un dialogue **nommé** dont le focus entre dans la
//       première entrée ;
//    4. Échap ferme et rend le focus au déclencheur ;
//    5. l'entrée courante est annoncée (`aria-current`).
// =====================================================================

import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

import { CraftSidebarDrawer, type CraftDrawerItem } from '../craft-sidebar-drawer';

const ITEMS: CraftDrawerItem[] = [
  { id: 'home', label: 'Accueil', href: '/', category: 'Navigation' },
  { id: 'a1', label: 'Le carnet des marées', href: '/carnet/marees', category: 'Chapitres' },
  {
    id: 'a2',
    label: 'Une maison en pierre sèche',
    href: '/carnet/pierre-seche',
    category: 'Chapitres',
  },
  { id: 'a3', label: 'Chapitre sans lien', category: 'Chapitres' },
];

function Harness({ items = ITEMS }: { items?: CraftDrawerItem[] }) {
  const [isOpen, setIsOpen] = React.useState(false);
  return (
    <div>
      <button type="button" onClick={() => setIsOpen(true)}>
        Ouvrir le sommaire
      </button>
      <CraftSidebarDrawer
        isOpen={isOpen}
        title="Sommaire du carnet"
        items={items}
        activeId="a2"
        onClose={() => setIsOpen(false)}
        onSelectItem={() => {}}
      />
    </div>
  );
}

describe('CraftSidebarDrawer', () => {
  it('sort le sommaire du focus quand il est fermé', () => {
    render(<CraftSidebarDrawer isOpen={false} items={ITEMS} />);

    const panel = document.querySelector('#craft-sidebar-drawer');
    expect(panel?.hasAttribute('inert')).toBe(true);
    expect(panel?.getAttribute('tabindex')).toBe('-1');
    expect(panel?.getAttribute('aria-hidden')).toBe('true');
  });

  it('rend un vrai bouton pour un chapitre sans lien', () => {
    const onSelectItem = vi.fn();
    render(
      <CraftSidebarDrawer
        isOpen
        title="Sommaire du carnet"
        items={[{ id: 'a', label: 'Chapitre A' }]}
        onSelectItem={onSelectItem}
      />
    );

    const button = screen.getByRole('button', { name: 'Chapitre A' });
    fireEvent.click(button);

    expect(onSelectItem).toHaveBeenCalledTimes(1);
    expect(onSelectItem.mock.calls[0][0]).toMatchObject({ id: 'a' });
  });

  it('ne rend pas un contrôle mort pour une entrée sans lien ni action', () => {
    render(
      <CraftSidebarDrawer
        isOpen
        title="Sommaire du carnet"
        items={[{ id: 'seul', label: 'Libellé seul', isActive: true }]}
      />
    );

    expect(screen.queryByRole('button', { name: 'Libellé seul' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Libellé seul' })).toBeNull();
    expect(screen.getByText('Libellé seul')).toBeTruthy();
  });

  it('expose un dialogue nommé dont le focus entre dans la première entrée', () => {
    render(<Harness />);

    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir le sommaire' }));

    const dialog = screen.getByRole('dialog', { name: 'Sommaire du carnet' });
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(document.activeElement?.textContent).toBe('Accueil');
  });

  it('Échap ferme le tiroir et rend le focus au déclencheur', () => {
    render(<Harness />);
    const trigger = screen.getByRole('button', { name: 'Ouvrir le sommaire' });

    // Comme au clavier : le déclencheur a le focus avant d'ouvrir.
    trigger.focus();
    fireEvent.click(trigger);
    expect(screen.getByRole('dialog', { name: 'Sommaire du carnet' })).toBeTruthy();

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(screen.queryByRole('dialog', { name: 'Sommaire du carnet' })).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('annonce l’entrée courante et nomme chaque lien par son libellé', () => {
    render(<CraftSidebarDrawer isOpen title="Sommaire du carnet" items={ITEMS} activeId="a2" />);

    expect(screen.getByRole('link', { name: 'Accueil' }).getAttribute('aria-current')).toBeNull();
    expect(
      screen.getByRole('link', { name: 'Une maison en pierre sèche' }).getAttribute('aria-current')
    ).toBe('page');
    expect(screen.getByRole('navigation', { name: 'Sommaire du carnet' })).toBeTruthy();
  });
});

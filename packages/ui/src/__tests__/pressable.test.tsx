import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { Pressable } from '../primitives/pressable/pressable';

describe('Pressable', () => {
  it('expose un rôle de bouton et un arrêt de tabulation', () => {
    render(<Pressable onClick={() => {}}>Ligne</Pressable>);

    const el = screen.getByRole('button', { name: 'Ligne' });
    expect(el.tagName).toBe('DIV');
    expect(el.getAttribute('tabindex')).toBe('0');
  });

  it('active par Entrée et par Espace, sans faire défiler la page', () => {
    const onClick = vi.fn();
    render(<Pressable onClick={onClick}>Ligne</Pressable>);

    const el = screen.getByRole('button');
    fireEvent.keyDown(el, { key: 'Enter' });
    expect(onClick).toHaveBeenCalledTimes(1);

    const space = fireEvent.keyDown(el, { key: ' ' });
    expect(onClick).toHaveBeenCalledTimes(2);
    // fireEvent renvoie false quand preventDefault a été appelé.
    expect(space).toBe(false);
  });

  it('ignore les touches quand un contrôle enfant a le focus', () => {
    const onClick = vi.fn();
    render(
      <Pressable onClick={onClick} aria-label="Rangée">
        <button type="button">Interne</button>
      </Pressable>
    );

    fireEvent.keyDown(screen.getByRole('button', { name: 'Interne' }), { key: 'Enter' });
    expect(onClick).not.toHaveBeenCalled();
  });

  it('ne s’active pas quand il est désactivé', () => {
    const onClick = vi.fn();
    render(
      <Pressable onClick={onClick} disabled>
        Ligne
      </Pressable>
    );

    const el = screen.getByRole('button');
    expect(el.getAttribute('aria-disabled')).toBe('true');
    expect(el.getAttribute('tabindex')).toBe('-1');

    fireEvent.click(el);
    fireEvent.keyDown(el, { key: 'Enter' });
    expect(onClick).not.toHaveBeenCalled();
  });

  it('redevient un simple conteneur sans onClick', () => {
    render(<Pressable>Décor</Pressable>);

    const el = screen.getByText('Décor');
    expect(el.getAttribute('role')).toBe('presentation');
    expect(el.getAttribute('tabindex')).toBe('-1');
    expect(el.className).not.toContain('cursor-pointer');
  });

  it('porte l’anneau de focus du contrat et accepte un rôle d’état', () => {
    render(
      <Pressable role="switch" aria-checked="true" onClick={() => {}}>
        Consentement
      </Pressable>
    );

    const el = screen.getByRole('switch');
    expect(el.getAttribute('aria-checked')).toBe('true');
    expect(el.className).toContain('focus-visible:ring-2');
  });
});

import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { Button } from '../button/button';
import { ButtonGroup } from '../button/button-group';
import { IconButton } from '../icon-button/icon-button';
import { ICON_SIZES, ICON_SLOT_SIZES } from '../contract';

describe('Button', () => {
  it('est un <button type="button"> par défaut (pas de submit accidentel)', () => {
    render(<Button>Enregistrer</Button>);
    const button = screen.getByRole('button', { name: 'Enregistrer' });

    expect(button.getAttribute('type')).toBe('button');
  });

  it('respecte un type explicite', () => {
    render(<Button type="submit">Envoyer</Button>);
    expect(screen.getByRole('button').getAttribute('type')).toBe('submit');
  });

  it('applique la densité demandée depuis les tokens', () => {
    const { rerender } = render(<Button size="sm">x</Button>);
    expect(screen.getByRole('button').className).toContain('h-control-sm');
    expect(screen.getByRole('button').className).toContain('qoe-icon-slot');
    expect(screen.getByRole('button').className).not.toContain('[&_svg]:size-3.5');

    rerender(<Button size="lg">x</Button>);
    expect(screen.getByRole('button').className).toContain('h-control-lg');
  });

  it('dimensionne les SVG directs avec iconSize, sans classe au point d’appel', () => {
    const { rerender } = render(
      <Button iconSize="lg">
        <svg />
      </Button>
    );
    expect(screen.getByRole('button').className).toContain('[&>svg]:size-5');

    rerender(
      <Button iconSize="xs">
        <svg />
      </Button>
    );
    expect(screen.getByRole('button').className).toContain('[&>svg]:size-3');
  });

  it('ne dimensionne aucune icône sans iconSize (le contrat garde la main)', () => {
    render(
      <Button>
        <svg />
      </Button>
    );
    expect(screen.getByRole('button').className).not.toMatch(/\[&>svg\]:size-/);
    expect(screen.getByRole('button').className).toContain('qoe-icon-slot');
  });

  it('iconSize garde la même échelle sur la variante link', () => {
    render(
      <Button variant="link" iconSize="md">
        <svg />
      </Button>
    );
    const className = screen.getByRole('button').className;

    expect(className).toContain('[&>svg]:size-4');
    expect(className).not.toContain('h-control');
  });

  it('iconSize passe par IconButton', () => {
    render(
      <IconButton label="Fermer" iconSize="md" tooltip={false}>
        <svg />
      </IconButton>
    );
    const button = screen.getByRole('button', { name: 'Fermer' });

    expect(button.className).toContain('[&>svg]:size-4');
    expect(button.className).toContain('aspect-square');
  });

  it('applique iconSize aux SVG directs de l’enfant asChild (lien-bouton)', () => {
    render(
      <Button asChild iconSize="md">
        <a href="#cible">
          <svg />
        </a>
      </Button>
    );
    const link = screen.getByRole('link');

    expect(link.getAttribute('href')).toBe('#cible');
    expect(link.className).toContain('[&>svg]:size-4');
  });

  it('couvre le spinner de loading, qui est un SVG direct', () => {
    render(
      <Button loading iconSize="xs">
        Charger
      </Button>
    );
    const button = screen.getByRole('button');

    expect(button.className).toContain('[&>svg]:size-3');
    expect(button.firstElementChild?.tagName.toLowerCase()).toBe('svg');
  });

  it('garde ICON_SLOT_SIZES aligné sur ICON_SIZES', () => {
    for (const size of Object.keys(ICON_SIZES) as Array<keyof typeof ICON_SIZES>) {
      expect(ICON_SLOT_SIZES[size]).toBe(`[&>svg]:${ICON_SIZES[size]}`);
    }
  });

  it('traduit variante et ton en tokens sémantiques', () => {
    const { rerender } = render(
      <Button variant="solid" tone="brand">
        x
      </Button>
    );
    expect(screen.getByRole('button').className).toContain('bg-primary');

    rerender(
      <Button variant="ghost" tone="danger">
        x
      </Button>
    );
    const className = screen.getByRole('button').className;
    expect(className).toContain('text-destructive-text');
    expect(className).toContain('bg-transparent');
  });

  it('la variante link hérite de la typographie et ne force ni hauteur ni padding', () => {
    render(
      <Button variant="link" tone="danger">
        Supprimer
      </Button>
    );
    const className = screen.getByRole('button', { name: 'Supprimer' }).className;

    // Le parent décide : aucune hauteur de contrôle, aucune taille de texte,
    // aucun padding horizontal — sinon il faudrait les neutraliser avec `!`.
    expect(className).not.toContain('h-control');
    expect(className).not.toContain('type-control');
    expect(className).not.toContain('px-');
    expect(className).toContain('whitespace-normal');
    expect(className).toContain('text-destructive-text');
  });

  it('size="auto" laisse l’écran fournir hauteur, padding et typographie', () => {
    render(
      <Button size="auto" className="gap-1.5 px-2.5 py-1 text-[11px] font-semibold">
        Brouillon
      </Button>
    );
    const className = screen.getByRole('button', { name: 'Brouillon' }).className;

    // C'est ce que les écrans neutralisaient avec `h-auto!`, `[font-size:inherit]!`,
    // `[font-weight:inherit]!` et `leading-[inherit]!`.
    expect(className).not.toContain('h-control');
    expect(className).not.toContain('type-control');
    expect(className).not.toContain('whitespace-nowrap');
    expect(className).not.toContain('font-medium');
    expect(className).toContain('px-2.5');
    expect(className).toContain('text-[11px]');
    expect(className).toContain('rounded-control');
  });

  it('fusionne le className du point d’appel sans écraser l’identité', () => {
    render(<Button className="ml-auto">x</Button>);
    const className = screen.getByRole('button').className;

    expect(className).toContain('ml-auto');
    expect(className).toContain('rounded-control');
  });

  it('transmet ref, onClick et aria-*', async () => {
    const user = userEvent.setup();
    const ref = createRef<HTMLButtonElement>();
    const onClick = vi.fn();

    render(
      <Button ref={ref} onClick={onClick} aria-label="Fermer">
        ×
      </Button>
    );

    await user.click(screen.getByRole('button'));

    expect(ref.current).toBeInstanceOf(HTMLButtonElement);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('Fermer')).toBeTruthy();
  });

  it('ne déclenche rien quand il est désactivé', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();

    render(
      <Button disabled onClick={onClick}>
        x
      </Button>
    );

    await user.click(screen.getByRole('button'));
    expect(onClick).not.toHaveBeenCalled();
  });

  it('annonce loading, désactive et remplace l’icône de tête par un spinner', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();

    render(
      <Button loading onClick={onClick}>
        Enregistrer
      </Button>
    );

    const button = screen.getByRole('button', { name: 'Enregistrer' });
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect((button as HTMLButtonElement).disabled).toBe(true);
    expect(button.querySelector('svg')).not.toBeNull();

    await user.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('asChild rend l’enfant avec la peau du bouton, sans type invalide', () => {
    render(
      <Button asChild variant="solid" tone="brand">
        <a href="/articles">Nouvel article</a>
      </Button>
    );

    const link = screen.getByRole('link', { name: 'Nouvel article' });
    expect(link.getAttribute('href')).toBe('/articles');
    expect(link.className).toContain('bg-primary');
    expect(link.getAttribute('type')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('asChild fusionne les onClick et les refs du parent et de l’enfant', async () => {
    const user = userEvent.setup();
    const parentClick = vi.fn();
    const childClick = vi.fn();
    const parentRef = createRef<HTMLButtonElement>();
    const childRef = createRef<HTMLAnchorElement>();

    render(
      <Button asChild ref={parentRef} onClick={parentClick}>
        <a href="#articles" ref={childRef} onClick={childClick}>
          Lire
        </a>
      </Button>
    );

    const link = screen.getByRole('link', { name: 'Lire' });
    await user.click(link);

    expect(childClick).toHaveBeenCalledTimes(1);
    expect(parentClick).toHaveBeenCalledTimes(1);
    expect(childClick.mock.invocationCallOrder[0]).toBeLessThan(
      parentClick.mock.invocationCallOrder[0]
    );
    expect(childRef.current).toBe(link);
    expect(parentRef.current).toBe(link);
  });

  it('asChild désactivé bloque les deux gestionnaires et l’annonce', async () => {
    const user = userEvent.setup();
    const parentClick = vi.fn();
    const childClick = vi.fn();

    render(
      <Button asChild disabled onClick={parentClick}>
        <a href="/articles" onClick={childClick}>
          Lire
        </a>
      </Button>
    );

    const link = screen.getByRole('link', { name: 'Lire' });
    expect(link.getAttribute('aria-disabled')).toBe('true');

    await user.click(link);
    expect(childClick).not.toHaveBeenCalled();
    expect(parentClick).not.toHaveBeenCalled();
  });

  it('asChild loading annonce busy et bloque aussi le clic', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();

    render(
      <Button asChild loading onClick={onClick}>
        <a href="/articles">Lire</a>
      </Button>
    );

    const link = screen.getByRole('link', { name: 'Lire' });
    expect(link.getAttribute('aria-busy')).toBe('true');
    expect(link.getAttribute('data-loading')).toBe('');

    await user.click(link);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('asChild conserve aria-busy de l’enfant quand le parent est neutre', () => {
    render(
      <Button asChild>
        <a href="#articles" aria-busy="true">
          Lire
        </a>
      </Button>
    );

    expect(screen.getByRole('link', { name: 'Lire' }).getAttribute('aria-busy')).toBe('true');
  });

  it('asChild sur un <button> conserve le type="button" par défaut', () => {
    render(
      <Button asChild>
        <button>Envoyer</button>
      </Button>
    );

    expect(screen.getByRole('button', { name: 'Envoyer' }).getAttribute('type')).toBe('button');
  });

  it('asChild préserve un type="submit" explicite sur un <button>', () => {
    render(
      <Button asChild>
        <button type="submit">Envoyer</button>
      </Button>
    );

    expect(screen.getByRole('button', { name: 'Envoyer' }).getAttribute('type')).toBe('submit');
  });

  it('link ignore shape et size : aucun carré vide ni hauteur de contrôle', () => {
    render(
      <Button variant="link" shape="icon" size="lg">
        x
      </Button>
    );
    const className = screen.getByRole('button').className;

    expect(className).not.toContain('aspect-square');
    expect(className).not.toContain('h-control');
    expect(className).not.toContain('p-0');
  });

  it('link + asChild reste un lien texte sans hauteur de contrôle', () => {
    render(
      <Button asChild variant="link">
        <a href="/articles">Lire</a>
      </Button>
    );
    const link = screen.getByRole('link', { name: 'Lire' });

    expect(link.className).not.toContain('h-control');
    expect(link.getAttribute('type')).toBeNull();
  });
});

describe('ButtonGroup', () => {
  it('expose un groupe nommé et colle les rayons en mode attached', () => {
    render(
      <ButtonGroup attached aria-label="Alignement">
        <Button>G</Button>
        <Button>C</Button>
      </ButtonGroup>
    );

    const group = screen.getByRole('group', { name: 'Alignement' });
    expect(group.className).toContain('[&>*]:rounded-none');
    expect(group.className).toContain('[&>*:first-child]:rounded-l-control');
  });

  it('espace les boutons par défaut', () => {
    render(
      <ButtonGroup aria-label="Actions">
        <Button>a</Button>
        <Button>b</Button>
      </ButtonGroup>
    );

    expect(screen.getByRole('group').className).toContain('gap-1.5');
  });
});

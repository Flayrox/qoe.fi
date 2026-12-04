// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ListDialog } from '../dialog/list-dialog';

afterEach(() => {
  cleanup();
});

describe('ListDialog', () => {
  it('rend la liste à hauteur fixe et relaie la recherche', async () => {
    const onSearch = vi.fn();
    render(
      <ListDialog
        open={true}
        onOpenChange={vi.fn()}
        title="Abonnés"
        search={{ value: '', onChange: onSearch, placeholder: 'Filtrer…' }}
      >
        <div>Ephe</div>
      </ListDialog>
    );

    const dialog = await screen.findByRole('dialog', { name: 'Abonnés' });
    expect(dialog.parentElement?.className).toContain('h-[min(36rem,85vh)]');

    fireEvent.change(screen.getByPlaceholderText('Filtrer…'), { target: { value: 'ephe' } });
    expect(onSearch).toHaveBeenCalledWith('ephe');
    expect(screen.getByText('Ephe')).toBeDefined();
  });

  it('affiche EmptyState quand isEmpty est vrai', async () => {
    render(
      <ListDialog
        open={true}
        onOpenChange={vi.fn()}
        title="Abonnés"
        isEmpty={true}
        emptyState={{ title: 'Aucun abonné', description: 'Partagez votre profil.' }}
      >
        <div>masqué</div>
      </ListDialog>
    );

    expect(await screen.findByText('Aucun abonné')).toBeDefined();
    expect(screen.getByText('Partagez votre profil.')).toBeDefined();
    expect(screen.queryByText('masqué')).toBeNull();
  });

  it('affiche l’erreur et le bouton Réessayer', async () => {
    const onRetry = vi.fn();
    render(
      <ListDialog
        open={true}
        onOpenChange={vi.fn()}
        title="Abonnés"
        error="Erreur réseau"
        onRetry={onRetry}
      >
        <div />
      </ListDialog>
    );

    expect(await screen.findByText('Erreur réseau')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

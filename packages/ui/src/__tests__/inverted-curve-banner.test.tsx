// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { InvertedCurveBanner, formatAnnouncementDate } from '../notifications/InvertedCurveBanner';

const storageMock: Record<string, string> = {};
beforeEach(() => {
  for (const k in storageMock) delete storageMock[k];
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
        for (const k in storageMock) delete storageMock[k];
      },
    },
    writable: true,
  });
});

describe('InvertedCurveBanner', () => {
  it("affiche le message et le badge de l'annonce", () => {
    render(<InvertedCurveBanner message="Bienvenue sur la version 2.4 !" type="promo" />);
    expect(screen.getByText('Bienvenue sur la version 2.4 !')).toBeDefined();
    expect(screen.getByText('Nouveau')).toBeDefined();
  });

  it('affiche la date de publication en clair', () => {
    render(
      <InvertedCurveBanner
        message="Nouvelle version"
        type="info"
        publishedAt="2026-12-24"
        locale="fr"
      />
    );
    const time = screen.getByText(/déc\./i).closest('time');
    expect(time?.getAttribute('datetime')).toBe('2026-12-24');
  });

  it('propose le lien vers le détail avec un libellé par défaut', () => {
    render(<InvertedCurveBanner message="Nouveautés" linkUrl="/quoi-de-neuf" type="promo" />);
    const link = screen.getByRole('link');
    expect(link.getAttribute('href')).toBe('/quoi-de-neuf');
    expect(link.textContent).toContain('Quoi de neuf');
  });

  it("affiche le lien d'action lorsque configuré", () => {
    render(
      <InvertedCurveBanner
        message="Offre de rentrée"
        linkUrl="/pricing"
        linkText="Souscrire"
        type="promo"
      />
    );
    const link = screen.getByText('Souscrire').closest('a');
    expect(link).toBeDefined();
    expect(link?.getAttribute('href')).toBe('/pricing');
  });

  it('permet de fermer le bandeau et persiste le dismiss en localStorage', () => {
    const onDismiss = vi.fn();
    render(
      <InvertedCurveBanner
        id="ann_2026_09"
        message="Message important"
        dismissible={true}
        onDismiss={onDismiss}
      />
    );

    const closeBtn = screen.getByLabelText("Fermer l'annonce");
    fireEvent.click(closeBtn);

    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem('qoe_dismissed_announcement_ann_2026_09')).toBe('true');
  });

  it('ne rend rien si le message a déjà été ignoré dans le stockage', () => {
    localStorage.setItem('qoe_dismissed_announcement_ann_ignored', 'true');
    const { container } = render(
      <InvertedCurveBanner id="ann_ignored" message="Message déjà vu" />
    );
    expect(container.textContent).toBe('');
  });

  it('parle anglais quand le layout le demande', () => {
    render(
      <InvertedCurveBanner
        message="New release"
        type="warning"
        locale="en"
        publishedAt="2026-12-24"
        linkUrl="/quoi-de-neuf"
      />
    );
    expect(screen.getByText('Warning')).toBeDefined();
    expect(screen.getByLabelText('Dismiss announcement')).toBeDefined();
    expect(screen.getByRole('link').textContent).toContain("What's new");
  });

  it('reste dans le flux en placement inline', () => {
    const { container } = render(<InvertedCurveBanner message="Dans le flux" placement="inline" />);
    expect(container.querySelector('aside.fixed')).toBeNull();
    expect(screen.getByRole('region')).toBeDefined();
  });

  it('formate une date invalide en null, jamais en texte brut', () => {
    expect(formatAnnouncementDate('pas-une-date', 'fr')).toBeNull();
    expect(formatAnnouncementDate(undefined, 'fr')).toBeNull();
    expect(formatAnnouncementDate('2026-12-24', 'en')).toContain('Dec');
  });
});

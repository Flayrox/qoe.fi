// @vitest-environment jsdom
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@lingui/core/macro', () => ({
  t: (str: unknown) => (Array.isArray(str) ? str[0] : String(str || '')),
}));

vi.mock('@qoe/config', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@qoe/config')>();
  return {
    ...actual,
    getArticleUrl: vi.fn(() => 'https://qoe.fi/alice/a/mon-article'),
  };
});

import { ArticleCard } from '../ArticleCard';
import { AuthModalProvider } from '../auth/AuthModalContext';

const article = {
  id: 'art-link-1',
  title: 'Une carte, un lien',
  content: '<p>Contenu</p>',
  slug: 'mon-article',
  published: true,
  readingTime: 3,
  isPremium: false,
  category: null,
  createdAt: '2026-12-05T10:00:00.000Z',
  author: {
    id: 'author-link-1',
    name: 'Alice',
    username: 'alice',
    logoUrl: null,
    isCertified: false,
    type: 'PERSONAL',
    subdomain: null,
    customDomain: null,
    heroText: null,
  },
};

function renderCard(props: Record<string, unknown> = {}) {
  return render(
    <AuthModalProvider isAuthenticated={false}>
      <ArticleCard article={article as never} {...props} />
    </AuthModalProvider>
  );
}

describe('ArticleCard — un seul lien pour la carte', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('expose un unique lien tabbable, étiré sur la carte', () => {
    renderCard();

    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(1);
    expect(links[0].getAttribute('href')).toBe('https://qoe.fi/alice/a/mon-article');
    // La zone cliquable couvre la carte (couverture comprise) sans imbriquer
    // les boutons de la capsule dans le lien.
    expect(links[0].className).toContain('after:absolute');
    expect(links[0].className).toContain('after:inset-0');
    expect(links[0].className).toContain('focus-visible:ring-2');
  });

  it('n’a plus de cible cliquable sur la couverture', () => {
    const { container } = renderCard();
    const cover = container.querySelector('[data-article-cover]');
    expect(cover).not.toBeNull();
    expect(cover?.getAttribute('onclick')).toBeNull();
  });

  it('ouvre l’article à Entrée comme au clic', () => {
    const onOpenArticle = vi.fn();
    renderCard({ onOpenArticle });

    const link = screen.getByRole('link');
    fireEvent.keyDown(link, { key: 'Enter' });
    expect(onOpenArticle).toHaveBeenCalledTimes(1);

    fireEvent.click(link);
    expect(onOpenArticle).toHaveBeenCalledTimes(2);
    expect(onOpenArticle.mock.calls[0][0]).toMatchObject({ id: article.id });
  });

  it('laisse le bouton interne agir sans ouvrir l’article', async () => {
    const onOpenArticle = vi.fn();
    const handleBookmarkToggle = vi.fn(async () => {});
    renderCard({ onOpenArticle, handleBookmarkToggle });

    fireEvent.click(screen.getByRole('button', { name: 'Mettre en signet' }));

    await waitFor(() => expect(handleBookmarkToggle).toHaveBeenCalledTimes(1));
    expect(onOpenArticle).not.toHaveBeenCalled();
  });

  it('sort le raccourci « nouvel onglet » du flux de tabulation', () => {
    const { container } = renderCard();
    const anchors = container.querySelectorAll('a');
    expect(anchors).toHaveLength(2);

    const shortcut = anchors[1];
    expect(shortcut.getAttribute('aria-hidden')).toBe('true');
    expect(shortcut.getAttribute('tabindex')).toBe('-1');
  });
});

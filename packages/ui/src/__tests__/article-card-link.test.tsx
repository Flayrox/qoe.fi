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

  it('expose un unique lien tabbable, avec l’anneau de focus', () => {
    renderCard();

    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(1);
    expect(links[0].tagName).toBe('A');
    expect(links[0].getAttribute('href')).toBe('https://qoe.fi/alice/a/mon-article');
    expect(links[0].className).toContain('focus-visible:ring-2');
  });

  it('un clic sur la couverture navigue exactement une fois', () => {
    const onOpenArticle = vi.fn();
    const { container } = renderCard({ onOpenArticle });

    // En navigateur, le clic sur la couverture tombe sur ce lien transparent
    // qui la recouvre ; en jsdom, on clique donc directement la cible réelle.
    const coverLink = container.querySelector('[data-article-cover-link]');
    expect(coverLink).not.toBeNull();
    expect(coverLink?.getAttribute('tabindex')).toBe('-1');

    fireEvent.click(coverLink as Element);

    expect(onOpenArticle).toHaveBeenCalledTimes(1);
    expect(onOpenArticle.mock.calls[0][0]).toMatchObject({ id: article.id });
  });

  it('Entrée sur le lien de la carte navigue exactement une fois', () => {
    const onOpenArticle = vi.fn();
    renderCard({ onOpenArticle });

    fireEvent.keyDown(screen.getByRole('link'), { key: 'Enter' });

    expect(onOpenArticle).toHaveBeenCalledTimes(1);
    expect(onOpenArticle.mock.calls[0][0]).toMatchObject({ id: article.id });
  });

  it('un clic sur le lien de la carte navigue exactement une fois', () => {
    const onOpenArticle = vi.fn();
    renderCard({ onOpenArticle });

    fireEvent.click(screen.getByRole('link'));

    expect(onOpenArticle).toHaveBeenCalledTimes(1);
  });

  it('laisse le bouton interne agir sans naviguer', async () => {
    const onOpenArticle = vi.fn();
    const handleBookmarkToggle = vi.fn(async () => {});
    renderCard({ onOpenArticle, handleBookmarkToggle });

    fireEvent.click(screen.getByRole('button', { name: 'Mettre en signet' }));

    await waitFor(() => expect(handleBookmarkToggle).toHaveBeenCalledTimes(1));
    expect(onOpenArticle).not.toHaveBeenCalled();
  });

  it('laisse le bouton interne du panneau auteur agir sans naviguer', async () => {
    const onOpenArticle = vi.fn();
    const handleFollowToggle = vi.fn(async () => {});
    renderCard({
      onOpenArticle,
      handleFollowToggle,
      dbUser: { id: 'viewer-1', name: 'Lecteur' },
    });

    const follow = screen.getByRole('button', { name: /Suivre/ });
    fireEvent.click(follow);

    await waitFor(() => expect(handleFollowToggle).toHaveBeenCalledTimes(1));
    expect(onOpenArticle).not.toHaveBeenCalled();
  });

  it('sort les deux raccourcis souris du flux de tabulation', () => {
    const { container } = renderCard();
    const anchors = container.querySelectorAll('a');
    expect(anchors).toHaveLength(3);

    const shortcuts = Array.from(anchors).filter(
      (anchor) => anchor.getAttribute('aria-hidden') === 'true'
    );
    expect(shortcuts).toHaveLength(2);
    for (const shortcut of shortcuts) {
      expect(shortcut.getAttribute('tabindex')).toBe('-1');
    }
  });
});

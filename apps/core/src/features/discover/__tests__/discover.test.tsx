// @vitest-environment jsdom
import React from 'react';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import type { DiscoverShelf } from '@qoe/sdk';

const { mockSearchAllAction, mockPush, mockOpenArticle, mockToastSuccess, mockToastError } =
  vi.hoisted(() => ({
    mockSearchAllAction: vi.fn(),
    mockPush: vi.fn(),
    mockOpenArticle: vi.fn(),
    mockToastSuccess: vi.fn(),
    mockToastError: vi.fn(),
  }));

vi.mock('@lingui/core/macro', () => ({
  t: (strings: TemplateStringsArray | string, ...values: unknown[]) =>
    Array.isArray(strings)
      ? strings.reduce((res, str, i) => res + str + (values[i] ?? ''), '')
      : String(strings),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, replace: vi.fn() }),
}));

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
    [key: string]: unknown;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock('@qoe/config/routes', () => ({
  routes: {
    feed: {
      profile: (handle: string) => `/u/${handle}`,
      thought: (handle: string, id: string) => `/u/${handle}/${id}`,
    },
  },
  getArticleUrl: (input: { slug: string }) => `/a/${input.slug}`,
}));

vi.mock('@qoe/sdk', () => ({
  searchAllAction: (...args: unknown[]) => mockSearchAllAction(...args),
  useTrendingQuery: () => ({ data: [{ id: '1', hashtag: 'design' }] }),
}));

vi.mock('@qoe/sdk/actions/feed', () => ({
  toggleBookmarkArticleHomeAction: vi.fn(),
  toggleFollowCreatorHomeAction: vi.fn(),
  toggleLikePostAction: vi.fn(),
  toggleRepostPostAction: vi.fn(),
}));

vi.mock('@qoe/supabase/client', () => ({
  createClient: () => ({
    auth: {
      getUser: vi.fn().mockResolvedValue({ data: { user: null } }),
    },
  }),
}));

vi.mock('@/lib/analytics', () => ({
  trackEvent: vi.fn(),
}));

vi.mock('@qoe/ui/toast', () => ({
  toast: { error: mockToastError, success: mockToastSuccess },
}));

vi.mock('@qoe/ui/cards', () => ({
  ArticleCard: ({
    article,
    discovery,
    variant,
    onHideArticle,
  }: {
    article: { id: string; title: string };
    discovery?: boolean;
    variant?: string;
    onHideArticle?: (article: { id: string; title: string }) => void;
  }) => (
    <div
      data-testid={`article-card-${article.id}`}
      data-variant={variant}
      data-discovery={String(Boolean(discovery))}
    >
      <span>{article.title}</span>
      {onHideArticle && (
        <button
          type="button"
          data-testid={`hide-article-${article.id}`}
          onClick={() => onHideArticle(article)}
        >
          Voir moins
        </button>
      )}
    </div>
  ),
}));

vi.mock('@qoe/ui/carousel', () => ({
  Carousel: ({ children, label }: { children: React.ReactNode; label?: string }) => (
    <div role="region" aria-label={label} data-testid="carousel">
      {children}
    </div>
  ),
  CarouselItem: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="carousel-item">{children}</div>
  ),
}));

// L'identité est un composant partagé : on mesure ce que la surface lui
// transmet (nom, certification, handle, mode d'interaction), pas son rendu
// interne — qui a ses propres tests dans @qoe/ui.
vi.mock('@qoe/ui/ui/UserIdentity', () => ({
  resolvePublicHandle: (user?: { username?: string | null; subdomain?: string | null } | null) =>
    (user?.username || user?.subdomain || '').replace(/^@/, ''),
  UserIdentity: ({
    user,
    handle,
    interactive,
  }: {
    user?: { name?: string | null; username?: string | null; isCertified?: boolean };
    handle?: string;
    interactive?: string;
  }) => (
    <span data-testid="user-identity" data-interactive={interactive}>
      <span data-testid="identity-name">{user?.name ?? user?.username ?? 'Utilisateur'}</span>
      {user?.isCertified ? <span data-testid="certified-badge" /> : null}
      {handle === 'below' ? <span data-testid="identity-handle">@{user?.username}</span> : null}
    </span>
  ),
}));

vi.mock('@qoe/ui/empty-state', () => ({
  EmptyState: ({ title }: { title: string }) => <div data-testid="empty-state">{title}</div>,
}));

vi.mock('@qoe/ui/tooltip', () => ({
  Tooltip: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock('@qoe/ui/button', () => ({
  Button: ({
    children,
    ...rest
  }: React.ButtonHTMLAttributes<HTMLButtonElement> & { children: React.ReactNode }) => (
    <button {...rest}>{children}</button>
  ),
}));

vi.mock('@qoe/ui/input', () => ({
  Input: React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
    (props, ref) => <input ref={ref} {...props} />
  ),
}));

vi.mock('@/components/article-overlay/ArticleOverlayProvider', () => ({
  useArticleOverlay: () => ({ openArticle: mockOpenArticle }),
}));

import { ShelfRenderer } from '../ShelfRenderer';
import { DiscoverShelves } from '../DiscoverShelves';
import { SearchOmnibar } from '../SearchOmnibar';

const SAMPLE_ARTICLE = {
  id: 'art-1',
  slug: 'premier-article',
  title: 'Premier article',
  excerpt: 'Extrait',
  coverImage: null,
  readingTime: 4,
  publishedAt: '2026-11-26T10:00:00Z',
  authorId: 'auth-1',
  author: {
    id: 'auth-1',
    name: 'Alice',
    username: 'alice',
    logoUrl: null,
    isCertified: true,
  },
  publisher: {
    id: 'pub-1',
    name: 'Alice Pub',
    slug: 'alice-pub',
    subdomain: 'alice',
    customDomain: null,
    logoUrl: null,
    type: 'PERSONAL' as const,
  },
  category: { id: 'cat-1', name: 'Société', slug: 'societe' },
  likesCount: 10,
  repostsCount: 2,
  commentsCount: 1,
  isLiked: false,
  isBookmarked: false,
  isReposted: false,
};

describe('ShelfRenderer & DiscoverShelves', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('rend une étagère out_of_bubble avec ArticleCard compact et discovery=true', () => {
    const shelf: DiscoverShelf = {
      kind: 'out_of_bubble',
      id: 'oob-1',
      title: 'Hors de votre bulle',
      articles: [SAMPLE_ARTICLE],
    };

    render(<ShelfRenderer shelf={shelf} />);

    expect(screen.getByText('Hors de votre bulle')).toBeTruthy();
    const card = screen.getByTestId('article-card-art-1');
    expect(card.getAttribute('data-variant')).toBe('compact');
    expect(card.getAttribute('data-discovery')).toBe('true');
  });

  it('rend une étagère because_you_liked avec bandeau ancre cliquable', () => {
    const shelf: DiscoverShelf = {
      kind: 'because_you_liked',
      id: 'byl-1',
      title: 'Suggestions similaires',
      anchor: { id: 'anchor-1', title: 'Article Aimé', slug: 'article-aime' },
      articles: [SAMPLE_ARTICLE],
    };

    render(<ShelfRenderer shelf={shelf} />);

    const anchorBtn = screen.getByText('Parce que vous avez aimé « Article Aimé »');
    fireEvent.click(anchorBtn);
    expect(mockOpenArticle).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'anchor-1', title: 'Article Aimé', slug: 'article-aime' }),
      { source: 'feed' }
    );
  });

  it('rend une étagère suggested_creators avec identité unifiée et lien profil', () => {
    const shelf: DiscoverShelf = {
      kind: 'suggested_creators',
      id: 'creators-1',
      title: 'Créateurs suggérés',
      creators: [
        {
          id: 'c-1',
          name: 'Bob Martin',
          username: 'bob',
          subdomain: null,
          customDomain: null,
          logoUrl: null,
          heroText: 'Journaliste indépendant',
          isCertified: true,
          affinityScore: 0.9,
          recentArticleTitle: 'Enquête de fond',
          subscribersCount: 120,
        },
      ],
    };

    render(<ShelfRenderer shelf={shelf} />);

    expect(screen.getByText('Créateurs suggérés')).toBeTruthy();
    expect(screen.getByTestId('identity-name').textContent).toBe('Bob Martin');
    expect(screen.getByTestId('identity-handle').textContent).toBe('@bob');
    expect(screen.getByTestId('certified-badge')).toBeTruthy();
    // La carte entière est le lien : l'identité ne doit pas en ajouter un.
    expect(screen.getByTestId('user-identity').getAttribute('data-interactive')).toBe('inherit');
    const link = screen.getByRole('link');
    expect(link.getAttribute('href')).toBe('/u/bob');
  });

  it('se dégrade gracieusement si le kind est inconnu ou si la liste est vide', () => {
    const unknownShelf = {
      kind: 'unknown_kind' as DiscoverShelf['kind'],
      id: 'unk-1',
      title: 'Inconnu',
      articles: [SAMPLE_ARTICLE],
    };

    const { container: unknownContainer } = render(<ShelfRenderer shelf={unknownShelf} />);
    expect(unknownContainer.innerHTML).toBe('');

    const emptyShelf: DiscoverShelf = {
      kind: 'topic_carousel',
      id: 'empty-1',
      title: 'Vide',
      articles: [],
    };
    const { container: emptyContainer } = render(<ShelfRenderer shelf={emptyShelf} />);
    expect(emptyContainer.innerHTML).toBe('');
  });

  it('affiche EmptyState quand shelves est vide', () => {
    render(<DiscoverShelves shelves={[]} />);
    expect(screen.getByTestId('empty-state')).toBeTruthy();
  });

  it('masque un article via « Voir moins », appelle /api/feed/show-less et retire une étagère devenue vide', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal('fetch', fetchMock);
    try {
      const shelf: DiscoverShelf = {
        kind: 'out_of_bubble',
        id: 'oob-hide',
        title: 'Hors de votre bulle',
        articles: [SAMPLE_ARTICLE],
      };

      const { container } = render(<ShelfRenderer shelf={shelf} isAuthenticated />);

      const hideBtn = screen.getByTestId('hide-article-art-1');
      await act(async () => {
        fireEvent.click(hideBtn);
      });

      expect(screen.queryByTestId('article-card-art-1')).toBeNull();
      expect(container.innerHTML).toBe('');
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/feed/show-less',
        expect.objectContaining({
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ articleId: 'art-1' }),
        })
      );
      expect(mockToastSuccess).toHaveBeenCalledWith('Tu verras moins de contenu comme ça.');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('n’expose pas « Voir moins » sur Discover quand l’utilisateur n’est pas connecté', () => {
    const shelf: DiscoverShelf = {
      kind: 'out_of_bubble',
      id: 'oob-anon',
      title: 'Hors de votre bulle',
      articles: [SAMPLE_ARTICLE],
    };

    render(<ShelfRenderer shelf={shelf} isAuthenticated={false} />);

    expect(screen.getByTestId('article-card-art-1')).toBeTruthy();
    expect(screen.queryByTestId('hide-article-art-1')).toBeNull();
  });
});

describe('SearchOmnibar', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    mockSearchAllAction.mockResolvedValue({
      ok: true,
      data: { users: [], articles: [], thoughts: [], nextCursor: null, articlesNextCursor: null },
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    cleanup();
  });

  it('ne soumet pas la recherche lors de la saisie avant Entrée, et soumet sur Entrée', async () => {
    const onSubmitQuery = vi.fn();
    render(<SearchOmnibar activeQuery="" onSubmitQuery={onSubmitQuery} />);

    const input = screen.getByPlaceholderText(
      'Rechercher une pensée, un profil ou une thématique...'
    );
    fireEvent.change(input, { target: { value: 'climat' } });

    expect(onSubmitQuery).not.toHaveBeenCalled();

    // Avance le debounce de 250ms pour vérifier l'autocomplétion sans soumission
    await act(async () => {
      vi.advanceTimersByTime(300);
    });
    expect(mockSearchAllAction).toHaveBeenCalledWith(
      expect.objectContaining({ query: 'climat', limit: 3 })
    );
    expect(onSubmitQuery).not.toHaveBeenCalled();

    // Soumission sur Entrée (via form submit)
    fireEvent.submit(input.closest('form')!);
    expect(onSubmitQuery).toHaveBeenCalledTimes(1);
    expect(onSubmitQuery).toHaveBeenCalledWith('climat');
  });
});

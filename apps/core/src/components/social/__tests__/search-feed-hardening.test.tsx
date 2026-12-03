// @vitest-environment jsdom
// =====================================================================
// L20c5 — flux et recherche : garanties écrites AVANT correctif
// =====================================================================
// 1. Un résultat d'article daté d'une valeur illisible ne doit pas casser
//    l'ouverture (même classe que F273 côté annotateur) : `toISOString()`
//    jette une RangeError, le clic ne fait alors plus rien.
// 2. L'état « aucun résultat » ne doit pas contredire la pagination : quand
//    la page courante est vide mais qu'un curseur reste, le serveur en a
//    d'autres (le composant affiche déjà « Parcourir tous les articles »).
// 3. Le compteur temps réel doit être annoncé (région `status`), pour qu'un
//    lecteur d'écran entende les nouvelles pensées.
//
// ⚠️ Cette suite visait l'ancien `SearchFeed`, devenu une coquille autour
//    de `DiscoverExperience`. Les garanties de date vivent maintenant dans
//    `mapSearchArticleToCard` / `toIsoOrUndefined`, et l'état vide dans
//    `SearchResultsView` : c'est là qu'on les vérifie.
// =====================================================================

import React from 'react';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

vi.mock('@lingui/core/macro', () => {
  const t = (strings: TemplateStringsArray | string, ...values: unknown[]) =>
    Array.isArray(strings)
      ? strings.reduce((res, str, i) => res + str + (values[i] ?? ''), '')
      : String(strings);
  return {
    t,
    // Le macro `plural` est transformé à la compilation ; le harnais reproduit
    // la seule chose qui compte pour l'assertion : la forme choisie et le nombre.
    plural: (count: number, forms: Record<string, string>) =>
      String(count === 1 ? forms.one : forms.other).replace('#', String(count)),
  };
});

vi.mock('@qoe/config/routes', () => ({
  routes: {
    feed: {
      profile: (handle: string) => `/u/${handle}`,
      thought: (handle: string, id: string) => `/u/${handle}/${id}`,
      article: (owner: string, slug: string) => `/u/${owner}/a/${slug}`,
    },
  },
  getArticleUrl: (input: { slug: string }) => `/a/${input.slug}`,
}));

// Ces modules tirent `@qoe/config` (index) et les server actions ; on ne teste
// ici que la fonction pure de mise en carte, pas la chaîne d'ouverture.
vi.mock('@qoe/sdk/actions/feed', () => ({
  toggleBookmarkArticleHomeAction: vi.fn(),
  toggleLikePostAction: vi.fn(),
  toggleRepostPostAction: vi.fn(),
}));

vi.mock('@qoe/ui/toast', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

vi.mock('@/components/article-overlay/ArticleOverlayProvider', () => ({
  useArticleOverlay: () => ({ openArticle: vi.fn() }),
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

import { RealtimeFeedPill } from '../../feed/RealtimeFeedPill';
import { hasResultsForTab, toIsoOrUndefined } from '../search-results';
import { mapSearchArticleToCard } from '@/features/discover/useDiscoverArticleActions';

// Ancrage indépendant du cwd : `pnpm test:coverage` tourne depuis la racine du
// monorepo et `turbo run test` depuis `apps/core` — `CORE_DIR` ne pointe
// donc pas toujours sur l'app. La racine est déduite du fichier de test.
const CORE_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');

type SearchHit = Parameters<typeof mapSearchArticleToCard>[0];

function hit(overrides: Record<string, unknown> = {}): SearchHit {
  return {
    id: 'a1',
    title: 'Article',
    slug: 'article',
    content: '',
    published: true,
    isPremium: false,
    readingTime: 3,
    createdAt: '2026-01-02T03:04:05.000Z',
    authorId: 'u1',
    ...overrides,
  } as unknown as SearchHit;
}

describe('recherche — date illisible d’un résultat', () => {
  it('ne jette pas sur une valeur illisible et laisse la carte ouvrable', () => {
    expect(() => toIsoOrUndefined('pas-une-date')).not.toThrow();
    expect(toIsoOrUndefined('pas-une-date')).toBeUndefined();
  });

  it('transmet une date lisible au format ISO', () => {
    expect(mapSearchArticleToCard(hit()).createdAt).toBe('2026-01-02T03:04:05.000Z');
  });

  it('remplace une date illisible par une date valide, jamais par une exception', () => {
    const card = mapSearchArticleToCard(hit({ createdAt: 'pas-une-date' }));

    expect(Number.isNaN(new Date(card.createdAt).getTime())).toBe(false);
  });

  it('interdit la réapparition de la conversion directe (garde de source)', () => {
    const source = readFileSync(
      resolve(CORE_DIR, 'src/features/discover/useDiscoverArticleActions.ts'),
      'utf8'
    );

    expect(source).not.toMatch(/new Date\(hit\.createdAt\)\.toISOString\(\)/);
    expect(source).toContain('toIsoOrUndefined');
  });
});

describe('recherche — état « aucun résultat » par onglet', () => {
  const counts = { thoughts: 0, users: 0, articles: 0, semantic: 0 };

  it('ne conclut pas « aucun résultat » sur la somme des autres onglets', () => {
    expect(hasResultsForTab('articles', { ...counts, thoughts: 4, users: 2 })).toBe(false);
    expect(hasResultsForTab('all', { ...counts, thoughts: 4, users: 2 })).toBe(true);
  });

  it('décide onglet par onglet', () => {
    expect(hasResultsForTab('users', { ...counts, users: 1 })).toBe(true);
    expect(hasResultsForTab('thoughts', { ...counts, users: 1 })).toBe(false);
    expect(hasResultsForTab('semantic', { ...counts, semantic: 1 })).toBe(true);
  });

  it('garde la pagination prioritaire sur l’état vide (garde de source)', () => {
    const source = readFileSync(
      resolve(CORE_DIR, 'src/features/discover/SearchResultsView.tsx'),
      'utf8'
    );

    expect(source).toMatch(/!hasResultsForTab\(activeTab, counts\)/);
    expect(source).toMatch(/activeTab === 'articles' && infiniteArticles\.hasNextPage/);
    expect(source).toMatch(/activeTab === 'thoughts' && infiniteThoughts\.hasNextPage/);
  });

  it('passe l’état vide et la pagination par `t` (garde de source)', () => {
    const source = readFileSync(
      resolve(CORE_DIR, 'src/features/discover/SearchResultsView.tsx'),
      'utf8'
    );

    for (const label of [
      'Aucun résultat trouvé pour',
      'Parcourir tous les articles',
      'Charger plus d',
    ]) {
      expect(source).toContain('t`' + label);
    }
  });
});

describe('RealtimeFeedPill — annonce du compteur', () => {
  it('annonce le nombre de nouvelles pensées dans une région `status`', () => {
    render(<RealtimeFeedPill unreadCount={3} onFlush={vi.fn()} />);

    const status = screen.getByRole('status');
    expect(status.textContent).toContain('3');
    expect(status.textContent).toContain('nouvelles pensées');
  });

  it('accorde au singulier et ne rend rien à zéro', () => {
    render(<RealtimeFeedPill unreadCount={1} onFlush={vi.fn()} />);
    expect(screen.getByRole('status').textContent).toContain('1 nouvelle pensée');

    cleanup();
    const { container } = render(<RealtimeFeedPill unreadCount={0} onFlush={vi.fn()} />);
    expect(container.textContent).toBe('');
  });

  it('déclenche `onFlush` au clic', () => {
    const onFlush = vi.fn();
    render(<RealtimeFeedPill unreadCount={2} onFlush={onFlush} />);

    fireEvent.click(screen.getByRole('button'));
    expect(onFlush).toHaveBeenCalledTimes(1);
  });
});

describe('RealtimeFeedPill — i18n du pluriel', () => {
  it('choisit la forme au singulier pour 1 et au pluriel au-delà', () => {
    render(<RealtimeFeedPill unreadCount={1} onFlush={vi.fn()} />);
    expect(screen.getByRole('status').textContent).toContain('1 nouvelle pensée');

    cleanup();

    render(<RealtimeFeedPill unreadCount={3} onFlush={vi.fn()} />);
    expect(screen.getByRole('status').textContent).toContain('3 nouvelles pensées');
  });
});

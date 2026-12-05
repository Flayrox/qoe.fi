// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { render } from '@testing-library/react';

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

import { getArticleUrl } from '@qoe/config';
import { ArticleCard } from '../ArticleCard';
import { QuotedArticleCard } from '../social/QuotedArticleCard';
import { AuthModalProvider } from '../auth/AuthModalContext';

const article = {
  id: 'art-absolute-1',
  title: 'Cible absolue',
  content: '<p>Contenu</p>',
  slug: 'mon-article',
  published: true,
  readingTime: 3,
  isPremium: false,
  category: null,
  createdAt: '2026-12-05T10:00:00.000Z',
  author: {
    id: 'author-absolute-1',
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

describe('Cartes d’article — cible identique au SSR et à l’hydratation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // `getArticleUrl` ne connaît l'hôte que côté client (window.location.host).
  // Sans `absolute: true`, le serveur rend `/alice/a/…` et le client
  // `http://localhost:…/alice/a/…` : mismatch d'hydratation (F897).
  it('ArticleCard demande une URL absolue', () => {
    render(
      <AuthModalProvider isAuthenticated={false}>
        <ArticleCard article={article as never} />
      </AuthModalProvider>
    );

    // La carte enrichit l'article (ombres follow/signet) : on ancre l'identité.
    expect(getArticleUrl).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'art-absolute-1', slug: 'mon-article' }),
      { preferTenant: true, absolute: true }
    );
  });

  it('QuotedArticleCard demande une URL absolue', () => {
    const quoted = {
      id: 'art-absolute-2',
      title: 'Citation',
      slug: 'citation',
      author: { name: 'Alice', username: 'alice' },
    };

    render(<QuotedArticleCard article={quoted} />);

    expect(getArticleUrl).toHaveBeenCalledWith(quoted, {
      preferTenant: true,
      absolute: true,
    });
  });
});

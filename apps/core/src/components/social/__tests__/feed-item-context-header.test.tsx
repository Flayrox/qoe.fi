import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
    className?: string;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

import { FeedItemContextHeader, type FeedContextActor } from '../FeedItemContextHeader';

const alice: FeedContextActor = {
  id: 'u_alice',
  name: 'Alice Martin',
  username: 'alice',
  logoUrl: null,
};

const bob: FeedContextActor = {
  id: 'u_bob',
  name: 'Bob Dupont',
  username: 'bob',
  logoUrl: 'https://example.com/bob.jpg',
  isFollowing: true,
};

const clara: FeedContextActor = {
  id: 'u_clara',
  name: 'Clara',
  username: 'clara',
  logoUrl: null,
};

const dave: FeedContextActor = {
  id: 'u_dave',
  name: 'Dave',
  username: 'dave',
  logoUrl: null,
};

describe('FeedItemContextHeader', () => {
  it('ne rend rien sans signal de repost, why ou discovery', () => {
    expect(renderToStaticMarkup(<FeedItemContextHeader />)).toBe('');
    expect(
      renderToStaticMarkup(
        <FeedItemContextHeader
          reason={{
            type: 'pin',
            by: {
              id: 'u_alice',
              name: 'Alice',
              username: 'alice',
              logoUrl: null,
              isCertified: false,
            },
            at: '2026-12-01T10:00:00Z',
          }}
        />
      )
    ).toBe('');
  });

  it('affiche reasonRepost avec AvatarStack (xs), nom et lien profil', () => {
    const html = renderToStaticMarkup(
      <FeedItemContextHeader reasonRepost={{ by: alice, at: '2026-12-01T10:00:00Z' }} />
    );
    expect(html).toContain('data-feed-context-header');
    expect(html).toContain('data-feed-repost-context');
    expect(html).toContain('Alice Martin');
    expect(html).toContain('a repartagé');
    expect(html).toContain('size-6');
    expect(html).toContain('-space-x-2');
    expect(html).toContain('href="/alice"');
  });

  it('nomme un acteur sans nom ni handle sans afficher d’id', () => {
    const html = renderToStaticMarkup(
      <FeedItemContextHeader reasonRepost={{ by: { id: 'u_9f3c2a1b', logoUrl: null } }} />
    );
    expect(html).toContain('Utilisateur');
    expect(html).not.toContain('9f3c2a1b');
  });

  it('ne fabrique pas de lien de profil à partir de l’id', () => {
    const sansHandle: FeedContextActor = {
      id: 'u_9f3c2a1b',
      name: 'Sans Handle',
      logoUrl: null,
    };
    const html = renderToStaticMarkup(<FeedItemContextHeader reasonRepost={{ by: sansHandle }} />);
    expect(html).toContain('Sans Handle');
    expect(html).not.toContain('href="/9f3c2a1b"');
  });

  it('affiche reason (repost / article_repost) et distingue un compte suivi ou soi-même', () => {
    const reasonHtml = renderToStaticMarkup(
      <FeedItemContextHeader
        reason={{
          type: 'article_repost',
          by: {
            id: bob.id,
            name: bob.name ?? null,
            username: bob.username ?? null,
            logoUrl: bob.logoUrl ?? null,
            isCertified: false,
          },
          at: '2026-12-01T10:00:00Z',
        }}
      />
    );
    expect(reasonHtml).toContain('Bob Dupont');
    expect(reasonHtml).toContain('a repartagé');

    const followedHtml = renderToStaticMarkup(
      <FeedItemContextHeader reasonRepost={{ by: bob, at: '2026-12-01T10:00:00Z' }} />
    );
    expect(followedHtml).toContain('Bob Dupont');
    expect(followedHtml).toContain('que vous suivez a repartagé');

    const selfHtml = renderToStaticMarkup(
      <FeedItemContextHeader reasonRepost={{ by: alice }} currentUserId="u_alice" />
    );
    expect(selfHtml).toContain('Vous avez repartagé');
  });

  it('affiche repostedBy multiple avec AvatarStack dédupliqué (max 3 avatars)', () => {
    const html = renderToStaticMarkup(
      <FeedItemContextHeader repostedBy={[alice, bob, alice, clara, dave]} />
    );
    expect(html).toContain('Alice Martin');
    expect(html).toContain('et 3 autres ont repartagé');
    // 3 avatars max dans AvatarStack (Alice, Bob, Clara) — Dave ne doit pas avoir d'avatar
    expect(html).not.toContain('alt="Dave"');
  });

  it('affiche why et fallback isDiscovery avec icône Sparkles', () => {
    const whyHtml = renderToStaticMarkup(
      <FeedItemContextHeader why="Proche de vos lectures sur l'économie" />
    );
    expect(whyHtml).toContain('data-feed-why-context');
    expect(whyHtml).toContain('Proche de vos lectures sur l&#x27;économie');

    const discoveryHtml = renderToStaticMarkup(<FeedItemContextHeader isDiscovery />);
    expect(discoveryHtml).toContain('data-feed-why-context');
    expect(discoveryHtml).toContain('Découverte hors de votre bulle');
  });

  it('combine repostedBy et why dans le même bandeau', () => {
    const html = renderToStaticMarkup(
      <FeedItemContextHeader repostedBy={[alice, bob]} why="Populaire dans votre réseau" />
    );
    expect(html).toContain('data-feed-repost-context');
    expect(html).toContain('data-feed-why-context');
    expect(html).toContain('et 1 autre ont repartagé');
    expect(html).toContain('Populaire dans votre réseau');
  });
});

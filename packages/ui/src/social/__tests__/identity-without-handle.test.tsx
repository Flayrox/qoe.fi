import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { KnownLikers } from '../KnownLikers';
import { ProfileHoverCard } from '../ProfileHoverCard';
import { QuotedThoughtCard, type QuotedThoughtData } from '../QuotedThoughtCard';
import { ThoughtHeader } from '../ThoughtHeader';

// Un compte legacy sans username ni sous-domaine : l'UUID ne doit jamais
// devenir un handle, un lien ou une route.
const AUTHOR = {
  id: '9f3c2a1b-4d2e-4a1f-9c3d-000000000000',
  name: 'Sans Handle',
  username: null,
  subdomain: null,
  logoUrl: null,
};

const GHOST: QuotedThoughtData = {
  id: 'thought-ghost',
  content: 'Une pensée sans auteur public.',
  author: AUTHOR,
};

describe('identité sans handle public', () => {
  it('n’expose ni bouton ni fragment d’id dans une citation', () => {
    const html = renderToStaticMarkup(<QuotedThoughtCard post={GHOST} />);

    expect(html).toContain('Sans Handle');
    expect(html).not.toContain('role="button"');
    expect(html).not.toContain('tabindex="0"');
    expect(html).not.toContain('9f3c2a1b');
  });

  it('ouvre par id via l’overlay sans inventer de handle', () => {
    const onOpenPost = vi.fn();
    const { getByRole } = render(<QuotedThoughtCard post={GHOST} onOpenPost={onOpenPost} />);

    fireEvent.click(getByRole('button'));

    expect(onOpenPost).toHaveBeenCalledWith('thought-ghost', undefined);
  });

  it('affiche le nom du liker au lieu d’un id tronqué', () => {
    const html = renderToStaticMarkup(
      <KnownLikers likers={[{ id: AUTHOR.id, name: AUTHOR.name }]} totalCount={1} variant="card" />
    );

    expect(html).toContain('Sans Handle');
    expect(html).not.toContain('9f3c2a1b');
  });

  it('rend l’identité sans déclencheur de profil quand le handle manque', () => {
    const html = renderToStaticMarkup(
      <ProfileHoverCard user={AUTHOR}>
        <span>Sans Handle</span>
      </ProfileHoverCard>
    );

    expect(html).toContain('Sans Handle');
    expect(html).not.toContain('9f3c2a1b');
    expect(html).not.toContain('data-profile-hover-trigger');
  });

  it('ne lie pas le header d’une pensée sans handle', () => {
    const html = renderToStaticMarkup(
      <ThoughtHeader
        author={{ id: AUTHOR.id, name: AUTHOR.name, username: null, subdomain: null }}
      />
    );

    expect(html).toContain('Sans Handle');
    expect(html).not.toContain('9f3c2a1b');
  });
});

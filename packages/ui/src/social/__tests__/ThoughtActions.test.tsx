// @vitest-environment jsdom
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

// Le macro est compilé en production : le stub doit interpoler, sinon un nom
// accessible composé (« Aimer, 12 mentions j'aime ») perdrait son compteur.
vi.mock('@lingui/core/macro', () => ({
  t: (strings: unknown, ...values: unknown[]) =>
    Array.isArray(strings)
      ? strings.reduce(
          (acc: string, part: string, index: number) =>
            acc + part + (values[index] !== undefined ? String(values[index]) : ''),
          ''
        )
      : String(strings || ''),
}));

import { ThoughtActions } from '../ThoughtActions';

describe('ThoughtActions', () => {
  it('expose l’état du like et conserve l’icône lg de 18 px', () => {
    render(
      <ThoughtActions
        post={{ id: 'p1', liked: true, likesCount: 2, repliesCount: 1, repostsCount: 0 }}
        variant="lg"
      />
    );

    // Le compteur est visible : il fait partie du nom accessible (2.5.3).
    const like = screen.getByRole('button', { name: /Je n'aime plus, 2 mentions j'aime/ });
    expect(like.getAttribute('aria-pressed')).toBe('true');
    expect(like.querySelector('svg')?.getAttribute('class')).toContain('sm:w-[18px]');
  });
});

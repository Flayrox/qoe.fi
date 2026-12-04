// @vitest-environment jsdom
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('@lingui/core/macro', () => ({
  t: (str: unknown) => (Array.isArray(str) ? str[0] : String(str || '')),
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

    const like = screen.getByRole('button', { name: "Je n'aime plus" });
    expect(like.getAttribute('aria-pressed')).toBe('true');
    expect(like.querySelector('svg')?.getAttribute('class')).toContain('sm:w-[18px]');
  });
});

// @vitest-environment jsdom
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

/**
 * Le macro Lingui est compilé en production ; en test il doit interpoler,
 * sinon le compteur disparaîtrait du nom et le test ne prouverait rien.
 */
vi.mock('@lingui/core/macro', () => ({
  t: (strings: unknown, ...values: unknown[]) =>
    Array.isArray(strings)
      ? strings.reduce(
          (acc: string, part: string, index: number) =>
            acc + part + (values[index] !== undefined ? String(values[index]) : ''),
          ''
        )
      : String(strings ?? ''),
}));

import { ThoughtActions } from '../ThoughtActions';
import { RepostPopover } from '../RepostPopover';

/**
 * WCAG 2.5.3 (« Label in Name ») : quand un compteur est visible, il doit
 * figurer dans le nom accessible. Un lecteur d'écran qui n'entend que
 * « Aimer » ne connaît pas le nombre de mentions ; un utilisateur de la
 * commande vocale qui dit « clique 12 » n'atteint pas la cible.
 */
describe('Actions sociales — le compteur visible est dans le nom accessible', () => {
  it('ThoughtActions nomme les mentions et les réponses', () => {
    render(<ThoughtActions post={{ id: 'p-count', likesCount: 12, repliesCount: 3 }} />);

    const like = screen.getByRole('button', { name: "J'aime, 12 mentions j'aime" });
    const reply = screen.getByRole('button', { name: 'Répondre, 3 réponses' });

    expect(like.textContent).toContain('12');
    expect(reply.textContent).toContain('3');
  });

  it('ThoughtActions garde le zéro visible dans le nom', () => {
    render(<ThoughtActions post={{ id: 'p-zero', likesCount: 0, repliesCount: 0 }} />);

    expect(screen.getByRole('button', { name: "J'aime, 0 mentions j'aime" })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Répondre, 0 réponses' })).toBeTruthy();
  });

  it('ThoughtActions passe au singulier', () => {
    render(<ThoughtActions post={{ id: 'p-one', liked: true, likesCount: 1, repliesCount: 1 }} />);

    expect(screen.getByRole('button', { name: "Je n'aime plus, 1 mention j'aime" })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Répondre, 1 réponse' })).toBeTruthy();
  });

  it('RepostPopover nomme le nombre de repartages affiché', () => {
    render(
      <RepostPopover
        reposted={false}
        repostsCount={2}
        targetType="thought"
        onRepost={() => {}}
        onQuote={() => {}}
      />
    );

    const repost = screen.getByRole('button', { name: 'Repartager, 2 repartages' });
    expect(repost.textContent).toContain('2');
  });

  it('RepostPopover n’annonce pas de compteur quand il n’en affiche pas', () => {
    render(
      <RepostPopover
        reposted={false}
        repostsCount={0}
        targetType="article"
        onRepost={() => {}}
        onQuote={() => {}}
      />
    );

    expect(screen.getByRole('button', { name: 'Repartager' })).toBeTruthy();
  });
});

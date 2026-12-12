// @vitest-environment jsdom
// =====================================================================
// 🧪 Espacement — un seul propriétaire, trois échelles
// =====================================================================
// La migration `size="auto"` avait laissé chaque écran recopier son
// `gap-*`/`px-*` depuis la densité. `spacing` rend cet axe au contrat.
// Ces tests tiennent les deux bouts : les constantes sont exactement la part
// d'espacement des échelles de densité (à la hauteur et à la typographie
// près — pas de dérive silencieuse), et la prop ne pose **que** l'espacement.
// =====================================================================

import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';

import {
  CONTROL_SPACING,
  FIELD_SIZES,
  FIELD_SPACING,
  SIZE_CLASSES,
  TEXTAREA_SPACING,
  type Size,
} from '../contract';
import { buttonClasses } from '../button/button';
import { Input, TEXTAREA_SIZES, Textarea } from '../input/input';

const SIZES: Size[] = ['xs', 'sm', 'md', 'lg'];

const tokens = (value: string) => value.split(/\s+/).filter(Boolean);

describe('spacing — les échelles du contrat', () => {
  it('sont exactement la part d’espacement des densités, ni plus ni moins', () => {
    // Égalité, pas inclusion : ajouter `px-5` à `SIZE_CLASSES` sans toucher
    // `CONTROL_SPACING` ferait diverger la prop de la densité sans bruit.
    const rest = (value: string, prefixes: string[]) =>
      tokens(value)
        .filter((token) => !prefixes.some((prefix) => token.startsWith(prefix)))
        .sort();

    for (const size of SIZES) {
      expect(rest(SIZE_CLASSES[size], ['h-control-', 'type-control-'])).toEqual(
        tokens(CONTROL_SPACING[size]).sort()
      );
      expect(rest(FIELD_SIZES[size], ['h-control-', 'type-control-'])).toEqual(
        tokens(FIELD_SPACING[size]).sort()
      );
      expect(rest(TEXTAREA_SIZES[size], ['type-control-'])).toEqual(
        tokens(TEXTAREA_SPACING[size]).sort()
      );
    }
  });

  it('ne portent que du padding et de la gouttière', () => {
    for (const size of SIZES) {
      for (const token of tokens(
        [CONTROL_SPACING[size], FIELD_SPACING[size], TEXTAREA_SPACING[size]].join(' ')
      )) {
        expect(token).toMatch(/^(gap|px|py)-/);
      }
    }
  });
});

describe('spacing — la prop', () => {
  it('donne le padding et la gouttière d’une densité sans sa hauteur', () => {
    const classes = buttonClasses({ size: 'auto', spacing: 'sm' });

    expect(classes).toContain('px-2.5');
    expect(classes).toContain('gap-1.5');
    expect(classes).not.toContain('h-control');
    expect(classes).not.toContain('whitespace-nowrap');
  });

  it('remplace l’espacement de la densité quand les deux sont données', () => {
    const classes = buttonClasses({ size: 'md', spacing: 'sm' });

    expect(classes).toContain('h-control-md');
    expect(classes).toContain('px-2.5');
    expect(classes).not.toContain('px-3');
  });

  it('laisse une action texte sans padding, même avec spacing', () => {
    // `link` vit dans une phrase : elle hérite de la typographie et de la
    // cible de son parent. La prop est ignorée, et le dit ici.
    const classes = buttonClasses({ variant: 'link', spacing: 'md' });

    expect(classes).not.toContain('px-3');
    expect(classes).not.toContain('gap-1.5');
  });

  it('une raison vide ne pose rien : l’absence de padding est une décision, pas un oubli', () => {
    for (const spacing of ['flush', 'inset', 'free'] as const) {
      const classes = buttonClasses({ size: 'auto', spacing });

      expect(classes).not.toContain('px-');
      expect(classes).not.toContain('gap-');
      expect(classes).not.toContain('h-control');
    }
  });

  it('rend un champ et une zone de texte avec l’espacement demandé', () => {
    const { rerender } = render(<Input placeholder="Nom" size="auto" spacing="md" />);
    const input = screen.getByPlaceholderText('Nom');
    expect(input.className).toContain('px-3');
    expect(input.className).not.toContain('h-control-md');

    rerender(<Textarea placeholder="Note" size="auto" spacing="sm" />);
    const textarea = screen.getByPlaceholderText('Note');
    expect(textarea.className).toContain('px-2.5');
    expect(textarea.className).toContain('py-1.5');
  });
});

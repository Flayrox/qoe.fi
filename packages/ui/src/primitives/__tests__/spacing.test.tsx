// @vitest-environment jsdom
// =====================================================================
// 🧪 Espacement — un seul propriétaire, trois échelles
// =====================================================================
// La migration `size="auto"` avait laissé chaque écran recopier son
// `gap-*`/`px-*` depuis la densité. `spacing` rend cet axe au contrat.
// Ces tests tiennent les deux bouts : les constantes restent exactement
// contenues dans les échelles de densité (pas de dérive silencieuse), et
// la prop ne pose **que** l'espacement — ni hauteur, ni typographie.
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
const contains = (whole: string, part: string) =>
  tokens(part).every((token) => tokens(whole).includes(token));

describe('spacing — les échelles du contrat', () => {
  it('sont exactement la part d’espacement des densités', () => {
    for (const size of SIZES) {
      expect(contains(SIZE_CLASSES[size], CONTROL_SPACING[size])).toBe(true);
      expect(contains(FIELD_SIZES[size], FIELD_SPACING[size])).toBe(true);
      expect(contains(TEXTAREA_SIZES[size], TEXTAREA_SPACING[size])).toBe(true);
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

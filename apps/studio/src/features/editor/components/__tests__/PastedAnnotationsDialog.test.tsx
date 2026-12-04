// @vitest-environment jsdom
// =====================================================================
// 🧪 PastedAnnotationsDialog — revue groupée des annotations collées
// =====================================================================

import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

vi.mock('@lingui/core/macro', () => ({
  t: (strings: TemplateStringsArray | string, ...values: unknown[]) => {
    if (Array.isArray(strings)) {
      return strings.reduce(
        (res, str, i) => res + str + (values[i] !== undefined ? values[i] : ''),
        ''
      );
    }
    return String(strings || '');
  },
}));

import { PastedAnnotationsDialog } from '../PastedAnnotationsDialog';
import type { DetectedPastedAnnotation } from '../../lib/pasted-annotations';

const matches: DetectedPastedAnnotation[] = [
  {
    id: '10-40',
    from: 10,
    to: 40,
    targetFrom: 12,
    targetTo: 28,
    targetText: 'la ville respire',
    noteText: 'Métaphore filée',
    syntax: 'highlight',
    contextBefore: 'Dans ce passage, ',
    contextAfter: ' revient trois fois.',
  },
  {
    id: '50-80',
    from: 50,
    to: 80,
    targetFrom: 52,
    targetTo: 62,
    targetText: 'second mot',
    noteText: 'Précision utile',
    syntax: 'wiki',
    contextBefore: 'Et ',
    contextAfter: ' ici.',
  },
];

afterEach(() => {
  cleanup();
});

describe('PastedAnnotationsDialog', () => {
  it('ne rend rien quand il est fermé ou sans correspondances', () => {
    render(
      <PastedAnnotationsDialog
        open={false}
        matches={matches}
        onApplySelected={vi.fn()}
        onDismissAll={vi.fn()}
      />
    );
    expect(screen.queryByText(/Convertir les annotations/i)).toBeNull();
    cleanup();

    render(
      <PastedAnnotationsDialog
        open={true}
        matches={[]}
        onApplySelected={vi.fn()}
        onDismissAll={vi.fn()}
      />
    );
    expect(screen.queryByText(/Convertir les annotations/i)).toBeNull();
  });

  it('affiche toutes les annotations détectées avec leur contexte et permet de décocher / éditer', () => {
    const onApplySelected = vi.fn();
    render(
      <PastedAnnotationsDialog
        open={true}
        matches={matches}
        onApplySelected={onApplySelected}
        onDismissAll={vi.fn()}
      />
    );

    expect(screen.getByText('2 annotations détectées')).toBeDefined();
    expect(screen.getByText('la ville respire')).toBeDefined();
    expect(screen.getByText('second mot')).toBeDefined();

    // Décocher la seconde annotation
    const secondCheckbox = screen.getByLabelText(/Inclure l'annotation « second mot »/i);
    fireEvent.click(secondCheckbox);

    // Éditer la note de la première annotation
    const firstTextarea = screen.getAllByLabelText(/Note officielle/i)[0] as HTMLTextAreaElement;
    fireEvent.change(firstTextarea, { target: { value: '  Métaphore du souffle  ' } });

    fireEvent.click(screen.getByRole('button', { name: /^Appliquer$/ }));

    expect(onApplySelected).toHaveBeenCalledTimes(1);
    expect(onApplySelected).toHaveBeenCalledWith([
      {
        match: matches[0],
        note: 'Métaphore du souffle',
      },
    ]);
  });

  it('retombe sur la note d’origine si le champ est vidé et permet d’ignorer tout', () => {
    const onApplySelected = vi.fn();
    const onDismissAll = vi.fn();
    render(
      <PastedAnnotationsDialog
        open={true}
        matches={[matches[0]]}
        onApplySelected={onApplySelected}
        onDismissAll={onDismissAll}
      />
    );

    const textarea = screen.getByLabelText(/Note officielle/i);
    fireEvent.change(textarea, { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: /^Appliquer$/ }));

    expect(onApplySelected).toHaveBeenCalledWith([{ match: matches[0], note: 'Métaphore filée' }]);

    fireEvent.click(screen.getByRole('button', { name: /Ignorer tout/i }));
    expect(onDismissAll).toHaveBeenCalledTimes(1);
  });
});

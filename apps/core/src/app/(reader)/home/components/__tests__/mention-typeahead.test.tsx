// @vitest-environment jsdom
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MentionTypeahead } from '../composer/MentionTypeahead';
import { mentionListId, mentionOptionId } from '../composer/mention-keyboard';
import type { MentionSuggestion } from '../composer/types';

const LIST = mentionListId('node-1');

const suggestions = [
  { id: 'bob', name: 'Bob', username: 'bob', _type: 'profile' },
  { id: 'carol', name: 'Carol', username: 'carol', _type: 'profile' },
  { id: 'dave', name: 'Dave', username: 'dave', _type: 'profile' },
] as MentionSuggestion[];

describe('MentionTypeahead', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('expose une listbox dont l’option active est annoncée', () => {
    render(
      <MentionTypeahead id={LIST} suggestions={suggestions} selectedIndex={1} onSelect={vi.fn()} />
    );

    expect(screen.getByRole('listbox', { name: 'Suggestions de mention' })).toBeTruthy();
    const options = screen.getAllByRole('option');
    expect(options).toHaveLength(3);
    expect(options[1].getAttribute('aria-selected')).toBe('true');
    expect(options[0].getAttribute('aria-selected')).toBe('false');
    expect(options[1].id).toBe(mentionOptionId(LIST, 1));
  });

  it('garde l’option active visible quand la sélection bouge', () => {
    const { rerender } = render(
      <MentionTypeahead id={LIST} suggestions={suggestions} selectedIndex={0} onSelect={vi.fn()} />
    );

    rerender(
      <MentionTypeahead id={LIST} suggestions={suggestions} selectedIndex={2} onSelect={vi.fn()} />
    );

    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
  });

  it('ne rend rien pour une liste vide', () => {
    render(<MentionTypeahead id={LIST} suggestions={[]} selectedIndex={0} onSelect={vi.fn()} />);

    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('sélectionne au clic sans quitter la liste', () => {
    const onSelect = vi.fn();
    render(
      <MentionTypeahead id={LIST} suggestions={suggestions} selectedIndex={0} onSelect={onSelect} />
    );

    fireEvent.click(screen.getAllByRole('option')[2]);
    expect(onSelect).toHaveBeenCalledWith(suggestions[2]);
  });
});

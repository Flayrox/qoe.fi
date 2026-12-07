// @vitest-environment jsdom
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@qoe/sdk/actions/feed', () => ({
  searchUsersAction: vi.fn(async (query: string) => ({
    ok: true,
    data: {
      users:
        query === 'zz'
          ? []
          : [
              { id: 'bob', name: 'Bob', username: 'bob', _type: 'profile' },
              { id: 'carol', name: 'Carol', username: 'carol', _type: 'profile' },
            ],
    },
  })),
}));

import { MentionTypeahead } from '../composer/MentionTypeahead';
import { mentionListId, mentionOptionId } from '../composer/mention-keyboard';
import { useThoughtTypeahead } from '../composer/useThoughtTypeahead';

const LIST = mentionListId('node-1');
// Référence stable : un `[]` inline relancerait l'effet de recherche à chaque
// rendu (l'effet dépend de `tagsList`), donc une boucle de rendu.
const TAGS: string[] = [];

function Harness() {
  const [text, setText] = React.useState('');
  const taRef = React.useRef<HTMLTextAreaElement | null>(null);
  const typeahead = useThoughtTypeahead({
    tagsList: TAGS,
    postText: text,
    onInsertText: (next) => setText(next),
  });

  const open = typeahead.mentionSuggestions.length > 0;

  return (
    <div>
      <textarea
        ref={taRef}
        aria-label="pensée"
        value={text}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? LIST : undefined}
        aria-activedescendant={
          open ? mentionOptionId(LIST, typeahead.mentionSelectedIndex) : undefined
        }
        onChange={(event) => {
          setText(event.target.value);
          typeahead.checkMentionTrigger(event.target.value, event.target.selectionStart);
        }}
        onKeyDown={(event) => {
          if (typeahead.handleKeyDown(event) && event.key === 'Escape') {
            taRef.current?.focus();
          }
        }}
      />
      <MentionTypeahead
        id={LIST}
        suggestions={typeahead.mentionSuggestions}
        selectedIndex={typeahead.mentionSelectedIndex}
        onSelect={typeahead.insertMention}
      />
    </div>
  );
}

async function typeMention(value: string) {
  const field = screen.getByRole('combobox');
  fireEvent.change(field, { target: { value, selectionStart: value.length } });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(200);
  });
  return field as HTMLTextAreaElement;
}

describe('Typeahead de mention — parcours clavier', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    Element.prototype.scrollIntoView = vi.fn();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('tape le trigger, navigue aux flèches puis insère la mention active', async () => {
    render(<Harness />);
    const field = await typeMention('@a');

    expect(screen.getByRole('listbox')).toBeTruthy();
    expect(screen.getAllByRole('option')).toHaveLength(2);

    // Comme dans le navigateur : le champ porte le focus pendant la frappe.
    field.focus();
    fireEvent.keyDown(field, { key: 'ArrowDown' });
    const options = screen.getAllByRole('option');
    expect(options[1].getAttribute('aria-selected')).toBe('true');
    expect(field.getAttribute('aria-activedescendant')).toBe(mentionOptionId(LIST, 1));
    // Le focus ne quitte jamais le champ.
    expect(document.activeElement).toBe(field);

    fireEvent.keyDown(field, { key: 'Enter' });

    expect(screen.queryByRole('listbox')).toBeNull();
    expect(field.value).toBe('@carol ');
    expect(field.getAttribute('aria-expanded')).toBe('false');
  });

  it('boucle d’une extrémité à l’autre', async () => {
    render(<Harness />);
    const field = await typeMention('@a');

    fireEvent.keyDown(field, { key: 'ArrowUp' });
    expect(screen.getAllByRole('option')[1].getAttribute('aria-selected')).toBe('true');

    fireEvent.keyDown(field, { key: 'ArrowDown' });
    expect(screen.getAllByRole('option')[0].getAttribute('aria-selected')).toBe('true');
  });

  it('Échap ferme la liste, garde le texte et laisse le focus au champ', async () => {
    render(<Harness />);
    const field = await typeMention('@a');
    field.focus();

    fireEvent.keyDown(field, { key: 'Escape' });

    expect(screen.queryByRole('listbox')).toBeNull();
    expect(field.value).toBe('@a');
    expect(document.activeElement).toBe(field);
  });

  it('reste silencieux quand la recherche ne rend aucun résultat', async () => {
    render(<Harness />);
    const field = await typeMention('@zz');

    expect(screen.queryByRole('listbox')).toBeNull();
    expect(field.getAttribute('aria-expanded')).toBe('false');

    // Les flèches rendent la main au champ : pas de sélection fantôme.
    fireEvent.keyDown(field, { key: 'ArrowDown' });
    expect(screen.queryByRole('listbox')).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';

import { mentionKeyAction, mentionListId, mentionOptionId } from '../composer/mention-keyboard';

describe('mentionKeyAction', () => {
  it('mappe les flèches, Entrée/Tab et Échap quand la liste est ouverte', () => {
    expect(mentionKeyAction('ArrowDown', 2)).toBe('next');
    expect(mentionKeyAction('ArrowUp', 2)).toBe('previous');
    expect(mentionKeyAction('Enter', 2)).toBe('select');
    expect(mentionKeyAction('Tab', 2)).toBe('select');
    expect(mentionKeyAction('Escape', 2)).toBe('dismiss');
  });

  it('rend la main au champ quand il n’y a aucune suggestion', () => {
    for (const key of ['ArrowDown', 'ArrowUp', 'Enter', 'Tab', 'Escape']) {
      expect(mentionKeyAction(key, 0)).toBeNull();
    }
  });

  it('ignore les touches qui ne pilotent pas la liste', () => {
    expect(mentionKeyAction('a', 3)).toBeNull();
    expect(mentionKeyAction('Backspace', 3)).toBeNull();
  });

  it('partage les identifiants entre le champ et les options', () => {
    const list = mentionListId('node-42');
    expect(list).toBe('mention-list-node-42');
    expect(mentionOptionId(list, 3)).toBe('mention-list-node-42-option-3');
  });
});

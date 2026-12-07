/**
 * Contrat clavier de la typeahead de mention, hors React.
 *
 * Le champ garde le focus pendant toute la navigation (`aria-activedescendant`) :
 * ces actions décrivent ce que la touche fait, pas quel élément la reçoit.
 * Les tests couvrent la table une fois, et le composer se contente de l'appliquer.
 */
export type MentionKeyAction = 'next' | 'previous' | 'select' | 'dismiss';

export function mentionKeyAction(key: string, suggestionCount: number): MentionKeyAction | null {
  // Liste vide : les flèches rendent la main au champ (déplacement du curseur,
  // historique du textarea), Échap aussi. Rien à piloter.
  if (suggestionCount <= 0) return null;

  switch (key) {
    case 'ArrowDown':
      return 'next';
    case 'ArrowUp':
      return 'previous';
    case 'Enter':
    case 'Tab':
      return 'select';
    case 'Escape':
      return 'dismiss';
    default:
      return null;
  }
}

/** Identifiants partagés par le champ (`aria-controls`) et la liste. */
export const mentionListId = (nodeId: string) => `mention-list-${nodeId}`;
export const mentionOptionId = (listId: string, index: number) => `${listId}-option-${index}`;

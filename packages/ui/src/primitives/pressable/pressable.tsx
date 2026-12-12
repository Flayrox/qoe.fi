'use client';

import React from 'react';

import { cn } from '@qoe/utils/cn';

import { FOCUS_RING } from '../contract';

/**
 * Surface cliquable qui n'est pas un bouton HTML.
 *
 * Une ligne de liste, une carte, une vignette : leur mise en page est un
 * `div` (grille, `flex`, `absolute`), et les transformer en `<button>`
 * changerait le rendu et internerait des boutons dans des boutons. Cette
 * primitive garde exactement le même élément — mêmes classes, même layout —
 * et ajoute ce qui manquait : rôle, arrêt de tabulation, activation par
 * Entrée/Espace et anneau de focus du contrat.
 *
 * `role` se règle sur la sémantique réelle : `switch`/`checkbox` pour une
 * rangée qui bascule un état (accompagné d'`aria-checked`), `button` sinon.
 * Sans `onClick`, elle redevient un simple conteneur (`presentation`, hors
 * tabulation) : on ne crée pas un bouton qui ne fait rien.
 */
export type PressableRole = 'button' | 'switch' | 'checkbox' | 'option' | 'tab';

export interface PressableProps extends Omit<
  React.HTMLAttributes<HTMLDivElement>,
  'onClick' | 'role'
> {
  /** Gestionnaire souris ; le clavier réutilise le même rappel (voir plus bas). */
  onClick?: React.MouseEventHandler<HTMLDivElement>;
  role?: PressableRole;
  disabled?: boolean;
}

export function Pressable({
  onClick,
  role = 'button',
  disabled = false,
  className,
  children,
  onKeyDown,
  ...rest
}: PressableProps) {
  // Un `onClick` fait la sémantique ; `disabled` la conserve mais retire le
  // clavier et le clic. Sans rappel, ce n'est qu'un conteneur visuel.
  const interactive = Boolean(onClick);
  const reachable = interactive && !disabled;

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    onKeyDown?.(event);
    if (event.defaultPrevented || !reachable) return;

    // Un contrôle enfant (bouton, lien) garde ses propres touches : sans ce
    // garde, Entrée sur un bouton interne déclencherait aussi la rangée.
    if (event.target !== event.currentTarget) return;

    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      // Un vrai clic plutôt qu'un événement clavier déguisé : le rappel reçoit
      // le `MouseEvent` que son type annonce, et le parcours passe par le même
      // chemin que la souris (un seul appel, aucun cast).
      event.currentTarget.click();
    }
  };

  return (
    <div
      {...rest}
      role={interactive ? role : 'presentation'}
      tabIndex={reachable ? 0 : -1}
      aria-disabled={disabled || undefined}
      onClick={disabled ? undefined : onClick}
      onKeyDown={handleKeyDown}
      className={cn(
        reachable && FOCUS_RING,
        reachable && 'cursor-pointer',
        disabled && 'pointer-events-none opacity-50',
        className
      )}
    >
      {children}
    </div>
  );
}

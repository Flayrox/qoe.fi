'use client';

import { useEffect } from 'react';

/**
 * Verrou de défilement du document, partagé par toutes les surcouches.
 *
 * Un compteur de références, pas une valeur sauvegardée : quand deux surfaces
 * sont ouvertes (fil de pensées + lecteur d'article, par exemple), fermer la
 * première ne doit pas relâcher la page sous la seconde. L'ancien code
 * recopiait `document.body.style.overflow` sur chaque site et le restaurait à
 * `''`, ce qui déverrouillait tout ce qui était encore ouvert.
 *
 * La classe vit sur `<html>` (voir `base.css`) : aucun style inline n'est
 * posé ni écrasé, donc rien à restaurer — le dernier démontage retire la
 * classe, et c'est tout.
 */
const LOCK_CLASS = 'qoe-scroll-locked';

let lockCount = 0;

export function useBodyScrollLock(locked = true): void {
  useEffect(() => {
    if (!locked) return undefined;

    const root = document.documentElement;
    lockCount += 1;
    root.classList.add(LOCK_CLASS);

    return () => {
      lockCount = Math.max(0, lockCount - 1);
      if (lockCount === 0) root.classList.remove(LOCK_CLASS);
    };
  }, [locked]);
}

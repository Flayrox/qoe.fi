'use client';

import React from 'react';
import { cn } from '@qoe/utils';

// =====================================================================
// 🧭 MainContentWrapper — le conteneur de page du lecteur
// =====================================================================
// Le lien d'évitement est rendu une seule fois dans le layout racine
// (`SkipLink`) et vise `<main id>` focalisable (`tabindex="-1"`) pour que
// le focus suive réellement le saut sur tous les navigateurs.
// =====================================================================

export const MAIN_CONTENT_ID = 'contenu-principal';

export function MainContentWrapper({ children }: { children: React.ReactNode }) {
  return (
    <div
      className={cn('min-h-screen transition-all duration-300 w-full pt-14 md:pt-0 md:pl-[256px]')}
    >
      <main id={MAIN_CONTENT_ID} tabIndex={-1} className="min-w-0 w-full min-h-screen outline-none">
        {children}
      </main>
    </div>
  );
}

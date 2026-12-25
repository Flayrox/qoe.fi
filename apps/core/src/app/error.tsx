'use client';

// =====================================================================
// 🚑 Frontière d'erreur du lecteur
// =====================================================================
// Pourquoi elle existe : une panne du backend Go remontait jusqu'à Next, qui
// affichait sa page d'erreur brute (et, en développement, une surcouche de
// pile d'appels). Deux conséquences fâcheuses :
//
//   • le visiteur ne distinguait pas « le service est tombé » de « je suis
//     déconnecté » — or le correctif F916 a justement établi qu'une panne ne
//     doit jamais être déguisée en déconnexion ;
//   • les erreurs de *layout* (le profil lecteur, les consentements) n'avaient
//     aucune frontière : Next remplaçait toute l'application, sans recours.
//
// `error.tsx` à la racine couvre les layouts imbriqués — c'est la seule
// frontière qui attrape `(reader)/layout.tsx`. Elle rend un état de panne
// explicite : ni interface d'invité, ni redirection vers /login.
// =====================================================================

import { useEffect } from 'react';
import Link from 'next/link';
import { t } from '@lingui/core/macro';
import { Button } from '@qoe/ui';

export default function ReaderError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  // La trace serveur existe déjà (journal Go + Next) ; côté client on garde
  // l'erreur observable dans la console pour le support, sans la rendre
  // visible dans l'interface.
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="min-h-screen flex flex-col items-center justify-center gap-6 bg-background px-6 py-16 text-center text-foreground">
      <div className="flex max-w-md flex-col items-center gap-3">
        <p className="type-size-xs uppercase tracking-wider text-muted-foreground">
          {t`Panne temporaire`}
        </p>
        <h1 className="type-size-md font-semibold">{t`Le service ne répond pas pour le moment`}</h1>
        <p className="type-size-sm text-muted-foreground">
          {t`Qoefi n'a pas pu joindre son backend. Vous êtes toujours connecté : rien n'a été perdu, réessayez dans un instant.`}
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-3">
        <Button onClick={reset}>{t`Réessayer`}</Button>
        <Link
          href="/home"
          className="type-size-sm rounded-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          {t`Retour à l'accueil`}
        </Link>
        <Link
          href="/support"
          className="type-size-sm rounded-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          {t`Signaler un problème`}
        </Link>
      </div>
    </main>
  );
}

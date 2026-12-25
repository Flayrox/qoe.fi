'use client';

// =====================================================================
// 🚑 Frontière d'erreur de la vitrine (apps/hi)
// =====================================================================
// Une panne du backend ne doit jamais laisser la page d'erreur brute de Next
// ni faire croire à une déconnexion : on explique, on propose de réessayer,
// on garde un chemin vers l'accueil et le support.
// =====================================================================

import { useEffect } from 'react';
import Link from 'next/link';
import { t } from '@lingui/core/macro';
import { Button } from '@qoe/ui';

export default function HiError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="flex min-h-[70vh] flex-col items-center justify-center gap-6 px-6 py-16 text-center text-foreground">
      <div className="flex max-w-md flex-col items-center gap-3">
        <p className="type-size-xs uppercase tracking-wider text-muted-foreground">
          {t`Panne temporaire`}
        </p>
        <h1 className="type-size-md font-semibold">{t`Le service ne répond pas pour le moment`}</h1>
        <p className="type-size-sm text-muted-foreground">
          {t`Qoefi n'a pas pu joindre son serveur. Rien n'est perdu : réessayez dans un instant ou signalez-nous le problème.`}
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-3">
        <Button onClick={reset}>{t`Réessayer`}</Button>
        <Link
          href="/"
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

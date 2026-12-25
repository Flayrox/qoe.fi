'use client';

// =====================================================================
// 🚑 Frontière d'erreur des publications (apps/tenants)
// =====================================================================
// Même contrat que le lecteur et la vitrine : un état de panne explicite,
// jamais une page blanche ni une invitation à se connecter.
// =====================================================================

import { useEffect } from 'react';
import Link from 'next/link';
import { t } from '@lingui/core/macro';
import { Button } from '@qoe/ui';

export default function TenantError({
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
          {t`La publication n'a pas pu joindre son serveur. Réessayez dans un instant ; rien n'a été perdu.`}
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

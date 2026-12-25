// =====================================================================
// 🩺 /statut — état public du service (vitrine)
// =====================================================================
// Page sobre, sans compte : elle sonde l'API au chargement et renvoie vers
// le support en cas de problème. Les incidents en cours sont annoncés par la
// bannière globale (type « alerte » ou « urgent ») sur toutes les pages.
// =====================================================================

import type { Metadata } from 'next';
import { t } from '@lingui/core/macro';
import { getLanguage } from '@qoe/i18n/server';
import { checkApiStatus, type ApiStatus } from '@/lib/service-status';

const landingUrl = (process.env.NEXT_PUBLIC_LANDING_URL || 'https://hi.qoe.fi').replace(/\/$/, '');

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const isFr = (await getLanguage()) !== 'en';
  const title = isFr ? 'État du service — qoefi' : 'Service status — qoefi';
  const description = isFr
    ? 'État public des services qoefi : disponibilité de l’API et informations en cas d’incident.'
    : 'Public status of qoefi services: API availability and information during incidents.';

  return {
    title,
    description,
    alternates: { canonical: `${landingUrl}/statut` },
    robots: { index: true, follow: true },
    openGraph: {
      type: 'website',
      title,
      description,
      url: `${landingUrl}/statut`,
      siteName: 'qoefi',
    },
    twitter: { card: 'summary', title, description },
  };
}

const STATUS_COPY: Record<
  ApiStatus,
  { label: () => string; description: () => string; badge: string; dot: string }
> = {
  operational: {
    label: () => t`Tous les services répondent`,
    description: () =>
      t`L’API et les pages publiques fonctionnent normalement. Aucun incident n’est en cours.`,
    badge: 'border-success/30 bg-success/10 text-success-text',
    dot: 'bg-success',
  },
  degraded: {
    label: () => t`Service dégradé`,
    description: () =>
      t`Une partie du service répond lentement ou incomplètement. Les pages publiques restent accessibles ; réessayez dans quelques instants.`,
    badge: 'border-highlight/40 bg-highlight/15 text-foreground',
    dot: 'bg-highlight',
  },
  unavailable: {
    label: () => t`Service momentanément indisponible`,
    description: () =>
      t`Qoefi n’a pas pu joindre son serveur à l’instant. Réessayez dans quelques minutes ; si le problème persiste, signalez-le au support.`,
    badge: 'border-destructive/30 bg-destructive/10 text-destructive-text',
    dot: 'bg-destructive',
  },
};

export default async function StatusPage() {
  const status = await checkApiStatus();
  const copy = STATUS_COPY[status];

  return (
    <main className="mx-auto w-full max-w-2xl px-6 py-16">
      <p className="type-size-xs font-semibold uppercase tracking-wider text-muted-foreground">
        {t`État du service`}
      </p>
      <h1 className="mt-2 text-3xl font-bold tracking-tight">{t`Disponibilité de qoefi`}</h1>
      <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
        {t`Cette page vérifie l’état de l’API au moment où vous l’ouvrez. Les incidents en cours sont aussi annoncés en haut des pages.`}
      </p>

      <section
        aria-live="polite"
        className="mt-8 flex items-start gap-3 rounded-2xl border border-border/60 bg-card p-5"
      >
        <span aria-hidden className={`mt-1.5 size-2.5 shrink-0 rounded-full ${copy.dot}`} />
        <div className="min-w-0">
          <p
            className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide ${copy.badge}`}
          >
            {copy.label()}
          </p>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{copy.description()}</p>
        </div>
      </section>

      <div className="mt-6 flex flex-wrap items-center gap-4 text-sm">
        <a
          href="/support"
          className="font-medium text-foreground underline underline-offset-4 hover:text-primary"
        >
          {t`Signaler un problème`}
        </a>
        <a
          href="/quoi-de-neuf"
          className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
        >
          {t`Quoi de neuf`}
        </a>
      </div>
    </main>
  );
}

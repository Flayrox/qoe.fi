// =====================================================================
// 📊 /ui/status — la grille de complétude
// =====================================================================
// 📖 Le tableau que le plan réclame : un trou se voit d'un coup d'œil.
//    Rendue en grille, pas en table native : le ratchet l'interdit dans les
//    apps, et une liste reste lisible au lecteur d'écran.
// =====================================================================

import type { Metadata } from 'next';
import Link from 'next/link';

import { t } from '@lingui/core/macro';

import { StatusBadge } from '@/components/ui-pack/StatusBadge';
import { pack, primitives } from '@/components/ui-pack/data';
import { formatBytes } from '@/components/ui-pack/types';

export const metadata: Metadata = {
  title: 'Pack UI — status',
  description: 'UI pack coverage: entries, real usage, accessibility, usage counts.',
};

const ROW = 'grid grid-cols-[minmax(0,1fr)_92px_48px_68px_48px_64px_72px] items-center gap-2';

function Mark({ ok, label }: { ok: boolean; label: string }) {
  return (
    <span className={ok ? 'text-foreground' : 'text-muted-foreground'}>
      <span aria-hidden>{ok ? '✔' : '—'}</span>
      <span className="sr-only">{label}</span>
    </span>
  );
}

export default function PackStatusPage() {
  const withExample = primitives.filter((entry) => entry.examples.length > 0).length;
  const withA11y = primitives.filter((entry) => Boolean(entry.a11y)).length;
  const totalJs = primitives.reduce((sum, entry) => sum + entry.weight.js, 0);

  return (
    <main className="mx-auto max-w-6xl px-6 py-12">
      <header className="mb-8 max-w-2xl">
        <p className="text-xs tracking-widest text-muted-foreground uppercase">{t`Couverture`}</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight">{t`Statut du pack`}</h1>
        <p className="mt-3 text-sm text-muted-foreground">
          {primitives.length} {t`fiches`} · {withExample} {t`avec un usage réel`} · {withA11y}{' '}
          {t`avec une note d'accessibilité`} · {formatBytes(totalJs)} {t`de JS mesuré`}
        </p>
        <p className="mt-2 text-sm text-muted-foreground">
          {t`À jour au commit`}{' '}
          <span className="font-mono">{pack.sourceCommit?.slice(0, 8) ?? '—'}</span>
        </p>
      </header>

      <div className="overflow-x-auto rounded-xl border border-border">
        <div className="min-w-[680px]">
          <div className={`${ROW} border-b border-border px-4 py-2 text-xs text-muted-foreground`}>
            <span>{t`Composant`}</span>
            <span>{t`Statut`}</span>
            <span>{t`Fiche`}</span>
            <span>{t`Exemple`}</span>
            <span>{t`A11y`}</span>
            <span className="text-right">{t`Usages`}</span>
            <span className="text-right">{t`Poids`}</span>
          </div>
          <ul>
            {primitives.map((entry) => (
              <li
                key={entry.id}
                className={`${ROW} border-b border-border/60 px-4 py-1.5 text-sm last:border-b-0`}
              >
                <span className="min-w-0">
                  <Link
                    href={`/ui/primitives/${entry.id}`}
                    className="underline-offset-4 hover:underline"
                  >
                    {entry.title}
                  </Link>
                  <span className="ml-2 font-mono text-xs text-muted-foreground">{entry.id}</span>
                </span>
                <span>
                  <StatusBadge status={entry.status} />
                </span>
                <span>
                  <Mark ok label={t`Fiche présente`} />
                </span>
                <span>
                  <Mark ok={entry.examples.length > 0} label={t`Exemple réel`} />
                </span>
                <span>
                  <Mark ok={Boolean(entry.a11y)} label={t`Note d'accessibilité`} />
                </span>
                <span className="text-right font-mono text-xs text-muted-foreground">
                  {entry.usages}
                </span>
                <span className="text-right font-mono text-xs text-muted-foreground">
                  {formatBytes(entry.weight.js)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </main>
  );
}

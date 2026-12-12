// =====================================================================
// 🧩 /ui/patterns — les patterns, choisis par une règle
// =====================================================================
// 📖 La liste n'est pas écrite ici : `scripts/lib/pack/patterns.mjs` lit
//    `apps/studio`, `apps/core` et `apps/tenants` et retient, pour chaque
//    rayon du plan, le composant qui compose le plus le contrat. Un fichier
//    ajouté ou renommé change la liste après `pnpm ui:pack --generate`.
// =====================================================================

import type { Metadata } from 'next';
import Link from 'next/link';

import { t } from '@lingui/core/macro';

import { StatusBadge } from '@/components/ui-pack/StatusBadge';
import { categoryLabel, patterns } from '@/components/ui-pack/data';

// Métadonnées en anglais : lues par les robots.
export const metadata: Metadata = {
  title: 'Pack UI — patterns',
  description:
    'The patterns of the qoe.fi UI pack, chosen by rule from the real app sources and documented from their files.',
};

export default function PatternsPage() {
  return (
    <main className="mx-auto max-w-6xl px-6 py-10">
      <nav className="mb-6 flex items-center gap-2 text-xs text-muted-foreground">
        <Link href="/ui" className="transition-colors hover:text-foreground">
          Pack UI
        </Link>
        <span aria-hidden>/</span>
        <span>{t`Patterns`}</span>
      </nav>

      <header className="mb-10 max-w-2xl">
        <h1 className="text-3xl font-semibold tracking-tight">{t`Patterns`}</h1>
        <p className="mt-3 text-sm text-muted-foreground">
          {t`Sept rayons du plan, un fichier réel par rayon. La règle lit son nom, son dossier et ses imports du contrat : elle ne complète jamais la liste.`}
        </p>
        <p className="mt-2 text-sm text-muted-foreground">
          {patterns.length} {t`patterns`} ·{' '}
          {t`un par rayon trouvé dans apps/studio, apps/core et apps/tenants`}
        </p>
      </header>

      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {patterns.map((entry) => (
          <li key={entry.id}>
            <Link
              href={`/ui/patterns/${entry.id}`}
              className="flex h-full flex-col gap-2 rounded-xl border border-border bg-card p-4 transition-colors hover:border-foreground/30"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-sm font-medium text-card-foreground">{entry.title}</span>
                <StatusBadge status={entry.status} />
              </div>
              <p className="line-clamp-2 text-sm text-muted-foreground">{entry.summary}</p>
              <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-xs text-muted-foreground">
                <span>{categoryLabel(entry.kind, entry.category)}</span>
                <span className="truncate font-mono">{entry.path.split('/').pop()}</span>
                <span className="shrink-0">
                  {entry.usages === 1 ? t`1 appel` : t`${entry.usages} appels`}
                </span>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}

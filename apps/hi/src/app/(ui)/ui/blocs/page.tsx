// =====================================================================
// 🧱 /ui/blocs — les blocs, une grille, triée par usage
// =====================================================================
// 📖 Un bloc vient d'un fichier de `templates/blocks`. La liste est celle du
//    registre : un fichier ajouté apparaît après `pnpm ui:pack --generate`,
//    sans retoucher cette page.
// =====================================================================

import type { Metadata } from 'next';
import Link from 'next/link';

import { t } from '@lingui/core/macro';

import { StatusBadge } from '@/components/ui-pack/StatusBadge';
import { blocs, categoryLabel } from '@/components/ui-pack/data';

// Métadonnées en anglais : lues par les robots.
export const metadata: Metadata = {
  title: 'Pack UI — blocks',
  description:
    'The blocks of the qoe.fi UI pack, documented from their real source files: variants, props, tokens and usage.',
};

/** Les blocs montés passent devant ; le reste suit par titre. */
const ordered = [...blocs].sort(
  (a, b) => b.usages - a.usages || a.title.localeCompare(b.title, 'fr')
);

export default function BlocksPage() {
  return (
    <main className="mx-auto max-w-6xl px-6 py-10">
      <nav className="mb-6 flex items-center gap-2 text-xs text-muted-foreground">
        <Link href="/ui" className="transition-colors hover:text-foreground">
          Pack UI
        </Link>
        <span aria-hidden>/</span>
        <span>{t`Blocs`}</span>
      </nav>

      <header className="mb-10 max-w-2xl">
        <h1 className="text-3xl font-semibold tracking-tight">{t`Blocs`}</h1>
        <p className="mt-3 text-sm text-muted-foreground">
          {t`Sections prêtes à composer une page. Chaque fiche pointe son fichier réel : exports, props, tokens et poids sont mesurés.`}
        </p>
        <p className="mt-2 text-sm text-muted-foreground">
          {blocs.length} {t`blocs`} · {blocs.filter((entry) => entry.usages > 0).length}{' '}
          {t`montés dans les apps`}
        </p>
      </header>

      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {ordered.map((entry) => (
          <li key={entry.id}>
            <Link
              href={`/ui/blocs/${entry.id}`}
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

// =====================================================================
// 🖥️ /ui/ecrans — les écrans, lus dans les routes des apps
// =====================================================================
// 📖 La liste n'est pas écrite ici : `scripts/lib/pack/screens.mjs` lit les
//    `page.tsx` de `apps/core`, `apps/studio`, `apps/admin`, `apps/tenants`
//    et `apps/hi`. Une route ajoutée apparaît après `pnpm ui:pack --generate`.
// =====================================================================

import type { Metadata } from 'next';
import Link from 'next/link';

import { t } from '@lingui/core/macro';

import { StatusBadge } from '@/components/ui-pack/StatusBadge';
import { categoriesOf, screens } from '@/components/ui-pack/data';

// Métadonnées en anglais : lues par les robots.
export const metadata: Metadata = {
  title: 'Pack UI — screens',
  description:
    'The screens of the qoe.fi UI pack, one entry per real route file of the five apps, with URL, source and usage.',
};

const FAMILIES = categoriesOf('screen');

export default function ScreensPage() {
  const families = FAMILIES.map((family) => ({
    ...family,
    entries: screens
      .filter((entry) => entry.category === family.id)
      .sort((a, b) => (a.route ?? '').localeCompare(b.route ?? '')),
  })).filter((family) => family.entries.length > 0);

  return (
    <main className="mx-auto max-w-6xl px-6 py-10">
      <nav className="mb-6 flex items-center gap-2 text-xs text-muted-foreground">
        <Link href="/ui" className="transition-colors hover:text-foreground">
          Pack UI
        </Link>
        <span aria-hidden>/</span>
        <span>{t`Écrans`}</span>
      </nav>

      <header className="mb-10 max-w-2xl">
        <h1 className="text-3xl font-semibold tracking-tight">{t`Écrans`}</h1>
        <p className="mt-3 text-sm text-muted-foreground">
          {t`Une fiche par fichier de route, dans les cinq familles du plan. La route est lue dans l'arborescence, le titre dans la bannière du fichier.`}
        </p>
        <p className="mt-2 text-sm text-muted-foreground">
          {screens.length} {t`écrans`} · {families.length} {t`familles`} · {t`aucune famille vide`}
        </p>
      </header>

      {families.map((family) => (
        <section key={family.id} className="mb-10">
          <h2 className="mb-3 flex items-baseline gap-3 text-sm font-medium">
            {family.label}
            <span className="font-mono text-xs text-muted-foreground">{family.entries.length}</span>
          </h2>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {family.entries.map((entry) => (
              <li key={entry.id}>
                <Link
                  href={`/ui/ecrans/${entry.id}`}
                  className="flex h-full flex-col gap-2 rounded-xl border border-border bg-card p-4 transition-colors hover:border-foreground/30"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-sm font-medium text-card-foreground">{entry.title}</span>
                    <StatusBadge status={entry.status} />
                  </div>
                  <p className="truncate font-mono text-xs text-muted-foreground">{entry.route}</p>
                  {entry.summary ? (
                    <p className="line-clamp-2 text-sm text-muted-foreground">{entry.summary}</p>
                  ) : null}
                  <span className="mt-auto truncate pt-1 font-mono text-xs text-muted-foreground">
                    {entry.path}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </main>
  );
}

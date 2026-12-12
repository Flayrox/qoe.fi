// =====================================================================
// 🖥️ /ui/ecrans/[slug] — la fiche d'un écran
// =====================================================================
// 📖 Même fiche que les blocs et les patterns (`EntryFiche`). L'extrait est
//    la région du `page.tsx` trouvé par la règle, lue au build et vérifiée
//    par son hash (V7).
// =====================================================================

import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { t } from '@lingui/core/macro';

import { EntryFiche } from '@/components/ui-pack/EntryFiche';
import { categoryLabel, findEntry, screens } from '@/components/ui-pack/data';

type PageProps = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return screens.map((entry) => ({ slug: entry.id }));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const entry = findEntry(slug);
  if (!entry || entry.kind !== 'screen') return { title: 'Screen not found' };
  return { title: `${entry.title} — Pack UI`, description: entry.summary || entry.route };
}

export default async function ScreenPage({ params }: PageProps) {
  const { slug } = await params;
  const entry = findEntry(slug);
  if (!entry || entry.kind !== 'screen') notFound();

  return (
    <>
      <div className="mx-auto max-w-6xl px-6 pt-6">
        <p className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-muted/30 px-4 py-3 text-sm">
          <span className="text-xs text-muted-foreground">{t`Route`}</span>
          <code className="font-mono text-xs text-foreground">{entry.route}</code>
          <span className="font-mono text-xs text-muted-foreground">
            {categoryLabel(entry.kind, entry.category)}
          </span>
        </p>
        <p className="mt-2 text-xs text-muted-foreground">
          <Link href="/ui/ecrans" className="transition-colors hover:text-foreground">
            {t`Tous les écrans`}
          </Link>
        </p>
      </div>
      <EntryFiche
        entry={entry}
        listHref="/ui/ecrans"
        listLabel={t`Écrans`}
        noImport={t`Cet écran vit dans une application : aucun export public ne le sert.`}
      />
    </>
  );
}

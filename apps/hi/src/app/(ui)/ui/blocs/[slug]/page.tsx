// =====================================================================
// 🧱 /ui/blocs/[slug] — la fiche d'un bloc
// =====================================================================
// 📖 Tout vient du registre : le fichier source est cité par son chemin et
//    son hash (V7), les exports et props sont lus par le parseur TypeScript,
//    l'usage est un appel réel dans une app. La fiche elle-même est partagée
//    avec les patterns (`EntryFiche`).
// =====================================================================

import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { t } from '@lingui/core/macro';

import { EntryFiche } from '@/components/ui-pack/EntryFiche';
import { blocs, findEntry } from '@/components/ui-pack/data';

type PageProps = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return blocs.map((entry) => ({ slug: entry.id }));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const entry = findEntry(slug);
  if (!entry || entry.kind !== 'block') return { title: 'Block not found' };
  return { title: `${entry.title} — Pack UI`, description: entry.summary };
}

export default async function BlockPage({ params }: PageProps) {
  const { slug } = await params;
  const entry = findEntry(slug);
  if (!entry || entry.kind !== 'block') notFound();

  return (
    <EntryFiche
      entry={entry}
      listHref="/ui/blocs"
      listLabel={t`Blocs`}
      noImport={t`Aucun export public ne pointe ce bloc.`}
    />
  );
}

// =====================================================================
// 🧩 /ui/primitives/[slug] — la fiche d'un composant
// =====================================================================
// 📖 Tout ce qui est affiché vient du registre : résumé et règles du
//    `meta.json`, props des types, tokens de la source, poids mesuré,
//    extrait d'un appel réel. La page ne complète rien à la main.
// =====================================================================

import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { t } from '@lingui/core/macro';

import { CopyButton } from '@/components/ui-pack/CopyButton';
import { StatusBadge } from '@/components/ui-pack/StatusBadge';
import { categoryLabel, findEntry, pack, primitives } from '@/components/ui-pack/data';
import { formatBytes } from '@/components/ui-pack/types';

type PageProps = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return primitives.map((entry) => ({ slug: entry.id }));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const entry = findEntry(slug);
  if (!entry) return { title: 'Composant introuvable' };
  return { title: `${entry.title} — Pack UI`, description: entry.summary };
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-border pt-6">
      <h2 className="mb-3 text-xs font-medium tracking-widest text-muted-foreground uppercase">
        {title}
      </h2>
      {children}
    </section>
  );
}

export default async function PackEntryPage({ params }: PageProps) {
  const { slug } = await params;
  const entry = findEntry(slug);
  if (!entry) notFound();

  const usage = entry.examples[0];
  const related = entry.related
    .map((id) => findEntry(id))
    .filter((item): item is NonNullable<typeof item> => Boolean(item));

  return (
    <main className="mx-auto max-w-6xl px-6 py-10">
      <nav className="mb-6 flex items-center gap-2 text-xs text-muted-foreground">
        <Link href="/ui" className="transition-colors hover:text-foreground">
          Pack UI
        </Link>
        <span aria-hidden>/</span>
        <Link href={`/ui#${entry.category}`} className="transition-colors hover:text-foreground">
          {categoryLabel(entry.kind, entry.category)}
        </Link>
      </nav>

      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_260px]">
        <div className="flex flex-col gap-8">
          <header>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-semibold tracking-tight">{entry.title}</h1>
              <StatusBadge status={entry.status} />
            </div>
            <p className="mt-3 max-w-2xl text-sm text-muted-foreground">{entry.summary}</p>
          </header>

          <section className="rounded-xl border border-border bg-muted/30 p-4">
            <div className="flex items-center gap-3">
              <code className="min-w-0 flex-1 overflow-x-auto font-mono text-xs text-foreground">
                {entry.import
                  ? `import { ${entry.exports.find((name) => !name.endsWith('Props')) ?? entry.id} } from '${entry.import}'`
                  : t`Aucun export public ne pointe ce module.`}
              </code>
              {entry.import ? <CopyButton value={entry.import} /> : null}
            </div>
            {entry.specifiers.length > 0 ? (
              <p className="mt-2 text-xs text-muted-foreground">
                {t`Points d'entrée`} : {entry.specifiers.join(', ')}
              </p>
            ) : null}
          </section>

          {entry.rules.length > 0 ? (
            <Section title={t`Règles d'usage`}>
              <ul className="flex flex-col gap-2">
                {entry.rules.map((rule) => (
                  <li key={rule} className="flex gap-2 text-sm">
                    <span aria-hidden className="text-muted-foreground">
                      —
                    </span>
                    <span>{rule}</span>
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}

          {entry.a11y ? (
            <Section title={t`Accessibilité`}>
              <p className="text-sm text-muted-foreground">{entry.a11y}</p>
            </Section>
          ) : null}

          <Section title={t`Props`}>
            {entry.props.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {t`Aucune interface de props exportée.`}
              </p>
            ) : (
              <div className="flex flex-col gap-6">
                {entry.props.map((prop) => (
                  <div key={`${prop.file}:${prop.interface}`}>
                    <h3 className="font-mono text-sm text-foreground">{prop.interface}</h3>
                    {prop.extends.length > 0 ? (
                      <p className="mt-1 font-mono text-xs text-muted-foreground">
                        extends {prop.extends.join(', ')}
                      </p>
                    ) : null}
                    {prop.alias ? (
                      <pre className="mt-2 overflow-x-auto rounded-lg border border-border p-3 font-mono text-xs text-muted-foreground">
                        {prop.alias}
                      </pre>
                    ) : prop.members.length === 0 ? (
                      <p className="mt-2 text-sm text-muted-foreground">
                        {t`Aucune prop déclarée ici : les props viennent du type étendu.`}
                      </p>
                    ) : (
                      <div className="mt-2">
                        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_64px] gap-3 border-b border-border py-1.5 text-xs text-muted-foreground">
                          <span>{t`Nom`}</span>
                          <span>{t`Type`}</span>
                          <span>{t`Requis`}</span>
                        </div>
                        <dl className="text-sm">
                          {prop.members.map((member) => (
                            <div
                              key={member.name}
                              className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_64px] items-baseline gap-3 border-b border-border/60 py-1.5"
                            >
                              <dt className="font-mono text-xs">{member.name}</dt>
                              <dd className="font-mono text-xs break-all text-muted-foreground">
                                {member.type || '—'}
                              </dd>
                              <dd className="text-xs text-muted-foreground">
                                {member.optional ? t`Non` : t`Oui`}
                              </dd>
                            </div>
                          ))}
                        </dl>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Section>

          <Section title={t`Usage réel`}>
            {usage ? (
              <div>
                <div className="mb-2 flex flex-wrap items-baseline gap-2 text-xs text-muted-foreground">
                  <span className="font-mono text-foreground">{usage.path}</span>
                  <span>
                    L{usage.startLine}–{usage.endLine}
                  </span>
                  <span className="font-mono">{usage.sha256.slice(0, 8)}</span>
                </div>
                <pre className="overflow-x-auto rounded-lg border border-border bg-muted/30 p-4 font-mono text-xs leading-relaxed">
                  {usage.text}
                </pre>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                {t`Aucun appel dans les applications : ce composant n'est monté que dans le Lab.`}
              </p>
            )}
          </Section>

          {related.length > 0 ? (
            <Section title={t`Liés`}>
              <ul className="flex flex-wrap gap-2">
                {related.map((item) => (
                  <li key={item.id}>
                    <Link
                      href={`/ui/primitives/${item.id}`}
                      className="rounded-full border border-border px-3 py-1 text-xs transition-colors hover:border-foreground/40"
                    >
                      {item.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}
        </div>

        <aside className="flex h-fit flex-col gap-5 rounded-xl border border-border p-4 text-sm lg:sticky lg:top-20">
          <div>
            <p className="text-xs text-muted-foreground">{t`Poids`}</p>
            <p className="font-mono text-sm">
              {formatBytes(entry.weight.js)} JS
              {entry.weight.css > 0 ? ` · ${formatBytes(entry.weight.css)} CSS` : ''}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">{t`Usages`}</p>
            <p className="font-mono text-sm">
              {entry.usages === 1 ? t`1 appel` : t`${entry.usages} appels`}
            </p>
          </div>
          {entry.tokens.length > 0 ? (
            <div>
              <p className="text-xs text-muted-foreground">{t`Tokens`}</p>
              <ul className="mt-1 flex flex-wrap gap-1">
                {entry.tokens.map((token) => (
                  <li
                    key={token}
                    className="rounded border border-border px-1.5 py-0.5 font-mono text-xs text-muted-foreground"
                  >
                    {token}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <div>
            <p className="text-xs text-muted-foreground">{t`Fichiers`}</p>
            <ul className="mt-1 flex flex-col gap-1">
              {entry.files.map((file) => (
                <li key={file} className="font-mono text-xs break-all text-muted-foreground">
                  {file}
                </li>
              ))}
            </ul>
          </div>
          <p className="border-t border-border pt-3 text-xs text-muted-foreground">
            {t`À jour au commit`}{' '}
            <span className="font-mono">{pack.sourceCommit?.slice(0, 8) ?? '—'}</span>
          </p>
        </aside>
      </div>
    </main>
  );
}

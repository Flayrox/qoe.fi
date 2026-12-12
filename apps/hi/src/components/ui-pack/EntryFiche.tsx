// =====================================================================
// 🧾 EntryFiche — la fiche d'une entrée composée (bloc, pattern)
// =====================================================================
// 📖 Une seule fiche pour les blocs et les patterns : même registre, même
//    lecture de la source au build (V7), mêmes sections. Le type d'entrée
//    ne change que le fil d'Ariane et le texte quand l'import manque.
// =====================================================================

import { readFileSync } from 'node:fs';
import path from 'node:path';

import Link from 'next/link';

import { t } from '@lingui/core/macro';

import { CopyButton } from '@/components/ui-pack/CopyButton';
import { StatusBadge } from '@/components/ui-pack/StatusBadge';
import { categoryLabel, pack } from '@/components/ui-pack/data';
import { formatBytes, type PackEntry } from '@/components/ui-pack/types';

/**
 * Région du fichier source, lue au build (V7 : c'est le fichier, pas une
 * copie). Le registre ne porte que le chemin, les lignes et le hash.
 */
function readExcerpt(entry: PackEntry): string | null {
  const candidates = [
    path.join(process.cwd(), '..', '..', entry.source.path),
    path.join(process.cwd(), entry.source.path),
  ];
  for (const file of candidates) {
    try {
      const lines = readFileSync(file, 'utf8').split('\n');
      return lines.slice(entry.source.startLine - 1, entry.source.endLine).join('\n');
    } catch {
      // Essai suivant : le serveur peut tourner depuis la racine du dépôt.
    }
  }
  return null;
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

export function EntryFiche({
  entry,
  listHref,
  listLabel,
  noImport,
}: {
  entry: PackEntry;
  listHref: string;
  listLabel: string;
  /** Phrase affichée quand la source n'a pas d'export public. */
  noImport: string;
}) {
  const usage = entry.examples[0];

  return (
    <main className="mx-auto max-w-6xl px-6 py-10">
      <nav className="mb-6 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <Link href="/ui" className="transition-colors hover:text-foreground">
          Pack UI
        </Link>
        <span aria-hidden>/</span>
        <Link href={listHref} className="transition-colors hover:text-foreground">
          {listLabel}
        </Link>
        <span aria-hidden>/</span>
        <span>{categoryLabel(entry.kind, entry.category)}</span>
      </nav>

      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_260px]">
        <div className="flex flex-col gap-8">
          <header>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-semibold tracking-tight">{entry.title}</h1>
              <StatusBadge status={entry.status} />
            </div>
            {entry.summary ? (
              <p className="mt-3 max-w-2xl text-sm text-muted-foreground">{entry.summary}</p>
            ) : null}
          </header>

          <section className="rounded-xl border border-border bg-muted/30 p-4">
            <div className="flex items-center gap-3">
              <code className="min-w-0 flex-1 overflow-x-auto font-mono text-xs text-foreground">
                {entry.import
                  ? `import { ${entry.exports.find((name) => !name.endsWith('Props')) ?? entry.id} } from '${entry.import}'`
                  : noImport}
              </code>
              {entry.import ? <CopyButton value={entry.import} /> : null}
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              {t`Fichier source`} : <span className="font-mono text-foreground">{entry.path}</span>
            </p>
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

          <Section title={t`Exports`}>
            <ul className="flex flex-wrap gap-1">
              {entry.exports.map((name) => (
                <li
                  key={name}
                  className="rounded border border-border px-1.5 py-0.5 font-mono text-xs text-muted-foreground"
                >
                  {name}
                </li>
              ))}
            </ul>
          </Section>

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
                      <dl className="mt-2 text-sm">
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
                    )}
                  </div>
                ))}
              </div>
            )}
          </Section>

          <Section title={t`Source`}>
            <div className="mb-2 flex flex-wrap items-baseline gap-2 text-xs text-muted-foreground">
              <span className="font-mono text-foreground">{entry.path}</span>
              <span>
                L{entry.source.startLine}–{entry.source.endLine}
              </span>
              <span className="font-mono">{entry.source.sha256.slice(0, 8)}</span>
            </div>
            <pre className="overflow-x-auto rounded-lg border border-border bg-muted/30 p-4 font-mono text-xs leading-relaxed">
              {readExcerpt(entry) ?? t`Extrait indisponible hors du dépôt.`}
            </pre>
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
                {t`Aucun appel dans les applications : cette composition n'est montée que par son propre écran.`}
              </p>
            )}
          </Section>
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
          <div>
            <p className="text-xs text-muted-foreground">{t`Source`}</p>
            <p className="mt-1 font-mono text-xs break-all">
              L{entry.source.startLine}–{entry.source.endLine}
            </p>
            <p className="font-mono text-xs break-all text-muted-foreground">
              {entry.source.sha256.slice(0, 8)}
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
          <p className="border-t border-border pt-3 text-xs text-muted-foreground">
            {t`À jour au commit`}{' '}
            <span className="font-mono">{pack.sourceCommit?.slice(0, 8) ?? '—'}</span>
          </p>
        </aside>
      </div>
    </main>
  );
}

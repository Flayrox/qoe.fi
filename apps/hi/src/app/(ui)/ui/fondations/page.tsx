// =====================================================================
// 🎨 /ui/fondations — les fondations, lues dans leur source
// =====================================================================
// 📖 Rien n'est écrit ici : `pack.foundations` vient du registre, lui-même
//    extrait de `tokens.css` et `contract.ts` par `pnpm ui:pack`. Ajouter
//    un token dans le CSS suffit : il apparaît après régénération.
//
// ⚠️ Un aperçu a besoin de la valeur réelle (`var(--token)`), donc d'un
//    `style` : c'est la seule échappatoire admise, et elle ne contient
//    jamais de valeur en dur.
// =====================================================================

import type { Metadata } from 'next';
import Link from 'next/link';

import { t } from '@lingui/core/macro';
import { Input } from '@qoe/ui/input';

import { CopyButton } from '@/components/ui-pack/CopyButton';
import { pack } from '@/components/ui-pack/data';
import type { FoundationToken } from '@/components/ui-pack/types';

// Métadonnées en anglais : lues par les robots ; la copie visible est dans
// les macros Lingui.
export const metadata: Metadata = {
  title: 'Pack UI — foundations',
  description:
    'The foundations of the qoe.fi UI pack: colour, type, density, radius, shadow, motion and contract rules, read from source.',
};

const { tokens, contract } = pack.foundations;

function of(family: FoundationToken['family']) {
  return tokens.filter((token) => token.family === family);
}

function Section({
  id,
  title,
  hint,
  children,
}: {
  id: string;
  title: string;
  hint: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-20 border-t border-border pt-8">
      <div className="mb-4 flex flex-wrap items-baseline gap-2">
        <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
        <span className="text-xs text-muted-foreground">{hint}</span>
      </div>
      {children}
    </section>
  );
}

/** Le pied commun d'un token : nom public, valeur lue, copie. */
function TokenLabel({ token }: { token: FoundationToken }) {
  return (
    <div className="mt-2 flex items-start justify-between gap-2">
      <div className="min-w-0">
        <p className="truncate font-mono text-xs text-foreground">{token.name}</p>
        <p className="truncate font-mono text-xs text-muted-foreground">{token.value}</p>
      </div>
      <CopyButton value={token.name} />
    </div>
  );
}

function ColorGrid({ items }: { items: FoundationToken[] }) {
  return (
    <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
      {items.map((token) => (
        <li key={token.name} className="rounded-xl border border-border bg-card p-2">
          <div
            aria-hidden
            className="h-12 rounded-lg border border-border"
            style={{ backgroundColor: `var(${token.name})` }}
          />
          <TokenLabel token={token} />
        </li>
      ))}
    </ul>
  );
}

function Rows({ name, rows }: { name: string; rows: Array<{ key: string; value: string }> }) {
  return (
    <div className="rounded-xl border border-border p-3">
      <p className="mb-2 font-mono text-xs text-foreground">{name}</p>
      <dl className="grid grid-cols-[64px_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs">
        {rows.map((row) => (
          <div key={row.key} className="contents">
            <dt className="text-muted-foreground">{row.key}</dt>
            <dd className="font-mono break-all">{row.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export default function FoundationsPage() {
  const colors = of('colors');
  const palette = colors.filter((token) => token.layer === 'palette');
  const semantic = colors.filter((token) => token.layer === 'semantic');
  const type = of('type');
  const density = of('density');
  const radius = of('radius');
  const shadow = of('shadow');
  const layers = of('layers');
  const motion = of('motion');
  const sizes = of('sizes');

  const spacingRecords = contract.records.filter((record) =>
    ['CONTROL_SPACING', 'FIELD_SPACING', 'TEXTAREA_SPACING'].includes(record.name)
  );
  const densityRecords = contract.records.filter((record) =>
    ['SIZE_CLASSES', 'FIELD_SIZES', 'MENU_SIZES'].includes(record.name)
  );
  const otherRecords = contract.records.filter(
    (record) => ![...spacingRecords, ...densityRecords].includes(record)
  );

  return (
    <main className="mx-auto max-w-6xl px-6 py-10">
      <nav className="mb-6 flex items-center gap-2 text-xs text-muted-foreground">
        <Link href="/ui" className="transition-colors hover:text-foreground">
          Pack UI
        </Link>
        <span aria-hidden>/</span>
        <span>{t`Fondations`}</span>
      </nav>

      <header className="mb-10 max-w-2xl">
        <h1 className="text-3xl font-semibold tracking-tight">{t`Fondations`}</h1>
        <p className="mt-3 text-sm text-muted-foreground">
          {t`Chaque valeur est extraite de tokens.css et contract.ts : aucun token, aucune règle n'est recopié ici.`}
        </p>
        <p className="mt-2 text-sm text-muted-foreground">
          {tokens.length} {t`tokens`} · {contract.types.length} {t`types`} ·{' '}
          {contract.records.length} {t`tables`} · {contract.rules.length} {t`règles`}
        </p>
      </header>

      <div className="flex flex-col gap-10">
        <Section
          id="couleurs"
          title={t`Couleurs`}
          hint={t`${palette.length} primitives, ${semantic.length} rôles`}
        >
          <div className="flex flex-col gap-6">
            <div>
              <h3 className="mb-2 text-xs font-medium tracking-widest text-muted-foreground uppercase">
                {t`Palette`}
              </h3>
              <ColorGrid items={palette} />
            </div>
            <div>
              <h3 className="mb-2 text-xs font-medium tracking-widest text-muted-foreground uppercase">
                {t`Rôles`}
              </h3>
              <ColorGrid items={semantic} />
            </div>
          </div>
        </Section>

        <Section id="typographie" title={t`Typographie`} hint={t`${type.length} tokens`}>
          <ul className="flex flex-col gap-2">
            {type.map((token) => (
              <li
                key={token.name}
                className="flex flex-wrap items-center gap-4 rounded-xl border border-border px-3 py-2"
              >
                {token.hint === 'size' ? (
                  <span
                    className="min-w-40 flex-1 leading-tight"
                    style={{ fontSize: `var(${token.name})` }}
                  >
                    {t`Le pack mesure tout.`}
                  </span>
                ) : (
                  <span className="min-w-40 flex-1 text-xs text-muted-foreground">
                    {token.hint === 'line-height' ? t`Interligne` : t`Famille de police`}
                  </span>
                )}
                <div className="flex items-center gap-2">
                  <div className="text-right">
                    <p className="font-mono text-xs">{token.name}</p>
                    <p className="font-mono text-xs text-muted-foreground">{token.value}</p>
                  </div>
                  <CopyButton value={token.name} />
                </div>
              </li>
            ))}
          </ul>
        </Section>

        <Section
          id="densites"
          title={t`Densités`}
          hint={t`${density.length} hauteurs, lues par les contrôles`}
        >
          <ul className="grid gap-2 sm:grid-cols-2">
            {density.map((token) => (
              <li key={token.name} className="rounded-xl border border-border bg-card p-3">
                <div className="flex items-center gap-3">
                  <span
                    aria-hidden
                    className="w-2 rounded-full bg-foreground"
                    style={{ height: `var(${token.name})` }}
                  />
                  <TokenLabel token={token} />
                </div>
              </li>
            ))}
          </ul>
        </Section>

        <Section id="espacements" title={t`Espacements`} hint={t`du contrat, par densité`}>
          <div className="flex flex-col gap-6">
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {spacingRecords.map((record) => (
                <Rows key={record.name} name={record.name} rows={record.rows} />
              ))}
            </div>
            {sizes.length > 0 ? (
              <div>
                <h3 className="mb-2 text-xs font-medium tracking-widest text-muted-foreground uppercase">
                  {t`Autres longueurs`}
                </h3>
                <ul className="flex flex-wrap gap-2">
                  {sizes.map((token) => (
                    <li
                      key={token.name}
                      className="flex items-center gap-2 rounded-lg border border-border px-3 py-2"
                    >
                      <TokenLabel token={token} />
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        </Section>

        <Section id="rayons" title={t`Rayons`} hint={t`${radius.length} tokens`}>
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {radius.map((token) => (
              <li key={token.name} className="rounded-xl border border-border bg-card p-2">
                <div className="flex h-16 items-center justify-center">
                  <span
                    aria-hidden
                    className="size-12 border border-border bg-muted"
                    style={{ borderRadius: `var(${token.name})` }}
                  />
                </div>
                <TokenLabel token={token} />
              </li>
            ))}
          </ul>
        </Section>

        <Section id="ombres" title={t`Ombres`} hint={t`${shadow.length} tokens`}>
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {shadow.map((token) => (
              <li key={token.name} className="rounded-xl border border-border bg-card p-2">
                <div className="flex h-24 items-center justify-center rounded-lg bg-background">
                  <span
                    aria-hidden
                    className="h-14 w-32 rounded-lg bg-card"
                    style={{ boxShadow: `var(${token.name})` }}
                  />
                </div>
                <TokenLabel token={token} />
              </li>
            ))}
          </ul>
        </Section>

        <Section
          id="couches"
          title={t`Couches`}
          hint={t`${layers.length} tokens, ordre d'empilement`}
        >
          <ul className="flex flex-col gap-1">
            {layers.map((token) => (
              <li
                key={token.name}
                className="flex flex-wrap items-center gap-3 border-b border-border/60 py-1.5"
              >
                <span className="min-w-40 flex-1 font-mono text-xs">{token.name}</span>
                <span className="font-mono text-xs text-muted-foreground">{token.value}</span>
                <CopyButton value={token.name} />
              </li>
            ))}
          </ul>
        </Section>

        <Section id="mouvement" title={t`Mouvement`} hint={t`${motion.length} tokens`}>
          <ul className="grid gap-2 sm:grid-cols-2">
            {motion.map((token) => (
              <li key={token.name} className="rounded-xl border border-border bg-card p-3">
                <TokenLabel token={token} />
              </li>
            ))}
          </ul>
        </Section>

        <Section
          id="contrat"
          title={t`Contrat`}
          hint={t`${contract.types.length} types, ${contract.records.length} tables, ${contract.rules.length} règles`}
        >
          <div className="flex flex-col gap-6">
            <div>
              <h3 className="mb-2 text-xs font-medium tracking-widest text-muted-foreground uppercase">
                {t`Types`}
              </h3>
              <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {contract.types.map((type) => (
                  <li key={type.name} className="rounded-xl border border-border p-3">
                    <p className="font-mono text-xs text-foreground">{type.name}</p>
                    <ul className="mt-2 flex flex-wrap gap-1">
                      {type.members.map((member) => (
                        <li
                          key={member}
                          className="rounded border border-border px-1.5 py-0.5 font-mono text-xs text-muted-foreground"
                        >
                          {member}
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h3 className="mb-2 text-xs font-medium tracking-widest text-muted-foreground uppercase">
                {t`Tables de densité`}
              </h3>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {densityRecords.map((record) => (
                  <Rows key={record.name} name={record.name} rows={record.rows} />
                ))}
              </div>
            </div>

            <div>
              <h3 className="mb-2 text-xs font-medium tracking-widest text-muted-foreground uppercase">
                {t`Autres tables`}
              </h3>
              <div className="grid gap-2 sm:grid-cols-2">
                {otherRecords.map((record) => (
                  <Rows key={record.name} name={record.name} rows={record.rows} />
                ))}
              </div>
            </div>

            <div>
              <h3 className="mb-2 text-xs font-medium tracking-widest text-muted-foreground uppercase">
                {t`Règles`}
              </h3>
              <ul className="flex flex-col gap-3">
                {contract.rules.map((rule) => (
                  <li key={rule.name} className="rounded-xl border border-border p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-mono text-xs text-foreground">{rule.name}</p>
                      <CopyButton value={rule.value} />
                    </div>
                    {rule.doc ? (
                      <p className="mt-1 text-xs text-muted-foreground">{rule.doc}</p>
                    ) : null}
                    <pre className="mt-2 overflow-x-auto rounded-lg bg-muted/40 p-3 font-mono text-xs leading-relaxed">
                      {rule.value}
                    </pre>
                    {rule.name === 'FOCUS_RING' ? (
                      // Un champ texte porte `:focus-visible` même au focus
                      // programmatique : l'anneau est donc vérifiable sans
                      // clavier physique. Le bouton, lui, ne le montre qu'au
                      // vrai Tab (heuristique du navigateur).
                      <div className="mt-2 flex flex-wrap items-center gap-3">
                        <Input
                          readOnly
                          aria-label={t`Cible`}
                          className={rule.value}
                          placeholder={t`Cible`}
                        />
                        <span className="text-xs text-muted-foreground">
                          {t`Tab pour voir l'anneau.`}
                        </span>
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </Section>
      </div>
    </main>
  );
}

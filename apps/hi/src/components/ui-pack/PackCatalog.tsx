'use client';

// =====================================================================
// 🔎 PackCatalog — le catalogue filtrable (recherche + statut)
// =====================================================================
// 📖 Le serveur envoie une liste plate de 50 entrées ; le filtre vit ici
//    parce qu'il n'a besoin d'aucune base. Aucun compte n'est écrit : les
//    totaux viennent de la liste reçue.
// =====================================================================

import Link from 'next/link';
import { useMemo, useState } from 'react';

import { t } from '@lingui/core/macro';
import { Button } from '@qoe/ui/button';
import { Input } from '@qoe/ui/input';

import { StatusBadge } from './StatusBadge';
import { formatBytes, type PackCategory, type PackItem, type PackStatus } from './types';

const FILTERS: Array<{ id: 'all' | PackStatus; label: () => string }> = [
  { id: 'all', label: () => t`Tous` },
  { id: 'stable', label: () => t`Stables` },
  { id: 'beta', label: () => t`Bêta` },
];

export function PackCatalog({
  items,
  categories,
}: {
  items: PackItem[];
  categories: PackCategory[];
}) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | PackStatus>('all');

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return items.filter((item) => {
      if (filter !== 'all' && item.status !== filter) return false;
      if (!needle) return true;
      return [item.title, item.id, item.summary, ...item.aliases]
        .join(' ')
        .toLowerCase()
        .includes(needle);
    });
  }, [items, query, filter]);

  const groups = categories
    .map((category) => ({
      category,
      items: visible.filter((item) => item.category === category.id),
    }))
    .filter((group) => group.items.length > 0);

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="flex-1">
          <Input
            type="search"
            aria-label={t`Rechercher un composant`}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t`Rechercher un composant`}
          />
        </div>
        <div className="flex items-center gap-1">
          {FILTERS.map((option) => (
            <Button
              key={option.id}
              type="button"
              size="xs"
              variant={filter === option.id ? 'solid' : 'ghost'}
              onClick={() => setFilter(option.id)}
              aria-pressed={filter === option.id}
            >
              {option.label()}
            </Button>
          ))}
        </div>
      </div>

      {groups.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground">
          {t`Aucun composant ne correspond.`}
        </p>
      ) : (
        groups.map(({ category, items: groupItems }) => (
          <section key={category.id} id={category.id} className="scroll-mt-20">
            <div className="mb-3 flex items-baseline gap-2">
              <h2 className="text-base font-medium text-foreground">{category.label}</h2>
              <span className="text-xs text-muted-foreground">{groupItems.length}</span>
            </div>
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {groupItems.map((item) => (
                <li key={item.id}>
                  <Link
                    href={item.href}
                    className="flex h-full flex-col gap-2 rounded-xl border border-border bg-card p-4 transition-colors hover:border-foreground/30"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-sm font-medium text-card-foreground">{item.title}</span>
                      <StatusBadge status={item.status} />
                    </div>
                    <p className="line-clamp-2 text-sm text-muted-foreground">{item.summary}</p>
                    <div className="mt-auto flex items-center gap-3 pt-1 text-xs text-muted-foreground">
                      {item.footer ? (
                        <span>{item.footer}</span>
                      ) : (
                        <>
                          <span>{formatBytes(item.js)}</span>
                          <span>{item.usages === 1 ? t`1 appel` : t`${item.usages} appels`}</span>
                        </>
                      )}
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}

'use client';

// =====================================================================
// ⌘K — la palette du pack
// =====================================================================
// 📖 Le serveur envoie des groupes plats (titre, route, indice). La palette
//    ne complète rien : elle affiche et navigue. Échap et le verrou de
//    défilement viennent de `Dialog` (react-aria), pas d'un `overflow` posé
//    à la main.
// =====================================================================

import { useRouter } from 'next/navigation';
import { useState, type ComponentType } from 'react';

import { t } from '@lingui/core/macro';
import { Button } from '@qoe/ui/button';
import { CmdKDialog, CmdKGroup, CmdKInput, CmdKItem, CmdKList, useCommandMenu } from '@qoe/ui/cmdk';
import {
  Boxes,
  Component,
  FileText,
  Monitor,
  Puzzle,
  Ruler,
  Search,
  SwatchBook,
} from 'lucide-react';

import type { PaletteGroup, PaletteIcon } from './types';

type IconProps = { className?: string; strokeWidth?: number };

const ICONS: Record<PaletteIcon, ComponentType<IconProps>> = {
  page: FileText,
  component: Component,
  block: Boxes,
  pattern: Puzzle,
  screen: Monitor,
  token: SwatchBook,
  rule: Ruler,
};

export function PackPalette({ groups }: { groups: PaletteGroup[] }) {
  const { isOpen, setIsOpen } = useCommandMenu();
  const [query, setQuery] = useState('');
  const router = useRouter();

  function go(href: string) {
    setIsOpen(false);
    setQuery('');
    router.push(href);
  }

  return (
    <>
      <Button type="button" variant="outline" size="sm" onClick={() => setIsOpen(true)}>
        <Search className="size-3.5" strokeWidth={1.5} aria-hidden />
        {t`Rechercher`}
        <kbd className="rounded border border-border px-1 font-mono text-xs text-muted-foreground">
          ⌘K
        </kbd>
      </Button>

      <CmdKDialog open={isOpen} onOpenChange={setIsOpen}>
        <CmdKInput
          value={query}
          onValueChange={setQuery}
          placeholder={t`Composant, bloc, pattern, écran, token ou règle`}
          onEscape={() => setIsOpen(false)}
        />
        <CmdKList emptyText={t`Aucun résultat.`}>
          {groups.map((group) => (
            <CmdKGroup key={group.heading} heading={group.heading}>
              {group.items.map((item) => (
                <CmdKItem
                  key={`${group.heading}:${item.label}:${item.href}`}
                  icon={ICONS[item.icon]}
                  label={item.label}
                  subtitle={item.hint}
                  category={item.badge}
                  value={`${item.label} ${item.hint}`}
                  onSelect={() => go(item.href)}
                />
              ))}
            </CmdKGroup>
          ))}
        </CmdKList>
      </CmdKDialog>
    </>
  );
}

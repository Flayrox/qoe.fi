// =====================================================================
// 🧭 (ui)/layout — la coquille du site UI, isolée de la vitrine
// =====================================================================
// 📖 Groupe de routes `(ui)` : aucun en-tête marketing, aucune dépendance
//    à la landing. Le jour où le site doit vivre sur son propre domaine,
//    ce dossier part tel quel.
// =====================================================================

import Link from 'next/link';

import { t } from '@lingui/core/macro';

import { pack } from '@/components/ui-pack/data';

export default function PackLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-raised border-b border-border bg-background/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-6 px-6 py-3">
          <Link href="/ui" className="text-sm font-semibold tracking-tight">
            qoe <span className="text-muted-foreground">ui</span>
          </Link>
          <nav className="flex items-center gap-5 text-sm text-muted-foreground">
            <Link href="/ui" className="transition-colors hover:text-foreground">
              {t`Composants`}
            </Link>
            <Link href="/ui/fondations" className="transition-colors hover:text-foreground">
              {t`Fondations`}
            </Link>
            <Link href="/ui/blocs" className="transition-colors hover:text-foreground">
              {t`Blocs`}
            </Link>
            <Link href="/ui/patterns" className="transition-colors hover:text-foreground">
              {t`Patterns`}
            </Link>
            <Link href="/ui/ecrans" className="transition-colors hover:text-foreground">
              {t`Écrans`}
            </Link>
            <Link href="/ui/status" className="transition-colors hover:text-foreground">
              {t`Statut`}
            </Link>
          </nav>
          <span className="ml-auto rounded-full border border-border px-2.5 py-0.5 text-xs text-muted-foreground">
            {pack.entries.length} {t`fiches`}
          </span>
        </div>
      </header>
      {children}
    </div>
  );
}

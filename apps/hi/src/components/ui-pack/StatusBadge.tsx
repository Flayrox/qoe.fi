// =====================================================================
// 🏷️ PackStatus — l'état d'une entrée, sans couleur inventée
// =====================================================================

import { t } from '@lingui/core/macro';

import type { PackStatus } from './types';

const TONE: Record<PackStatus, string> = {
  stable: 'bg-foreground text-background',
  beta: 'border border-border bg-transparent text-muted-foreground',
  deprecated: 'bg-muted text-muted-foreground line-through',
  legacy: 'bg-muted text-muted-foreground',
};

export function statusLabel(status: PackStatus): string {
  switch (status) {
    case 'stable':
      return t`Stable`;
    case 'beta':
      return t`Bêta`;
    case 'deprecated':
      return t`Déprécié`;
    default:
      return t`Hérité`;
  }
}

export function StatusBadge({ status }: { status: PackStatus }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-xs font-medium tracking-wide uppercase ${TONE[status]}`}
    >
      {statusLabel(status)}
    </span>
  );
}

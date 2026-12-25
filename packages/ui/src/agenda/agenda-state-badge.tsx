'use client';

import type { AgendaItemKind, AgendaItemState } from '@qoe/config';
import { cn } from '@qoe/utils/cn';
import { t } from '@lingui/core/macro';
import { Badge } from '../primitives/badge/badge';
import type { Tone } from '../primitives/contract';
import { Icon, type IconName } from '../icons';

export interface AgendaStateMeta {
  tone: Tone;
  icon: IconName;
  /** Classe de pastille (mode compact mobile). */
  dot: string;
}

/** Ton, icône et pastille associés à chaque état de l'agenda. */
export const AGENDA_STATE_META: Record<AgendaItemState, AgendaStateMeta> = {
  draft: { tone: 'neutral', icon: 'pen-line', dot: 'bg-muted-foreground' },
  scheduled: { tone: 'success', icon: 'calendar-clock', dot: 'bg-success' },
  published: { tone: 'brand', icon: 'circle-check', dot: 'bg-primary' },
  idea: { tone: 'vivid', icon: 'lightbulb', dot: 'bg-highlight' },
  deadline: { tone: 'danger', icon: 'flag', dot: 'bg-destructive' },
};

export function agendaStateLabel(state: AgendaItemState): string {
  switch (state) {
    case 'draft':
      return t`Brouillon`;
    case 'scheduled':
      return t`Programmé`;
    case 'published':
      return t`Publié`;
    case 'idea':
      return t`Idée`;
    case 'deadline':
      return t`Échéance`;
  }
}

export function agendaKindLabel(kind: AgendaItemKind): string {
  switch (kind) {
    case 'article':
      return t`Article`;
    case 'thought':
      return t`Pensée`;
    case 'idea':
      return t`Idée`;
    case 'deadline':
      return t`Échéance`;
  }
}

export interface AgendaStateBadgeProps {
  state: AgendaItemState;
  showIcon?: boolean;
  className?: string;
}

/** Badge d'état d'un élément d'agenda (brouillon, programmé, publié, idée, échéance). */
export function AgendaStateBadge({ state, showIcon = true, className }: AgendaStateBadgeProps) {
  const meta = AGENDA_STATE_META[state];
  return (
    <Badge variant="soft" tone={meta.tone} size="xs" className={cn('gap-1', className)}>
      {showIcon ? <Icon name={meta.icon} size="xs" /> : null}
      {agendaStateLabel(state)}
    </Badge>
  );
}

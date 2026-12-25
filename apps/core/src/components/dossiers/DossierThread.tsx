'use client';

import React, { useState } from 'react';
import { t } from '@lingui/core/macro';
import { Send } from 'lucide-react';
import { Button } from '@qoe/ui/button';
import { Input } from '@qoe/ui/input';
import { formatDateTime } from '@qoe/formatters';

// Fil de discussion d'un dossier (lot 2b) : partagé par les recours
// (/recours) et le support (/support) — même rendu, mêmes règles : mes
// messages à gauche (fond neutre), ceux du staff en retrait (highlight) ;
// dossier clos = hint, pas de composer. Le dépôt initial et les statuts
// restent aux pages (métiers différents).
export interface ThreadMessage {
  id: string;
  authorId: string;
  body: string;
  createdAt: string;
}

interface DossierThreadProps {
  messages: ThreadMessage[];
  viewerId: string;
  canWrite: boolean;
  closedHint: string;
  placeholder?: string;
  sending: boolean;
  // Retourne true si l'envoi a réussi (le champ n'est effacé qu'alors —
  // jamais de perte d'écrit en cas d'échec).
  onSend: (body: string) => Promise<boolean>;
}

export function DossierThread({
  messages,
  viewerId,
  canWrite,
  closedHint,
  placeholder = t`Écrire au dossier…`,
  sending,
  onSend,
}: DossierThreadProps) {
  const [body, setBody] = useState('');

  return (
    <div className="space-y-2 pt-2">
      {messages.map((m) => (
        <div
          key={m.id}
          className={`text-xs rounded-xl px-3 py-2 ${
            m.authorId === viewerId ? 'bg-muted/60' : 'bg-highlight/10 border border-highlight/30'
          }`}
        >
          <p className="whitespace-pre-wrap">{m.body}</p>
          <p className="type-size-micro text-muted-foreground mt-1">
            {m.authorId === viewerId ? t`Vous` : t`Staff`} ·{' '}
            {formatDateTime(m.createdAt)}
          </p>
        </div>
      ))}
      {canWrite ? (
        <div className="flex gap-2">
          <Input
            size="auto"
            spacing="md"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder={placeholder}
            className="flex-1 text-xs py-2 rounded-xl border border-border outline-none leading-[16px] justify-normal inline-block"
          />
          <Button
            size="auto"
            spacing="md"
            variant="solid"
            aria-label={t`Envoyer`}
            loading={sending}
            disabled={body.trim().length < 1}
            onClick={() =>
              void onSend(body.trim()).then((ok) => {
                if (ok) setBody('');
              })
            }
            className="rounded-xl bg-foreground py-2 text-xs font-bold text-background leading-[16px] justify-normal inline-block"
            iconSize="xs"
          >
            <Send />
          </Button>
        </div>
      ) : (
        <p className="type-size-xs text-muted-foreground">{closedHint}</p>
      )}
    </div>
  );
}

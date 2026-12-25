'use client';

import React, { useState } from 'react';
import { AlertTriangle, Copy, ShieldAlert } from 'lucide-react';
import { StatusPill } from '@/components/queue/StatusPill';
import { useStaffAction } from '@/components/queue/useStaffAction';
import { resolveStripeDisputeAction } from '@/lib/admin-subscription-actions';
import type { StripeDisputeItem } from '@/lib/admin-data';
import { Button } from '@qoe/ui/button';
import { formatDateTime } from '@qoe/formatters';
import { Input } from '@qoe/ui/input';

function fmtEuro(cents: number, currency: string): string {
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: (currency || 'eur').toUpperCase(),
  }).format(cents / 100);
}

function fmtDate(iso: string | null): string {
  if (!iso) return '—';
  return formatDateTime(iso, undefined, 'fr-FR');
}

export function DisputesPanel({
  disputes,
  canWrite,
}: {
  disputes: StripeDisputeItem[];
  canWrite: boolean;
}) {
  const [items, setItems] = useState(disputes);
  const { loadingId, run } = useStaffAction<string>();
  const [notes, setNotes] = useState<Record<string, string>>({});
  const openCount = items.filter((d) => !d.resolvedAt).length;

  const resolve = async (item: StripeDisputeItem) => {
    const res = await run(
      item.id,
      () => resolveStripeDisputeAction({ id: item.id, note: notes[item.id] ?? '' }),
      { ok: 'Litige marqué réglé' }
    );
    if (res) {
      const now = new Date().toISOString();
      setItems((prev) =>
        prev.map((it) =>
          it.id === item.id
            ? { ...it, resolvedAt: now, resolutionNote: notes[item.id] ?? it.resolutionNote }
            : it
        )
      );
    }
  };

  const copyProof = async (item: StripeDisputeItem) => {
    if (!item.proof) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(item.proof, null, 2));
    } catch {
      // Presse-papiers indisponible : le dossier reste lisible ci-dessous.
    }
  };

  return (
    <section id="disputes" className="space-y-3 rounded-lg border border-border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="inline-flex items-center gap-2 text-sm font-semibold text-foreground">
          <ShieldAlert className="size-4" />
          Contestations de paiement Stripe
        </h2>
        {openCount > 0 ? (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-destructive/40 bg-destructive/10 px-2 py-0.5 type-size-xs font-semibold text-destructive-text">
            <AlertTriangle className="size-3.5" />
            {openCount} litige{openCount > 1 ? 's' : ''} à traiter
          </span>
        ) : (
          <StatusPill tone="muted">Aucun litige ouvert</StatusPill>
        )}
      </div>

      {items.length === 0 ? (
        <p className="type-size-xs text-muted-foreground">
          Aucune contestation enregistrée. Les événements Stripe de litige coupent le Plus Stripe du
          compte et apparaissent ici automatiquement.
        </p>
      ) : (
        <ul className="space-y-3">
          {items.map((item) => (
            <li
              key={item.id}
              className={`rounded-lg border p-4 space-y-2 ${
                item.resolvedAt ? 'border-border' : 'border-destructive/40 bg-destructive/5'
              }`}
            >
              <div className="flex flex-wrap items-center gap-2">
                <StatusPill tone={item.resolvedAt ? 'muted' : 'hot'}>
                  {item.resolvedAt ? 'Réglé' : 'À traiter'}
                </StatusPill>
                <StatusPill>{item.status}</StatusPill>
                <span className="text-xs font-semibold tabular-nums text-foreground">
                  {fmtEuro(item.amountCents, item.currency)}
                </span>
                <span className="type-size-xs text-muted-foreground">
                  {item.reason || 'motif inconnu'}
                </span>
                <code className="type-size-xs text-muted-foreground">{item.id}</code>
              </div>
              <p className="type-size-xs text-muted-foreground">
                Ouvert le {fmtDate(item.openedAt)} · preuve attendue avant{' '}
                {fmtDate(item.evidenceDueBy)} · compte{' '}
                {item.email || item.userId || 'non identifié'}
                {item.chargeId && ` · charge ${item.chargeId}`}
              </p>
              {item.proof && (
                <details className="rounded border border-border/60 bg-background/60 px-3 py-2">
                  <summary className="cursor-pointer type-size-xs font-semibold text-foreground">
                    Dossier de preuve (dates, email, historique d&apos;usage) — rien n&apos;est
                    envoyé à Stripe
                  </summary>
                  <div className="mt-2 space-y-1 type-size-xs text-muted-foreground">
                    <p>
                      Email : {item.proof.accountEmail || '—'} · compte créé le{' '}
                      {fmtDate(item.proof.accountCreatedAt)}
                    </p>
                    <p>
                      Usage : {item.proof.usage.readingSessions} lecture(s),{' '}
                      {item.proof.usage.likes} like(s), {item.proof.usage.bookmarks} favori(s),{' '}
                      {item.proof.usage.highlights} surlignage(s)
                      {item.proof.usage.lastActivityAt
                        ? ` · dernière activité ${fmtDate(item.proof.usage.lastActivityAt)}`
                        : ''}
                    </p>
                    <p>
                      Octrois : {item.proof.grants.length} · abonnements lecteur :{' '}
                      {item.proof.subscriptions.length}
                    </p>
                    <Button
                      variant="outline"
                      size="auto"
                      spacing="sm"
                      onClick={() => void copyProof(item)}
                      className="mt-1 inline-flex items-center rounded-full border-border bg-card py-1 text-xs font-semibold hover:bg-muted"
                    >
                      <Copy className="size-3.5" />
                      Copier le dossier JSON
                    </Button>
                  </div>
                </details>
              )}
              {item.resolvedAt ? (
                <p className="type-size-xs text-muted-foreground">
                  Réglé le {fmtDate(item.resolvedAt)}
                  {item.resolutionNote && ` · ${item.resolutionNote}`}
                </p>
              ) : canWrite ? (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Input
                    value={notes[item.id] ?? ''}
                    onChange={(e) => setNotes((prev) => ({ ...prev, [item.id]: e.target.value }))}
                    placeholder="Note de résolution (ex. preuve envoyée, remboursé…)"
                    className="min-w-[220px] flex-1 rounded-xl border border-border bg-background px-3 py-1.5 text-xs outline-none"
                  />
                  <Button
                    variant="outline"
                    size="auto"
                    spacing="md"
                    loading={loadingId === item.id}
                    onClick={() => void resolve(item)}
                    className="items-center rounded-full border-border bg-card px-3 py-1.5 text-xs font-semibold hover:bg-muted"
                  >
                    Marquer réglé
                  </Button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

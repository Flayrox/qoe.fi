'use client';

// =====================================================================
// ⏸️ PausedSubscribersPanel — abonnés newsletter en pause pour inactivité
// =====================================================================
// Politique sans suivi d'ouverture : rappel après 6 mois sans activité,
// mise en pause automatique 30 jours plus tard sans réaction. L'admin
// voit qui est en pause et peut réactiver un abonné (action auditée).
// =====================================================================

import { useRouter } from 'next/navigation';
import { MailX, RotateCcw } from 'lucide-react';
import { Button } from '@qoe/ui/button';
import { QueueEmpty } from '@/components/queue/QueueEmpty';
import { StatusPill } from '@/components/queue/StatusPill';
import { useStaffAction } from '@/components/queue/useStaffAction';
import { reactivateSubscriberAction } from '@/lib/admin-subscription-actions';
import type { PausedSubscriberItem } from '@/lib/admin-data';
import { useServerState } from '@/lib/use-server-state';
import { formatDateTime } from '@qoe/formatters';

function fmtDate(iso: string | null): string {
  if (!iso) return '—';
  return formatDateTime(iso, undefined, 'fr-FR');
}

export function PausedSubscribersPanel({
  items: initialItems,
  total,
  canWrite,
}: {
  items: PausedSubscriberItem[];
  total: number;
  canWrite: boolean;
}) {
  const router = useRouter();
  const [items, setItems] = useServerState(initialItems);
  const { loadingId, run } = useStaffAction<string>();

  const reactivate = async (item: PausedSubscriberItem) => {
    const res = await run(item.id, () => reactivateSubscriberAction({ id: item.id }), {
      ok: `Abonné réactivé : ${item.email}`,
    });
    if (!res) return;
    setItems((prev) => prev.filter((it) => it.id !== item.id));
    router.refresh();
  };

  return (
    <section id="paused-subscribers" className="space-y-3 rounded-lg border border-border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="inline-flex items-center gap-2 text-sm font-semibold text-foreground">
          <MailX className="size-4" />
          Abonnés en pause (inactivité)
        </h2>
        {items.length > 0 ? (
          <StatusPill tone="hot">
            {total > items.length ? `${items.length} sur ${total}` : items.length} en pause
          </StatusPill>
        ) : (
          <StatusPill tone="muted">Aucun abonné en pause</StatusPill>
        )}
      </div>

      <p className="type-size-xs text-muted-foreground leading-relaxed">
        Sans activité connue (connexion, lecture, clic) pendant 6 mois, un abonné reçoit un e-mail
        de rappel. S&apos;il ne réagit pas dans les 30 jours, son abonnement est mis en pause
        automatiquement : plus aucun envoi, sans suppression de l&apos;adresse. Réactiver relance
        les envois immédiatement.
      </p>

      {items.length === 0 ? (
        <QueueEmpty
          title="Aucun abonné en pause"
          hint="Les abonnés sans activité depuis longtemps apparaissent ici après le rappel et le délai de 30 jours."
        />
      ) : (
        <ul className="space-y-3">
          {items.map((item) => (
            <li key={item.id} className="space-y-2 rounded-lg border border-border p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-foreground">{item.email}</span>
                <StatusPill tone="muted">{item.publisherName || item.publisherId}</StatusPill>
                {item.locale ? (
                  <span className="type-size-xs uppercase text-muted-foreground">
                    {item.locale}
                  </span>
                ) : null}
              </div>
              <p className="type-size-xs text-muted-foreground">
                Mis en pause le {fmtDate(item.pausedAt)} · dernière activité{' '}
                {fmtDate(item.lastActivityAt)} · rappel envoyé{' '}
                {fmtDate(item.inactivityReminderSentAt)}
              </p>
              <p className="type-size-xs text-muted-foreground">
                Abonnement confirmé le {fmtDate(item.confirmedAt)}
                {item.publisherId ? ` · média ${item.publisherId}` : ''}
              </p>
              {canWrite ? (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Button
                    variant="outline"
                    size="auto"
                    spacing="md"
                    loading={loadingId === item.id}
                    onClick={() => void reactivate(item)}
                    className="items-center rounded-full border-border bg-card px-3 py-1.5 text-xs font-semibold hover:bg-muted"
                  >
                    <RotateCcw className="size-3.5" />
                    Réactiver
                  </Button>
                </div>
              ) : (
                <p className="type-size-xs text-muted-foreground">Lecture seule.</p>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

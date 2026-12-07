import React from 'react';
import { getAdminDeliveries, getAdminOutboxMetrics } from '@/lib/admin-data';
import { getGlobalAnnouncementAction, listPlacementsAdminAction } from '@/lib/admin-aux-actions';
import { DeliveryTable, type DeliveryRow } from './DeliveryTable';
import { BroadcastAnnouncementConsole } from './BroadcastAnnouncementConsole';
import { PlacementsManager } from './PlacementsManager';
import { OutboxObservabilityConsole } from './OutboxObservabilityConsole';
import { getAdminIdentity, requireCapability } from '@/lib/admin-identity';
import { MetricChips } from '@/components/shell/MetricChips';
import { UnavailableNotice } from '@/components/shell/UnavailableNotice';

export default async function AdminNotificationsPage() {
  requireCapability(await getAdminIdentity(), 'admin.deliveries.read');
  const [deliveriesData, announcement, placements, outboxMetrics] = await Promise.all([
    getAdminDeliveries(),
    getGlobalAnnouncementAction(),
    listPlacementsAdminAction(),
    getAdminOutboxMetrics(),
  ]);
  const { counts, total: totalCount, deliveries } = deliveriesData;

  const rows: DeliveryRow[] = deliveries.map((delivery) => ({
    id: delivery.id,
    recipient: delivery.recipient,
    status: delivery.status,
    channel: delivery.channel,
    attempts: delivery.attempts,
    provider: delivery.provider,
    lastError: delivery.lastError,
    createdAt: delivery.createdAt,
    notification: {
      type: delivery.notification.type,
      articleTitle: delivery.notification.articleTitle || null,
    },
  }));

  const queued = counts.QUEUED || 0;
  const sent = counts.SENT || 0;
  const failed = counts.FAILED || 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
        <div>
          <h1 className="text-[15px] font-semibold tracking-tight text-foreground">
            Outbox & livraisons
          </h1>
          <p className="type-size-sm text-muted-foreground">
            Supervision des e-mails transactionnels et de l’outbox événementielle · relance unitaire
            et audit.
          </p>
        </div>
        <MetricChips
          items={[
            {
              label: 'En attente',
              value: queued,
              tone: queued > 0 ? 'warn' : 'default',
            },
            {
              label: 'Envoyées',
              value: sent,
              tone: 'default',
            },
            {
              label: 'En échec',
              value: failed,
              tone: failed > 0 ? 'danger' : 'default',
            },
            {
              label: 'Total',
              value: totalCount,
              tone: 'default',
            },
          ]}
        />
      </div>

      {outboxMetrics ? (
        <OutboxObservabilityConsole metrics={outboxMetrics} />
      ) : (
        <section
          role="status"
          className="space-y-1 rounded-lg border border-destructive/30 bg-destructive/5 p-4 type-size-sm text-foreground"
        >
          <p className="font-semibold">Mesures d’outbox indisponibles</p>
          <p className="text-muted-foreground">
            L’API n’a pas répondu : aucun état de flux n’est affiché. Un « flux nominal » sans
            mesure serait une invention — relancer la lecture une fois l’API rétablie.
          </p>
        </section>
      )}

      <BroadcastAnnouncementConsole initialAnnouncement={announcement} />

      <>
        {placements.ok ? null : <UnavailableNotice what="Les emplacements d'annonce" />}
        <PlacementsManager initialPlacements={placements.ok ? placements.data : []} />
      </>

      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="type-size-md font-semibold text-foreground">Dernières livraisons</h2>
          <span className="type-size-xs text-muted-foreground tabular-nums">
            50 dernières lignes
          </span>
        </div>
        <DeliveryTable rows={rows} />
      </section>
    </div>
  );
}

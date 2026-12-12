'use client';

import { useState, useEffect, useRef, type KeyboardEvent } from 'react';
import {
  useNotificationsInfiniteQuery,
  useMarkNotificationsAsReadMutation,
  useUnreadNotificationCountQuery,
  type NotificationFilter,
} from '@qoe/sdk';
import { CheckCheck, BellOff, Loader2, ChevronDown } from 'lucide-react';
import { NotificationItem } from './NotificationItem';
import { useRealtimeNotificationSync } from './useRealtimeNotificationSync';
import { Button } from '../primitives/button/button';
import { cn } from '@qoe/utils/cn';
import { t } from '@lingui/core/macro';

const TABS: Array<{ id: NotificationFilter; label: () => string }> = [
  { id: 'all', label: () => t`Toutes` },
  { id: 'mentions', label: () => t`Mentions` },
  { id: 'replies', label: () => t`Réponses` },
  { id: 'likes', label: () => t`J'aime` },
  { id: 'collaborations', label: () => t`Collaborations` },
];

interface NotificationListProps {
  /** Accepte/refuse une demande d'abonnement depuis la notification. */
  onFollowRequestDecision?: (
    requestId: string,
    decision: 'accept' | 'reject'
  ) => void | Promise<void>;
}

export function NotificationList({ onFollowRequestDecision }: NotificationListProps = {}) {
  const [filter, setFilter] = useState<NotificationFilter>('all');
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const { data, isLoading, fetchNextPage, hasNextPage, isFetchingNextPage, refetch } =
    useNotificationsInfiniteQuery(filter);
  const notifications = (data?.pages ?? [])
    .flatMap((p) => p?.notifications ?? [])
    .filter((n): n is NonNullable<typeof n> => Boolean(n && n.id));
  const { data: unreadCount = 0, refetch: refetchUnread } = useUnreadNotificationCountQuery();
  const { mutate: markAsRead, isPending: isMarkingRead } = useMarkNotificationsAsReadMutation();
  const autoMarkedRef = useRef(false);
  const unreadCountRef = useRef(0);
  const markAsReadRef = useRef(markAsRead);
  useEffect(() => {
    markAsReadRef.current = markAsRead;
  }, [markAsRead]);

  // 🔔 Dès l'ouverture du panneau, tout marquer comme lu (une seule fois par
  // visite) pour que le badge de la sidebar disparaisse — les notifications
  // restent dans la liste.
  useEffect(() => {
    if (autoMarkedRef.current || unreadCount <= 0) return;
    autoMarkedRef.current = true;
    markAsRead(undefined);
  }, [unreadCount, markAsRead]);

  useEffect(() => {
    unreadCountRef.current = unreadCount;
  }, [unreadCount]);

  // 🔔 À la fermeture du panneau : marquer comme lu ce qui est arrivé pendant
  // la visite, pour que le badge ne réapparaisse que pour les nouvelles
  // notifications reçues après être revenu sur le fil.
  useEffect(() => {
    return () => {
      if (unreadCountRef.current > 0) {
        markAsReadRef.current(undefined);
      }
    };
  }, []);

  // 📡 Realtime : reçoit les INSERT/UPDATE de Notification en direct
  // (badge non-lu + liste) — canal filtré par recipientId.
  useRealtimeNotificationSync();

  const handleMarkAllRead = () => {
    markAsRead(undefined);
  };

  const handleMarkOneRead = (ids: string[]) => {
    markAsRead(ids);
  };

  const handleFollowRequestDecision = async (requestId: string, decision: 'accept' | 'reject') => {
    if (!onFollowRequestDecision) return;
    await onFollowRequestDecision(requestId, decision);
    // La décision change la liste ET le badge : on recharge les deux.
    await Promise.all([refetch(), refetchUnread()]);
  };

  /** Roving tabindex du motif ARIA « tabs » : flèches, Home et End. */
  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let next: number | null = null;
    if (event.key === 'ArrowRight') next = (index + 1) % TABS.length;
    else if (event.key === 'ArrowLeft') next = (index - 1 + TABS.length) % TABS.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = TABS.length - 1;
    if (next === null) return;
    event.preventDefault();
    setFilter(TABS[next].id);
    tabRefs.current[next]?.focus();
  };

  return (
    <div className="w-full">
      {/* Barre d'onglets & Actions */}
      <div className="sticky top-0 z-raised flex items-center justify-between px-4 bg-background/80 backdrop-blur-md border-b border-border">
        {/* F137 — un filtre est un onglet : `role="tab"` + `aria-selected`
            disent à l'assistance technique lequel est actif, ce que cinq
            boutons muets ne pouvaient pas faire. */}
        <div
          role="tablist"
          aria-label={t`Filtrer les notifications`}
          aria-busy={isLoading}
          className="flex gap-1 overflow-x-auto no-scrollbar"
        >
          {TABS.map((tab, index) => (
            <Button
              key={tab.id}
              ref={(node) => {
                tabRefs.current[index] = node;
              }}
              type="button"
              role="tab"
              id={`notification-tab-${tab.id}`}
              aria-selected={filter === tab.id}
              aria-controls="notification-panel"
              tabIndex={filter === tab.id ? 0 : -1}
              onClick={() => setFilter(tab.id)}
              onKeyDown={(event) => handleTabKeyDown(event, index)}
              variant="link"
              className={cn(
                'justify-center rounded-none border-b-2 px-4 py-3 text-center text-sm font-medium whitespace-nowrap',
                filter === tab.id
                  ? 'border-primary text-foreground font-semibold'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              )}
            >
              {tab.label()}
            </Button>
          ))}
        </div>

        {/* Le libellé visible disparaît sous `sm` : le nom accessible doit
            rester disponible, un `title` ne suffit pas au clavier/AT. */}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={handleMarkAllRead}
          disabled={isMarkingRead}
          className="shrink-0 rounded-full px-3 text-muted-foreground"
          aria-label={t`Tout marquer comme lu`}
          title={t`Tout marquer comme lu`}
        >
          <CheckCheck className="size-3.5 text-primary" strokeWidth={1.5} />
          <span className="hidden sm:inline">{t`Tout marquer comme lu`}</span>
        </Button>
      </div>

      {/* Panneau de résultats — relié à l'onglet actif. */}
      <div role="tabpanel" id="notification-panel" aria-labelledby={`notification-tab-${filter}`}>
        {/* État de chargement */}
        {isLoading ? (
          <div className="flex flex-col items-center justify-center p-12 text-muted-foreground">
            <Loader2 className="size-6 animate-spin mb-2 text-primary" />
            <p className="text-sm">{t`Chargement de vos notifications...`}</p>
          </div>
        ) : notifications.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-16 text-center text-muted-foreground">
            <div className="p-4 bg-muted/50 rounded-full mb-3">
              <BellOff className="size-8 text-muted-foreground/60" strokeWidth={1.5} />
            </div>
            <h3 className="font-semibold text-foreground text-base mb-1">
              {t`Aucune notification pour le moment`}
            </h3>
            <p className="text-sm max-w-xs text-muted-foreground">
              {filter === 'all'
                ? t`Lorsque d'autres membres aimeront vos pensées, vous répondront ou s'abonneront, les alertes apparaîtront ici.`
                : t`Aucune notification de type "${filter}" trouvée.`}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-border">
            {notifications.map((notif) => (
              <NotificationItem
                key={notif.id}
                notification={notif}
                onMarkRead={handleMarkOneRead}
                onFollowRequestDecision={
                  onFollowRequestDecision ? handleFollowRequestDecision : undefined
                }
              />
            ))}
          </div>
        )}
      </div>

      {/* Charger plus (pagination) */}
      {hasNextPage && (
        <div className="flex justify-center py-4">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => fetchNextPage()}
            disabled={isFetchingNextPage}
            loading={isFetchingNextPage}
            className="rounded-lg px-4 text-muted-foreground"
          >
            {!isFetchingNextPage && <ChevronDown strokeWidth={1.5} />}
            {t`Charger plus`}
          </Button>
        </div>
      )}
    </div>
  );
}

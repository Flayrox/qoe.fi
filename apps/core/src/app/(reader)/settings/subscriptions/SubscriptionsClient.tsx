'use client';

import { useEffect, useState } from 'react';
import { t } from '@lingui/core/macro';
import { Check, Mail, RotateCcw } from 'lucide-react';
import { Avatar } from '@qoe/ui/avatar';
import { Badge } from '@qoe/ui/badge';
import { Button } from '@qoe/ui/button';
import { EmptyState } from '@qoe/ui/empty-state';
import { Skeleton } from '@qoe/ui/skeleton';
import { Switch } from '@qoe/ui/switch';
import {
  deleteMySubscriptionAction,
  listMySubscriptionsAction,
  updateMySubscriptionAction,
  type ReaderSubscriptionItem,
} from '@qoe/sdk/actions/tenant';

function resolvePublisherMeta(item: ReaderSubscriptionItem) {
  const name = item.publisher?.name || item.publisherName || t`Publication`;
  const logoUrl = item.publisher?.logoUrl ?? item.publisherLogoUrl ?? null;
  const type = item.publisher?.type ?? item.publisherType ?? 'PERSONAL';
  const handle =
    item.publisher?.subdomain ||
    item.publisherSubdomain ||
    item.publisher?.slug ||
    item.publisherSlug ||
    null;

  return {
    name,
    logoUrl,
    isMedia: type === 'MEDIA',
    handle,
  };
}

export function SubscriptionsClient() {
  const [subscriptions, setSubscriptions] = useState<ReaderSubscriptionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const showFeedback = (type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => {
      setFeedback((cur) => (cur?.text === text ? null : cur));
    }, 3500);
  };

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setLoadError(null);
      const res = await listMySubscriptionsAction();
      if (cancelled) return;
      if (res.ok) {
        setSubscriptions(res.data?.subscriptions ?? []);
      } else {
        setLoadError(res.error?.message || t`Impossible de charger vos abonnements.`);
      }
      setLoading(false);
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleToggleReceive = async (item: ReaderSubscriptionItem, receiveArticles: boolean) => {
    setBusyId(item.id);
    const previous = item.receiveArticles;
    setSubscriptions((cur) => cur.map((s) => (s.id === item.id ? { ...s, receiveArticles } : s)));

    const res = await updateMySubscriptionAction({
      id: item.id,
      receiveArticles,
      isActive: true,
    });

    if (res.ok) {
      const nextReceive = res.data?.receiveArticles ?? receiveArticles;
      const nextActive = res.data?.isActive ?? true;
      setSubscriptions((cur) =>
        cur.map((s) =>
          s.id === item.id ? { ...s, receiveArticles: nextReceive, isActive: nextActive } : s
        )
      );
      showFeedback(
        'ok',
        receiveArticles ? t`Réception par e-mail activée.` : t`Réception par e-mail mise en pause.`
      );
    } else {
      setSubscriptions((cur) =>
        cur.map((s) => (s.id === item.id ? { ...s, receiveArticles: previous } : s))
      );
      showFeedback('err', res.error?.message || t`Impossible de mettre à jour cet abonnement.`);
    }
    setBusyId(null);
  };

  const handleUnsubscribe = async (item: ReaderSubscriptionItem) => {
    setBusyId(item.id);
    const res = await deleteMySubscriptionAction(item.id);
    if (res.ok) {
      setSubscriptions((cur) =>
        cur.map((s) => (s.id === item.id ? { ...s, isActive: false, receiveArticles: false } : s))
      );
      showFeedback('ok', t`Désabonnement effectué.`);
    } else {
      showFeedback('err', res.error?.message || t`Impossible de vous désabonner pour le moment.`);
    }
    setBusyId(null);
  };

  const handleReactivate = async (item: ReaderSubscriptionItem) => {
    setBusyId(item.id);
    const res = await updateMySubscriptionAction({
      id: item.id,
      receiveArticles: true,
      isActive: true,
    });
    if (res.ok) {
      const nextActive = res.data?.isActive ?? true;
      const nextReceive = res.data?.receiveArticles ?? true;
      setSubscriptions((cur) =>
        cur.map((s) =>
          s.id === item.id ? { ...s, isActive: nextActive, receiveArticles: nextReceive } : s
        )
      );
      showFeedback('ok', t`Abonnement réactivé.`);
    } else {
      showFeedback('err', res.error?.message || t`Impossible de réactiver cet abonnement.`);
    }
    setBusyId(null);
  };

  const activeSubscriptions = subscriptions.filter((s) => s.isActive);
  const inactiveSubscriptions = subscriptions.filter((s) => !s.isActive);

  return (
    <div className="space-y-5">
      <div className="mb-6 border-b border-border pb-5">
        <h2 className="text-2xl font-bold tracking-tight">{t`Mes newsletters`}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {t`Choisissez les publications que vous recevez par e-mail ou désabonnez-vous en un clic.`}
        </p>
      </div>

      {feedback && (
        <div
          role={feedback.type === 'err' ? 'alert' : 'status'}
          className={
            feedback.type === 'ok'
              ? 'flex items-center gap-2 rounded-xl border border-success/20 bg-success/10 px-4 py-3 text-sm text-success-text'
              : 'flex items-center gap-2 rounded-xl border border-destructive/20 bg-destructive/10 px-4 py-3 text-sm text-destructive-text'
          }
        >
          {feedback.type === 'ok' && <Check className="size-4 shrink-0" />}
          <span>{feedback.text}</span>
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          <Skeleton shape="block" className="h-20 rounded-xl" />
          <Skeleton shape="block" className="h-20 rounded-xl" />
          <Skeleton shape="block" className="h-20 rounded-xl" />
        </div>
      ) : loadError ? (
        <div
          role="alert"
          className="rounded-xl border border-destructive/25 bg-destructive/5 p-5 text-center"
        >
          <p className="text-sm text-destructive-text">{loadError}</p>
        </div>
      ) : subscriptions.length === 0 ? (
        <EmptyState
          icon={<Mail />}
          title={t`Aucun abonnement aux newsletters`}
          description={t`Lorsque vous vous abonnez à la newsletter d'un auteur ou d'un média sur qoefi, vous pourrez la gérer ici.`}
        />
      ) : (
        <div className="space-y-6">
          <section className="space-y-3" aria-label={t`Abonnements actifs`}>
            {activeSubscriptions.length === 0 ? (
              <EmptyState
                variant="framed"
                icon={<Mail />}
                title={t`Aucune newsletter active`}
                description={t`Vous pouvez réactiver l'un de vos anciens abonnements ci-dessous.`}
              />
            ) : (
              activeSubscriptions.map((item) => {
                const { name, logoUrl, isMedia, handle } = resolvePublisherMeta(item);
                const isBusy = busyId === item.id;
                return (
                  <div
                    key={item.id}
                    className="flex flex-col gap-4 rounded-xl border border-border/60 p-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar
                        name={name}
                        src={logoUrl}
                        size="md"
                        className={isMedia ? 'rounded-xl' : undefined}
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate text-sm font-semibold text-foreground">{name}</p>
                          {isMedia && (
                            <Badge variant="soft" tone="brand" size="xs" shape="pill">
                              {t`Média`}
                            </Badge>
                          )}
                        </div>
                        {handle && (
                          <p className="truncate text-xs text-muted-foreground">@{handle}</p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 sm:shrink-0">
                      <Switch
                        size="sm"
                        isSelected={item.receiveArticles}
                        isDisabled={isBusy}
                        onChange={(checked) => void handleToggleReceive(item, checked)}
                        label={
                          <span className="text-xs font-medium">{t`Recevoir par e-mail`}</span>
                        }
                      />
                      <Button
                        type="button"
                        variant="outline"
                        tone="danger"
                        size="xs"
                        disabled={isBusy}
                        onClick={() => void handleUnsubscribe(item)}
                      >
                        {t`Se désabonner`}
                      </Button>
                    </div>
                  </div>
                );
              })
            )}
          </section>

          {inactiveSubscriptions.length > 0 && (
            <section className="space-y-3 pt-2" aria-label={t`Désabonnés`}>
              <h3 className="text-sm font-semibold text-muted-foreground">{t`Désabonnés`}</h3>
              <div className="space-y-2.5">
                {inactiveSubscriptions.map((item) => {
                  const { name, logoUrl, isMedia, handle } = resolvePublisherMeta(item);
                  const isBusy = busyId === item.id;
                  return (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-border/40 bg-muted/20 p-3.5"
                    >
                      <div className="flex min-w-0 items-center gap-3 opacity-80">
                        <Avatar
                          name={name}
                          src={logoUrl}
                          size="sm"
                          className={isMedia ? 'rounded-lg' : undefined}
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="truncate text-sm font-medium text-foreground">{name}</p>
                            {isMedia && (
                              <Badge variant="soft" tone="neutral" size="xs" shape="pill">
                                {t`Média`}
                              </Badge>
                            )}
                          </div>
                          {handle && (
                            <p className="truncate text-xs text-muted-foreground">@{handle}</p>
                          )}
                        </div>
                      </div>

                      <Button
                        type="button"
                        variant="soft"
                        tone="brand"
                        size="xs"
                        disabled={isBusy}
                        onClick={() => void handleReactivate(item)}
                      >
                        <RotateCcw className="size-3.5" />
                        <span>{t`Réactiver`}</span>
                      </Button>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

'use client';

import React, { useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { grantSubscriptionAction, revokeSubscriptionGrantAction } from '@qoe/sdk/actions/admin';
import { Select } from '@qoe/ui/select';
import { QueueEmpty } from '@/components/queue/QueueEmpty';
import { StatusPill } from '@/components/queue/StatusPill';
import { useStaffAction } from '@/components/queue/useStaffAction';
import type { SubscriptionGrantItem } from '@/lib/admin-data';
import {
  searchSubscriptionAccountsAction,
  type SubscriptionAccountSearchItem,
} from '@/lib/admin-subscription-actions';
import { useRouter } from 'next/navigation';
import { useServerState } from '@/lib/use-server-state';
import { Button } from '@qoe/ui/button';
import { Input } from '@qoe/ui/input';
import { formatDateTime } from '@qoe/formatters';

interface GrantsManagerProps {
  initialItems: SubscriptionGrantItem[];
}

const inputCls =
  'w-full text-xs px-3 py-2 rounded-xl border border-border bg-background outline-none';

function fmtDate(iso: string | null): string {
  if (!iso) return '—';
  return formatDateTime(iso);
}

const DURATION_DAYS: Record<string, number> = {
  '7': 7,
  '30': 30,
  '90': 90,
  '365': 365,
};

export function GrantsManager({ initialItems }: GrantsManagerProps) {
  const router = useRouter();
  const [items, setItems] = useServerState<SubscriptionGrantItem[]>(initialItems);
  const { loadingId, run: staffRun } = useStaffAction<string>();
  const [showNew, setShowNew] = useState(false);
  const [subjectType, setSubjectType] = useState('publication');
  const [subjectId, setSubjectId] = useState('');
  const [accountLabel, setAccountLabel] = useState('');
  const [accountQuery, setAccountQuery] = useState('');
  const [accountResults, setAccountResults] = useState<SubscriptionAccountSearchItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [plan, setPlan] = useState('pro');
  const [duration, setDuration] = useState('30');
  const [startsAt, setStartsAt] = useState('');
  const [endsAt, setEndsAt] = useState('');
  const [note, setNote] = useState('');

  const refresh = () => router.refresh();

  // datetime-local → RFC3339 (UTC). Vide = défaut backend (maintenant / sans fin).
  const toRFC = (v: string): string => (v ? new Date(v).toISOString() : '');

  const changeSubjectType = (value: string) => {
    setSubjectType(value);
    setPlan(value === 'user' ? 'plus' : 'pro');
  };

  const searchAccounts = async () => {
    setSearching(true);
    try {
      const res = await searchSubscriptionAccountsAction({ q: accountQuery });
      setAccountResults(res.ok ? (res.items ?? []) : []);
    } finally {
      setSearching(false);
    }
  };

  const pickAccount = (account: SubscriptionAccountSearchItem) => {
    setSubjectId(account.id);
    setAccountLabel(`${account.email}${account.username ? ` (@${account.username})` : ''}`);
    setAccountResults([]);
  };

  const computedEndsAt = (): string => {
    if (plan !== 'plus' || subjectType !== 'user') return toRFC(endsAt);
    if (duration === 'custom') return toRFC(endsAt);
    const days = DURATION_DAYS[duration];
    if (!days) return toRFC(endsAt);
    const start = startsAt ? new Date(startsAt) : new Date();
    return new Date(start.getTime() + days * 24 * 60 * 60 * 1000).toISOString();
  };

  const isManualPlus = subjectType === 'user' && plan === 'plus';
  const canSubmit =
    subjectId.trim().length > 0 &&
    (!isManualPlus || (note.trim().length > 0 && computedEndsAt().length > 0));

  const grant = async () => {
    const res = await staffRun(
      'new',
      () =>
        grantSubscriptionAction({
          subjectType,
          subjectId: subjectId.trim(),
          plan,
          startsAt: toRFC(startsAt),
          endsAt: computedEndsAt(),
          note: note.trim(),
        }),
      { ok: 'Palier octroyé' }
    );
    if (res) {
      setShowNew(false);
      setSubjectId('');
      setAccountLabel('');
      setAccountQuery('');
      setAccountResults([]);
      setStartsAt('');
      setEndsAt('');
      setNote('');
      refresh();
    }
  };

  const revoke = async (item: SubscriptionGrantItem) => {
    const res = await staffRun(item.id, () => revokeSubscriptionGrantAction({ grantId: item.id }), {
      ok: 'Droit révoqué (fin immédiate)',
    });
    if (res) {
      setItems((prev) => prev.map((it) => (it.id === item.id ? { ...it, effective: false } : it)));
    }
  };

  const renderItem = (item: SubscriptionGrantItem) => (
    <div key={item.id} className="bg-card border border-border rounded-lg p-5 shadow-sm">
      <div className="flex flex-col lg:flex-row gap-4 lg:items-start justify-between">
        <div className="flex-1 min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill tone={item.effective ? 'hot' : 'muted'}>
              {item.effective ? 'Effectif' : 'Inactif'}
            </StatusPill>
            <StatusPill>{item.plan === 'pro' ? 'Pro' : 'Plus'}</StatusPill>
            <StatusPill>{item.source === 'stripe' ? 'Stripe' : 'Manuel'}</StatusPill>
            <code className="type-size-xs text-muted-foreground tabular-nums truncate max-w-full">
              {item.subjectType}:{item.subjectId}
            </code>
          </div>
          <p className="type-size-xs text-muted-foreground">
            du {fmtDate(item.startsAt)} au {fmtDate(item.endsAt)} · par {item.grantedBy}
            {item.note && ` · ${item.note}`}
          </p>
        </div>
        {item.effective && (
          <Button
            variant="outline"
            size="auto"
            spacing="md"
            loading={loadingId === item.id}
            onClick={() => void revoke(item)}
            className="items-center rounded-full border-border bg-card py-1.5 text-xs font-semibold hover:bg-muted leading-[16px] justify-normal"
          >
            Révoquer
          </Button>
        )}
      </div>
    </div>
  );

  const activeItems = items.filter((item) => item.effective);
  const historyItems = items.filter((item) => !item.effective);

  return (
    <div className="space-y-6 text-foreground font-sans">
      <div>
        <Button
          variant="solid"
          size="auto"
          onClick={() => setShowNew((v) => !v)}
          spacing="lg"
          className="items-center rounded-xl bg-foreground py-2 text-xs font-bold text-background leading-[16px] justify-normal"
          iconSize="xs"
        >
          <Plus />
          Octroyer un palier
        </Button>
        {showNew && (
          <div className="mt-3 bg-card border border-border rounded-lg p-5 shadow-sm space-y-2">
            <div className="grid gap-2 md:grid-cols-2">
              <Select
                label="Type de sujet"
                hideLabel
                size="sm"
                value={subjectType}
                onValueChange={changeSubjectType}
                options={[
                  { id: 'publication', label: 'Média (publisher)' },
                  { id: 'user', label: 'Lecteur (compte)' },
                ]}
              />
              <Select
                label="Formule offerte"
                hideLabel
                size="sm"
                value={plan}
                onValueChange={setPlan}
                options={[
                  { id: 'pro', label: 'Pro (médias + avantages lecteur)' },
                  { id: 'plus', label: 'Plus (lecteur)' },
                ]}
              />
            </div>
            {subjectType === 'user' && (
              <div className="space-y-2">
                <div className="flex gap-2">
                  <Input
                    value={accountQuery}
                    onChange={(e) => setAccountQuery(e.target.value)}
                    placeholder="Rechercher un compte (email, pseudo)…"
                    className={inputCls}
                  />
                  <Button
                    variant="outline"
                    size="auto"
                    spacing="md"
                    loading={searching}
                    disabled={accountQuery.trim().length < 2}
                    onClick={() => void searchAccounts()}
                    className="items-center rounded-xl border-border bg-card px-3 py-2 text-xs font-semibold hover:bg-muted"
                  >
                    <Search className="size-3.5" />
                    Chercher
                  </Button>
                </div>
                {accountResults.length > 0 && (
                  <ul className="divide-y divide-border/60 rounded-lg border border-border">
                    {accountResults.map((account) => (
                      <li key={account.id}>
                        <Button
                          type="button"
                          variant="ghost"
                          size="auto"
                          spacing="md"
                          onClick={() => pickAccount(account)}
                          className="w-full flex-wrap justify-between py-2 text-left text-xs font-normal"
                        >
                          <span className="font-medium text-foreground">{account.email}</span>
                          <span className="text-muted-foreground">
                            {account.username
                              ? `@${account.username}`
                              : account.name || account.role}
                          </span>
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
                {accountLabel && (
                  <p className="type-size-xs text-muted-foreground">
                    Compte sélectionné : <span className="text-foreground">{accountLabel}</span>
                  </p>
                )}
              </div>
            )}
            <Input
              value={subjectId}
              onChange={(e) => setSubjectId(e.target.value)}
              placeholder="Identifiant du sujet (id publication ou compte)…"
              className={inputCls}
            />
            <div className="grid gap-2 md:grid-cols-2">
              <label className="type-size-xs text-muted-foreground space-y-1 block">
                Début (vide = maintenant)
                <Input
                  type="datetime-local"
                  value={startsAt}
                  onChange={(e) => setStartsAt(e.target.value)}
                  className={inputCls}
                />
              </label>
              {isManualPlus ? (
                <Select
                  label="Durée de l'accès Plus"
                  size="sm"
                  value={duration}
                  onValueChange={setDuration}
                  options={[
                    { id: '7', label: '7 jours' },
                    { id: '30', label: '30 jours' },
                    { id: '90', label: '90 jours' },
                    { id: '365', label: '1 an' },
                    { id: 'custom', label: 'Date de fin personnalisée' },
                  ]}
                />
              ) : (
                <label className="type-size-xs text-muted-foreground space-y-1 block">
                  Fin (vide = sans fin)
                  <Input
                    type="datetime-local"
                    value={endsAt}
                    onChange={(e) => setEndsAt(e.target.value)}
                    className={inputCls}
                  />
                </label>
              )}
            </div>
            {isManualPlus && duration === 'custom' && (
              <label className="type-size-xs text-muted-foreground space-y-1 block">
                Date de fin
                <Input
                  type="datetime-local"
                  value={endsAt}
                  onChange={(e) => setEndsAt(e.target.value)}
                  className={inputCls}
                />
              </label>
            )}
            <Input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={
                isManualPlus
                  ? 'Motif (obligatoire pour Plus manuel)…'
                  : 'Motif (presse, test, offert…)…'
              }
              maxLength={200}
              className={inputCls}
            />
            <Button
              variant="solid"
              size="auto"
              loading={loadingId === 'new'}
              disabled={!canSubmit}
              onClick={() => void grant()}
              spacing="lg"
              className="items-center rounded-xl bg-foreground py-2 text-xs font-bold text-background leading-[16px] justify-normal"
            >
              Octroyer
            </Button>
          </div>
        )}
      </div>

      {items.length === 0 && !showNew ? (
        <QueueEmpty
          title="Aucun octroi"
          hint="Pro offert, accès programmé, fin datée : tout se tient ici, avec historique."
        />
      ) : (
        <div className="space-y-6">
          <section className="space-y-3">
            <h2 className="text-sm font-semibold text-foreground">Octrois en cours</h2>
            {activeItems.length === 0 ? (
              <p className="type-size-xs text-muted-foreground">Aucun octroi effectif.</p>
            ) : (
              activeItems.map(renderItem)
            )}
          </section>
          <section className="space-y-3">
            <h2 className="text-sm font-semibold text-foreground">Historique</h2>
            {historyItems.length === 0 ? (
              <p className="type-size-xs text-muted-foreground">Aucun octroi passé.</p>
            ) : (
              historyItems.map(renderItem)
            )}
          </section>
        </div>
      )}
    </div>
  );
}

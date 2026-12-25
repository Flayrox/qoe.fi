'use client';

// =====================================================================
// 💳 MonetizationClient — catalogue de formules + portail abonné
// =====================================================================
// Aucun calcul de prix ici : on saisit un montant en euros, la conversion
// en centimes est la seule arithmétique, et le backend valide le reste.
// =====================================================================

import { useState, useTransition } from 'react';
import {
  createCreatorTierAction,
  openBillingPortalAction,
  startStripeConnectAction,
  type BillingTier,
  type CreatorEarnings,
  type StripeConnectStatus,
} from '@qoe/sdk';
import { t } from '@lingui/core/macro';
import { Button } from '@qoe/ui/button';
import { Input } from '@qoe/ui/input';

interface MonetizationClientProps {
  publisherId: string;
  initialTiers: BillingTier[];
  initialError?: string | null;
  initialConnectStatus?: StripeConnectStatus | null;
  initialEarnings?: CreatorEarnings | null;
  /** Retour du parcours hébergé Stripe Connect (?connect=return|refresh). */
  connectReturn?: string;
}

function formatDay(iso: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

function scheduleLabel(schedule: string): string {
  switch (schedule) {
    case 'daily':
      return 'chaque jour ouvré';
    case 'weekly':
      return 'chaque semaine';
    case 'monthly':
      return 'chaque mois';
    case 'manual':
      return 'versements manuels';
    default:
      return 'quand Stripe libère les fonds';
  }
}

function formatEuro(cents: number): string {
  return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(cents / 100);
}

export function MonetizationClient({
  publisherId,
  initialTiers,
  initialError = null,
  initialConnectStatus = null,
  initialEarnings = null,
  connectReturn,
}: MonetizationClientProps) {
  const [tiers, setTiers] = useState<BillingTier[]>(initialTiers);
  const [connectStatus, setConnectStatus] = useState<StripeConnectStatus | null>(
    initialConnectStatus
  );
  const [error, setError] = useState<string | null>(
    connectReturn === 'refresh'
      ? t`Le lien d’inscription Stripe a expiré. Relancez la connexion pour continuer.`
      : initialError
  );
  const [notice, setNotice] = useState<string | null>(
    connectReturn === 'return'
      ? t`Retour de Stripe. Vérifiez ci-dessous si votre compte est prêt à encaisser.`
      : null
  );
  const [isPending, startTransition] = useTransition();
  const [connectPending, startConnectTransition] = useTransition();

  const [name, setName] = useState('');
  const [priceEuro, setPriceEuro] = useState('5');
  const [description, setDescription] = useState('');

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setNotice(null);

    const cents = Math.round(Number.parseFloat(priceEuro.replace(',', '.')) * 100);
    if (!name.trim() || !Number.isFinite(cents) || cents <= 0) {
      setError(t`Un nom et un prix mensuel positif sont requis.`);
      return;
    }

    startTransition(async () => {
      const res = await createCreatorTierAction({
        publisherId,
        name: name.trim(),
        description: description.trim(),
        monthlyPriceCents: cents,
      });
      if (!res.ok) {
        setError(res.ok ? null : (res.error?.message ?? t`Création impossible.`));
        return;
      }
      setTiers((current) => [...current, res.data]);
      setName('');
      setDescription('');
      setNotice(t`Formule créée.`);
    });
  };

  const startConnect = () => {
    setError(null);
    setNotice(null);
    startConnectTransition(async () => {
      const res = await startStripeConnectAction({ publisherId });
      if (!res.ok) {
        setError(t`Connexion Stripe indisponible pour le moment.`);
        return;
      }
      window.location.href = res.data.url;
    });
  };

  const openPortal = () => {
    setError(null);
    startTransition(async () => {
      const res = await openBillingPortalAction();
      if (!res.ok) {
        const code = res.error?.code;
        setError(
          code === 'NO_CUSTOMER'
            ? t`Aucun abonnement Stripe sur ce compte pour l’instant.`
            : t`Portail indisponible pour le moment.`
        );
        return;
      }
      window.location.href = res.data.url;
    });
  };

  const connectReady =
    connectStatus?.connected === true &&
    connectStatus.detailsSubmitted &&
    connectStatus.chargesEnabled &&
    connectStatus.payoutsEnabled;
  const connectNeedsOnboarding = connectStatus?.connected === true && !connectReady;

  const earnings = initialEarnings;
  const activeDisputes = (earnings?.disputes ?? []).filter(
    (d) => !['won', 'warning_closed', 'charge_refunded'].includes(d.status.toLowerCase())
  );
  const dashboardUrl =
    earnings?.stripeDashboardUrl ||
    (earnings?.connected ? 'https://connect.stripe.com/express' : '');
  const freeze = earnings?.payoutFreeze ?? null;
  const freezeActive = Boolean(freeze && !freeze.releasedAt);

  return (
    <div className="space-y-8">
      <section className="rounded-2xl border border-border/60 bg-card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-foreground">{t`Revenus`}</h2>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-muted-foreground">
              {t`Ce que vous avez gagné avec vos abonnements, ce que Stripe garde avant le versement, et les remboursements ou litiges en cours. Stripe verse l’argent sur votre compte bancaire selon votre calendrier de versement.`}
            </p>
          </div>
          {earnings && (
            <span className="rounded-full bg-muted px-2 py-0.5 type-size-micro font-semibold text-muted-foreground">
              {t`Commission qoe.fi : 10 % (5 % avec Pro)`}
            </span>
          )}
        </div>

        {!earnings ? (
          <p className="mt-4 text-xs text-muted-foreground">
            {t`Détail des revenus momentanément indisponible.`}
          </p>
        ) : (
          <div className="mt-4 space-y-5">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-border/60 bg-background/60 p-3">
                <p className="type-size-micro font-semibold uppercase tracking-wide text-muted-foreground">
                  {t`Total gagné`}
                </p>
                <p className="mt-1 text-lg font-bold tabular-nums text-foreground">
                  {formatEuro(earnings.totalEarnedCents)}
                </p>
                <p className="mt-1 type-size-micro text-muted-foreground">
                  {t`Net de commission, après remboursements et litiges.`}
                </p>
              </div>
              <div className="rounded-xl border border-border/60 bg-background/60 p-3">
                <p className="type-size-micro font-semibold uppercase tracking-wide text-muted-foreground">
                  {t`En attente de versement`}
                </p>
                <p className="mt-1 text-lg font-bold tabular-nums text-foreground">
                  {formatEuro(earnings.pendingBalanceCents)}
                </p>
                <p className="mt-1 type-size-micro text-muted-foreground">
                  {t`Fonds en cours de validation par Stripe avant le prochain versement.`}
                </p>
              </div>
              <div className="rounded-xl border border-border/60 bg-background/60 p-3">
                <p className="type-size-micro font-semibold uppercase tracking-wide text-muted-foreground">
                  {t`Disponible sur Stripe`}
                </p>
                <p className="mt-1 text-lg font-bold tabular-nums text-foreground">
                  {formatEuro(earnings.availableCents)}
                </p>
                <p className="mt-1 type-size-micro text-muted-foreground">
                  {t`Prêt à être versé sur votre compte bancaire.`}
                </p>
              </div>
            </div>

            {earnings.stripeBalanceError && (
              <p className="rounded-xl border border-border/60 bg-muted/40 p-3 text-xs text-muted-foreground">
                {earnings.stripeBalanceError}
              </p>
            )}

            {freezeActive && freeze && (
              <div
                role="alert"
                className="rounded-xl border border-destructive/20 bg-destructive/10 p-3 text-xs text-destructive-text"
              >
                <p className="font-semibold">{t`Versements en pause`}</p>
                {freeze.status === 'frozen' ? (
                  <p className="mt-1 leading-relaxed">
                    {t`Un litige bancaire (motif : ${freeze.reason || 'inconnu'}, ouvert le ${formatDay(freeze.frozenAt)}) a mis vos versements en pause. Ils reprendront automatiquement si le litige est réglé en votre faveur.`}
                  </p>
                ) : (
                  <p className="mt-1 leading-relaxed">
                    {t`Un litige bancaire a été signalé le ${formatDay(freeze.frozenAt)}. La demande de pause des versements n’a pas pu être appliquée par Stripe : l’équipe qoe.fi est alertée et va vérifier votre compte.`}
                  </p>
                )}
              </div>
            )}

            {!earnings.connected && (
              <p className="rounded-xl border border-border/60 bg-muted/40 p-3 text-xs leading-relaxed text-muted-foreground">
                {t`Connectez votre compte Stripe ci-dessous pour recevoir vos gains. Sans compte connecté, aucun versement n’est possible.`}
              </p>
            )}

            <div className="space-y-2">
              <h3 className="type-size-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {t`Prochains versements`}
              </h3>
              <p className="text-xs text-muted-foreground">
                {t`Calendrier Stripe : ${scheduleLabel(earnings.payoutSchedule)}.`}
              </p>
              {earnings.nextPayouts.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  {t`Aucun versement programmé pour l’instant. Stripe verse les montants disponibles selon le calendrier ci-dessus.`}
                </p>
              ) : (
                <ul className="divide-y divide-border/50">
                  {earnings.nextPayouts.map((payout) => (
                    <li
                      key={payout.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"
                    >
                      <span className="font-semibold tabular-nums text-foreground">
                        {formatEuro(payout.amountCents)}
                      </span>
                      <span className="text-muted-foreground">
                        {payout.status} · arrivée prévue le {formatDay(payout.arrivalDate)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {earnings.connected && dashboardUrl && (
                <a
                  href={dashboardUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex text-xs font-semibold text-primary underline underline-offset-2"
                >
                  {t`Ouvrir mon tableau de bord Stripe`}
                </a>
              )}
            </div>

            <div className="grid gap-5 sm:grid-cols-2">
              <div className="space-y-2">
                <h3 className="type-size-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {t`Remboursements`}
                </h3>
                {earnings.refunds.length === 0 ? (
                  <p className="text-xs text-muted-foreground">{t`Aucun remboursement pour l’instant.`}</p>
                ) : (
                  <ul className="divide-y divide-border/50">
                    {earnings.refunds.map((refund) => (
                      <li key={refund.id} className="py-2 text-xs">
                        <span className="font-semibold tabular-nums text-foreground">
                          {formatEuro(refund.amountCents)}
                        </span>
                        <span className="ml-2 text-muted-foreground">
                          {refund.reason || 'motif inconnu'} · {formatDay(refund.createdAt)} · net
                          retiré {formatEuro(refund.netCents)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="space-y-2">
                <h3 className="type-size-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {t`Litiges`}
                </h3>
                {earnings.disputes.length === 0 ? (
                  <p className="text-xs text-muted-foreground">{t`Aucun litige en cours.`}</p>
                ) : (
                  <ul className="divide-y divide-border/50">
                    {earnings.disputes.map((dispute) => (
                      <li key={dispute.id} className="py-2 text-xs">
                        <span className="font-semibold tabular-nums text-foreground">
                          {formatEuro(dispute.amountCents)}
                        </span>
                        <span className="ml-2 text-muted-foreground">
                          {dispute.reason || 'motif inconnu'} · {dispute.status} · ouvert le{' '}
                          {formatDay(dispute.openedAt)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                {activeDisputes.length > 0 && dashboardUrl && (
                  <a
                    href={dashboardUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex text-xs font-semibold text-primary underline underline-offset-2"
                  >
                    {t`Répondre au litige dans Stripe`}
                  </a>
                )}
              </div>
            </div>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-border/60 bg-card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-foreground">{t`Compte Stripe`}</h2>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-muted-foreground">
              {t`Pour encaisser les abonnements, Stripe doit vérifier votre identité et votre compte bancaire. qoe.fi ne voit ni ne stocke aucune donnée bancaire : l’inscription se fait chez Stripe.`}
            </p>
          </div>
          {connectStatus?.connected ? (
            <span
              className={`rounded-full px-2 py-0.5 type-size-micro font-semibold ${
                connectReady ? 'bg-success/10 text-success-text' : 'bg-muted text-muted-foreground'
              }`}
            >
              {connectReady ? t`Compte actif` : t`À terminer`}
            </span>
          ) : (
            <span className="rounded-full bg-muted px-2 py-0.5 type-size-micro font-semibold text-muted-foreground">
              {t`Non connecté`}
            </span>
          )}
        </div>

        {connectStatus === null ? (
          <p className="mt-4 text-xs text-muted-foreground">
            {t`État du compte Stripe momentanément indisponible.`}
          </p>
        ) : !connectStatus.configured ? (
          <p className="mt-4 rounded-xl border border-border/60 bg-muted/40 p-3 text-xs text-muted-foreground">
            {t`Stripe n’est pas configuré sur cet environnement : la connexion et les paiements sont désactivés.`}
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {connectReady ? (
              <p className="text-xs leading-relaxed text-muted-foreground">
                {t`Votre compte Stripe est actif : vos lecteurs peuvent s’abonner et vous recevez chaque paiement moins la commission qoe.fi (10 %, ou 5 % avec l’offre Pro).`}
              </p>
            ) : connectNeedsOnboarding ? (
              <p className="text-xs leading-relaxed text-muted-foreground">
                {t`Votre compte Stripe est créé mais l’inscription n’est pas terminée. Stripe demande encore des informations (identité, coordonnées bancaires) avant d’activer les paiements.`}
                {connectStatus.requirementsDue.length > 0 &&
                  ` ${t`Éléments demandés par Stripe : ${connectStatus.requirementsDue.length}.`}`}
              </p>
            ) : (
              <p className="text-xs leading-relaxed text-muted-foreground">
                {t`Aucun compte Stripe n’est relié à cette publication. Connectez-le pour pouvoir proposer des abonnements payants ; sans lui, le paiement est refusé proprement.`}
              </p>
            )}
            {!connectReady && (
              <Button
                size="auto"
                spacing="md"
                variant="outline"
                onClick={startConnect}
                disabled={connectPending}
                className="rounded-xl py-2 text-xs font-semibold text-foreground hover:bg-muted leading-[16px] justify-normal inline-block"
              >
                {connectPending
                  ? t`Ouverture de Stripe…`
                  : connectNeedsOnboarding
                    ? t`Reprendre l’inscription Stripe`
                    : t`Connecter Stripe`}
              </Button>
            )}
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-border/60 bg-card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-foreground">{t`Formules`}</h2>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              {t`Ces formules apparaissent sur le paywall de votre publication. Le tarif Stripe mensuel en euros est créé automatiquement et vérifié : il débite exactement le montant affiché.`}
            </p>
          </div>
          <Button
            size="auto"
            spacing="md"
            variant="outline"
            onClick={openPortal}
            disabled={isPending}
            className="rounded-xl py-2 text-xs font-semibold text-foreground hover:bg-muted leading-[16px] justify-normal inline-block"
          >
            {t`Portail de facturation`}
          </Button>
        </div>

        {error && (
          <p
            role="alert"
            className="mt-4 rounded-xl border border-destructive/20 bg-destructive/10 p-3 text-xs text-destructive-text"
          >
            {error}
          </p>
        )}
        {notice && (
          <p className="mt-4 rounded-xl border border-success/20 bg-success/10 p-3 text-xs text-success-text">
            {notice}
          </p>
        )}

        <ul className="mt-5 divide-y divide-border/50">
          {tiers.length === 0 && (
            <li className="py-4 text-xs text-muted-foreground">
              {t`Aucune formule pour l’instant.`}
            </li>
          )}
          {tiers.map((tier) => (
            <li key={tier.id} className="flex flex-wrap items-center justify-between gap-2 py-4">
              <div>
                <p className="text-sm font-semibold text-foreground">{tier.name}</p>
                {tier.description && (
                  <p className="mt-0.5 text-xs text-muted-foreground">{tier.description}</p>
                )}
              </div>
              <div className="flex items-center gap-3">
                <span className="text-sm font-bold tabular-nums text-foreground">
                  {formatEuro(tier.monthlyPriceCents)}
                  <span className="ml-0.5 type-size-micro font-normal text-muted-foreground">
                    {t`/mois`}
                  </span>
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 type-size-micro font-semibold ${
                    tier.stripePriceIdMonthly
                      ? 'bg-success/10 text-success-text'
                      : 'bg-muted text-muted-foreground'
                  }`}
                >
                  {tier.stripePriceIdMonthly ? t`Payable` : t`Tarif Stripe manquant`}
                </span>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-2xl border border-border/60 bg-card p-5">
        <h2 className="text-sm font-semibold text-foreground">{t`Nouvelle formule`}</h2>
        <form onSubmit={submit} className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className="text-xs font-medium text-foreground">
            {t`Nom`}
            <Input
              size="auto"
              spacing="md"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={t`Membre Premium`}
              className="mt-1 w-full rounded-xl border border-border bg-background py-2 text-sm leading-[20px]"
            />
          </label>

          <label className="text-xs font-medium text-foreground">
            {t`Prix mensuel (€)`}
            <Input
              size="auto"
              spacing="md"
              value={priceEuro}
              onChange={(event) => setPriceEuro(event.target.value)}
              inputMode="decimal"
              className="mt-1 w-full rounded-xl border border-border bg-background py-2 text-sm leading-[20px]"
            />
          </label>

          <label className="text-xs font-medium text-foreground sm:col-span-2">
            {t`Description (optionnel)`}
            <Input
              size="auto"
              spacing="md"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder={t`Accès aux archives et aux articles réservés.`}
              className="mt-1 w-full rounded-xl border border-border bg-background py-2 text-sm leading-[20px]"
            />
          </label>

          <div className="sm:col-span-2">
            <Button
              size="auto"
              spacing="lg"
              type="submit"
              variant="solid"
              loading={isPending}
              className="rounded-xl bg-foreground py-2 text-xs font-bold text-background leading-[16px] justify-normal inline-block"
            >
              {isPending ? t`Création…` : t`Créer la formule`}
            </Button>
          </div>
        </form>
      </section>
    </div>
  );
}

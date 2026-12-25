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
  /** Retour du parcours hébergé Stripe Connect (?connect=return|refresh). */
  connectReturn?: string;
}

function formatEuro(cents: number): string {
  return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(cents / 100);
}

export function MonetizationClient({
  publisherId,
  initialTiers,
  initialError = null,
  initialConnectStatus = null,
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

  return (
    <div className="space-y-8">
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

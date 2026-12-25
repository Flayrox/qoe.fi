import React from 'react';
import type { PaymentsOverviewData } from '@/lib/admin-data';
import { formatDateTime } from '@qoe/formatters';

function fmtEuro(cents: number): string {
  return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(cents / 100);
}

function fmtDate(iso: string | null): string {
  if (!iso) return '—';
  return formatDateTime(iso, undefined, 'fr-FR');
}

export function StripePaymentsPanel({ overview }: { overview: PaymentsOverviewData | null }) {
  if (!overview) {
    return (
      <section className="rounded-lg border border-border bg-card p-5">
        <h2 className="text-sm font-semibold text-foreground">Paiements Stripe</h2>
        <p className="mt-1 type-size-xs text-muted-foreground">
          État des paiements indisponible pour le moment.
        </p>
      </section>
    );
  }

  return (
    <section className="rounded-lg border border-border bg-card p-5 space-y-5">
      <div>
        <h2 className="text-sm font-semibold text-foreground">Paiements Stripe</h2>
        <div className="mt-2 flex flex-wrap items-center gap-2 type-size-xs">
          <span
            className={`rounded-full px-2 py-0.5 font-semibold ${
              overview.stripeConfigured
                ? 'bg-success/10 text-success-text'
                : 'bg-muted text-muted-foreground'
            }`}
          >
            Clé Stripe {overview.stripeConfigured ? 'configurée' : 'absente'}
          </span>
          <span
            className={`rounded-full px-2 py-0.5 font-semibold ${
              overview.plusPriceConfigured
                ? 'bg-success/10 text-success-text'
                : 'bg-muted text-muted-foreground'
            }`}
          >
            Tarif Plus {overview.plusPriceConfigured ? 'configuré' : 'absent'}
          </span>
          <span className="rounded-full bg-muted px-2 py-0.5 text-muted-foreground">
            {overview.tiers.length} formule(s) · {overview.subscriptions.length} abonnement(s)
            Stripe
          </span>
        </div>
      </div>

      <div className="space-y-2">
        <h3 className="type-size-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Formules
        </h3>
        {overview.tiers.length === 0 ? (
          <p className="type-size-xs text-muted-foreground">Aucune formule enregistrée.</p>
        ) : (
          <ul className="divide-y divide-border/60">
            {overview.tiers.map((tier) => (
              <li key={tier.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div>
                  <span className="text-xs font-semibold text-foreground">{tier.name}</span>
                  <span className="ml-2 type-size-xs text-muted-foreground">
                    {tier.publisherName || tier.publisherId}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 type-size-xs">
                  <span className="tabular-nums text-foreground">
                    {fmtEuro(tier.monthlyPriceCents)}/mois
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 font-semibold ${
                      tier.stripePriceIdMonthly
                        ? 'bg-success/10 text-success-text'
                        : 'bg-muted text-muted-foreground'
                    }`}
                  >
                    {tier.stripePriceIdMonthly ? 'Payable' : 'Tarif Stripe manquant'}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="space-y-2">
        <h3 className="type-size-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Abonnements payés via Stripe
        </h3>
        {overview.subscriptions.length === 0 ? (
          <p className="type-size-xs text-muted-foreground">Aucun abonnement Stripe en base.</p>
        ) : (
          <ul className="divide-y divide-border/60">
            {overview.subscriptions.map((sub) => (
              <li key={sub.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div className="min-w-0">
                  <span className="text-xs font-semibold text-foreground">{sub.email}</span>
                  <span className="ml-2 type-size-xs text-muted-foreground">
                    {sub.publisherName || sub.publisherId}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 type-size-xs">
                  <span className="tabular-nums text-muted-foreground">
                    {fmtEuro(sub.ltvCents)}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 font-semibold ${
                      sub.isActive && sub.isPremium
                        ? 'bg-success/10 text-success-text'
                        : 'bg-muted text-muted-foreground'
                    }`}
                  >
                    {sub.status}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="space-y-2">
        <h3 className="type-size-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Droits octroyés par Stripe
        </h3>
        {overview.grants.length === 0 ? (
          <p className="type-size-xs text-muted-foreground">Aucun octroi Stripe.</p>
        ) : (
          <ul className="divide-y divide-border/60">
            {overview.grants.map((grant) => (
              <li key={grant.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div className="min-w-0">
                  <span className="text-xs font-semibold text-foreground">
                    {grant.plan} · {grant.subjectType} {grant.subjectId}
                  </span>
                  <span className="ml-2 type-size-xs text-muted-foreground">{grant.note}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2 type-size-xs">
                  <span className="text-muted-foreground">
                    {fmtDate(grant.startsAt)} → {fmtDate(grant.endsAt)}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 font-semibold ${
                      grant.effective
                        ? 'bg-success/10 text-success-text'
                        : 'bg-muted text-muted-foreground'
                    }`}
                  >
                    {grant.effective ? 'effectif' : 'terminé'}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

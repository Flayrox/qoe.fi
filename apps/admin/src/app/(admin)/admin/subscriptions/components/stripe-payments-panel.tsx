'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { formatDateTime } from '@qoe/formatters';
import { Button } from '@qoe/ui/button';
import { ConfirmDialog, type ConfirmAction } from '@qoe/ui/confirm-dialog';
import { Input } from '@qoe/ui/input';
import { toast } from '@qoe/ui/toast';
import type { PaymentsOverviewData, StripePaymentItem } from '@/lib/admin-data';
import { refundStripePaymentAction } from '@/lib/admin-subscription-actions';
import { attemptWithStepUp, notifyActionFailure, readMessage } from '@/lib/authz-feedback';

function fmtEuro(cents: number): string {
  return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(cents / 100);
}

function fmtDate(iso: string | null): string {
  if (!iso) return '—';
  return formatDateTime(iso, undefined, 'fr-FR');
}

/** Convertit une saisie en euros (« 5 », « 5,00 », « 2.50 ») en centimes. */
function parseEuroToCents(raw: string): number | null {
  const normalized = raw.trim().replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const cents = Math.round(Number(normalized) * 100);
  return Number.isFinite(cents) && cents > 0 ? cents : null;
}

function statusLabel(status: string): string {
  switch (status) {
    case 'paid':
      return 'Payé';
    case 'partially_refunded':
      return 'Partiellement remboursé';
    case 'refunded':
      return 'Remboursé';
    case 'disputed':
      return 'En litige';
    default:
      return status;
  }
}

export function StripePaymentsPanel({
  overview,
  canWrite = false,
}: {
  overview: PaymentsOverviewData | null;
  canWrite?: boolean;
}) {
  const router = useRouter();
  const [openId, setOpenId] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(null);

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

  const openRefundForm = (payment: StripePaymentItem) => {
    setOpenId(payment.id);
    setAmount((payment.refundableCents / 100).toFixed(2));
    setReason('');
    setErrorMsg(null);
  };

  const requestRefund = (payment: StripePaymentItem) => {
    const cents = parseEuroToCents(amount);
    if (cents === null || cents > payment.refundableCents) {
      setErrorMsg('Montant invalide ou supérieur au restant remboursable.');
      return;
    }
    if (!reason.trim()) {
      setErrorMsg('Le motif de remboursement est obligatoire.');
      return;
    }
    setErrorMsg(null);
    setConfirmAction({
      title: `Rembourser ${fmtEuro(cents)}`,
      description: `Le remboursement${cents === payment.amountCents ? ' total' : ' partiel'} de ${payment.email || payment.id} est définitif : il met à jour l’abonnement, la LTV et le portefeuille du créateur, et part chez Stripe.`,
      confirmLabel: 'Rembourser',
      destructive: true,
      onConfirm: async () => {
        const res = await attemptWithStepUp(() =>
          refundStripePaymentAction({
            paymentId: payment.id,
            amountCents: cents,
            reason: reason.trim(),
          })
        );
        if (!res.ok) {
          notifyActionFailure(res, 'Remboursement impossible');
          setErrorMsg(readMessage(res) ?? 'Remboursement impossible');
          return;
        }
        toast.success('Paiement remboursé');
        setOpenId(null);
        setAmount('');
        setReason('');
        router.refresh();
      },
    });
  };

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
            Stripe · {overview.payments.length} paiement(s)
          </span>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-destructive/20 bg-destructive/10 p-3 type-size-xs text-destructive-text">
          {errorMsg}
        </div>
      )}

      <div className="space-y-2">
        <h3 className="type-size-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Paiements encaissés
        </h3>
        {overview.payments.length === 0 ? (
          <p className="type-size-xs text-muted-foreground">
            Aucun paiement enregistré pour le moment.
          </p>
        ) : (
          <ul className="divide-y divide-border/60">
            {overview.payments.map((payment) => (
              <li key={payment.id} className="space-y-2 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="text-xs font-semibold text-foreground">
                      {payment.email || 'client inconnu'}
                    </span>
                    <span className="ml-2 type-size-xs text-muted-foreground">
                      {fmtDate(payment.paidAt)}
                    </span>
                    <p className="type-size-xs text-muted-foreground">
                      {payment.chargeId || payment.paymentIntentId || payment.id} · brut{' '}
                      {fmtEuro(payment.amountCents)} · commission {payment.feePercent} % (
                      {fmtEuro(payment.feeCents)}) · net créateur {fmtEuro(payment.netCents)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 type-size-xs">
                    <span
                      className={`rounded-full px-2 py-0.5 font-semibold ${
                        payment.status === 'paid'
                          ? 'bg-success/10 text-success-text'
                          : 'bg-muted text-muted-foreground'
                      }`}
                    >
                      {statusLabel(payment.status)}
                    </span>
                    {payment.refundedCents > 0 && (
                      <span className="tabular-nums text-muted-foreground">
                        remboursé {fmtEuro(payment.refundedCents)}
                      </span>
                    )}
                    {canWrite && payment.refundableCents > 0 && openId !== payment.id && (
                      <Button
                        variant="outline"
                        size="auto"
                        spacing="sm"
                        data-testid={`refund-open-${payment.id}`}
                        onClick={() => openRefundForm(payment)}
                        className="items-center rounded-full border-border bg-card px-3 py-1 text-xs font-semibold hover:bg-muted"
                      >
                        Rembourser
                      </Button>
                    )}
                  </div>
                </div>

                {canWrite && openId === payment.id && (
                  <div className="space-y-2 rounded-lg border border-border bg-background/60 p-3">
                    <p className="type-size-xs text-muted-foreground">
                      Restant remboursable : {fmtEuro(payment.refundableCents)}
                    </p>
                    <div className="grid gap-2 md:grid-cols-[140px_1fr_auto]">
                      <Input
                        aria-label="Montant en euros"
                        data-testid={`refund-amount-${payment.id}`}
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                        placeholder="Montant en €"
                        className="rounded-xl border border-border bg-background px-3 py-1.5 text-xs outline-none"
                      />
                      <Input
                        aria-label="Motif du remboursement"
                        data-testid={`refund-reason-${payment.id}`}
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        placeholder="Motif obligatoire (ex. demande client, litige, erreur…)"
                        maxLength={300}
                        className="rounded-xl border border-border bg-background px-3 py-1.5 text-xs outline-none"
                      />
                      <div className="flex items-center gap-2">
                        <Button
                          variant="solid"
                          tone="danger"
                          size="auto"
                          spacing="md"
                          data-testid={`refund-submit-${payment.id}`}
                          disabled={!reason.trim() || parseEuroToCents(amount) === null}
                          onClick={() => requestRefund(payment)}
                          className="items-center rounded-full px-3 py-1.5 text-xs font-semibold"
                        >
                          Rembourser
                        </Button>
                        <Button
                          variant="ghost"
                          size="auto"
                          spacing="sm"
                          onClick={() => setOpenId(null)}
                          className="items-center rounded-full px-3 py-1.5 text-xs font-semibold"
                        >
                          Annuler
                        </Button>
                      </div>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div id="payout-freezes" className="space-y-2">
        <h3 className="type-size-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Gel des versements créateur
        </h3>
        {overview.payoutFreezes.length === 0 ? (
          <p className="type-size-xs text-muted-foreground">Aucun gel de versements enregistré.</p>
        ) : (
          <>
            {overview.payoutFreezes.some((f) => !f.releasedAt) && (
              <p
                role="alert"
                className="rounded-lg border border-destructive/20 bg-destructive/10 p-3 type-size-xs text-destructive-text"
              >
                Un litige Stripe a mis en pause les versements d’un créateur. Les versements
                reprennent automatiquement si le litige est gagné.
              </p>
            )}
            <ul className="divide-y divide-border/60">
              {overview.payoutFreezes.map((freeze) => (
                <li key={freeze.id} className="space-y-1 py-2 type-size-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-semibold text-foreground">
                        {freeze.publisherName || freeze.publisherId}
                      </span>
                      <span className="ml-2 text-muted-foreground">
                        {freeze.stripeAccountId || 'compte Stripe inconnu'}
                      </span>
                    </div>
                    <span
                      className={`rounded-full px-2 py-0.5 font-semibold ${
                        freeze.status === 'released'
                          ? 'bg-success/10 text-success-text'
                          : freeze.status === 'frozen'
                            ? 'bg-destructive/10 text-destructive-text'
                            : 'bg-muted text-muted-foreground'
                      }`}
                    >
                      {freeze.status === 'frozen'
                        ? 'Versements gelés'
                        : freeze.status === 'released'
                          ? 'Gel levé'
                          : 'Gel refusé par Stripe'}
                    </span>
                  </div>
                  <p className="text-muted-foreground">
                    Litige <code>{freeze.disputeId}</code> · motif {freeze.reason || 'inconnu'} ·
                    gel demandé le {fmtDate(freeze.frozenAt)}
                    {freeze.releasedAt ? ` · levé le ${fmtDate(freeze.releasedAt)}` : ''}
                  </p>
                  {freeze.error && (
                    <p className="text-destructive-text">Erreur Stripe : {freeze.error}</p>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      <div className="space-y-2">
        <h3 className="type-size-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Journal des remboursements
        </h3>
        {overview.refunds.length === 0 ? (
          <p className="type-size-xs text-muted-foreground">Aucun remboursement enregistré.</p>
        ) : (
          <ul className="divide-y divide-border/60">
            {overview.refunds.map((refund) => (
              <li
                key={refund.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2 type-size-xs"
              >
                <div className="min-w-0">
                  <span className="font-semibold tabular-nums text-foreground">
                    {fmtEuro(refund.amountCents)}
                  </span>
                  <span className="ml-2 text-muted-foreground">
                    {refund.source === 'admin' ? 'admin' : 'Stripe'} ·{' '}
                    {refund.reason || 'sans motif'}
                  </span>
                  <code className="ml-2 text-muted-foreground">{refund.paymentId}</code>
                </div>
                <span className="text-muted-foreground">
                  net créateur {fmtEuro(refund.netCents)} · {fmtDate(refund.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        )}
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
                    LTV {fmtEuro(sub.ltvCents)}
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

      <ConfirmDialog action={confirmAction} onClose={() => setConfirmAction(null)} />
    </section>
  );
}

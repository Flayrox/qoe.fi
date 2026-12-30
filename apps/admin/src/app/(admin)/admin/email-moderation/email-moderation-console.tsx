'use client';

// =====================================================================
// 🛡️ EmailModerationConsole — garde-fous e-mail de la console
// =====================================================================
// Porte les routes /v1/admin/email/* : coupe-feu et suspension par
// publication, plafonds, revue de la première newsletter, liste d'exclusion,
// réglages globaux, relance des livraisons en échec et journal des décisions.
// Chaque acte passe par une server action qui revérifie sa capacité ; le garde
// Go reste le seul juge (preuve forte N2 et audit côté serveur).
// =====================================================================

import { useMemo, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, Ban, CheckCircle2, ChevronRight, Plus, RefreshCw } from 'lucide-react';
import { Badge } from '@qoe/ui/badge';
import { Button } from '@qoe/ui/button';
import { Input } from '@qoe/ui/input';
import { formatDateTime } from '@qoe/formatters';
import { QueueEmpty } from '@/components/queue/QueueEmpty';
import { StatusPill } from '@/components/queue/StatusPill';
import { useStaffAction } from '@/components/queue/useStaffAction';
import { useServerState } from '@/lib/use-server-state';
import {
  addEmailExclusionAction,
  retryFailedEmailDeliveriesAction,
  reviewEmailIssueAction,
  updateEmailPolicyAction,
  updateEmailPublisherPolicyAction,
} from '@/lib/admin-email-moderation-actions';
import type {
  EmailModerationLogEntry,
  EmailPolicySettings,
  EmailPublisherState,
  PendingNewsletterReview,
} from '@/lib/admin-email-moderation-data';

export const MODERATION_ACTION_LABELS: Record<string, string> = {
  policy_update: 'Réglages publication modifiés',
  publisher_suspended: 'Publication suspendue',
  publisher_unsuspended: 'Suspension levée',
  sends_cut: 'Envois coupés',
  sends_enabled: 'Envois rétablis',
  newsletter_approved: 'Newsletter validée',
  newsletter_rejected: 'Newsletter refusée',
  exclusion_added: 'Adresse exclue',
  settings_updated: 'Réglages e-mail modifiés',
  failed_deliveries_retried: 'Livraisons en échec relancées',
};

export function moderationActionLabel(action: string): string {
  return MODERATION_ACTION_LABELS[action] ?? action;
}

function fmtDate(iso: string): string {
  if (!iso) return '—';
  try {
    return formatDateTime(iso, undefined, 'fr-FR');
  } catch {
    return iso;
  }
}

function pct(value: number): string {
  return `${(value * 100).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} %`;
}

interface EmailModerationConsoleProps {
  initialPublishers: EmailPublisherState[];
  initialPending: PendingNewsletterReview[];
  initialLog: EmailModerationLogEntry[];
  initialPolicy: EmailPolicySettings | null;
  publishersUnavailable?: boolean;
  pendingUnavailable?: boolean;
  logUnavailable?: boolean;
  policyUnavailable?: boolean;
  canModerate: boolean;
  canExclude: boolean;
  canConfig: boolean;
  canRetry: boolean;
}

export function EmailModerationConsole({
  initialPublishers,
  initialPending,
  initialLog,
  initialPolicy,
  publishersUnavailable = false,
  pendingUnavailable = false,
  logUnavailable = false,
  policyUnavailable = false,
  canModerate,
  canExclude,
  canConfig,
  canRetry,
}: EmailModerationConsoleProps) {
  const router = useRouter();
  const [publishers, setPublishers] = useServerState(initialPublishers);
  const [pending, setPending] = useServerState(initialPending);
  const { loadingId, run } = useStaffAction<string>();

  // Filtre des publications.
  const [filter, setFilter] = useState('');
  const visiblePublishers = useMemo(() => {
    const needle = filter.trim().toLowerCase();
    if (!needle) return publishers;
    return publishers.filter(
      (p) => p.name.toLowerCase().includes(needle) || p.slug.toLowerCase().includes(needle)
    );
  }, [publishers, filter]);

  // Suspension d'une publication : motif en cours de saisie.
  const [suspendingId, setSuspendingId] = useState<string | null>(null);
  const [suspendReason, setSuspendReason] = useState('');
  const [suspendError, setSuspendError] = useState<string | null>(null);

  // Plafonds d'une publication : valeurs saisies (chaîne vide = barème auto).
  const [capEdits, setCapEdits] = useState<Record<string, { daily: string; campaign: string }>>({});

  // Revue d'une newsletter : motif de refus.
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [reviewError, setReviewError] = useState<{ id: string; message: string } | null>(null);

  // Liste d'exclusion.
  const [exclEmail, setExclEmail] = useState('');
  const [exclScope, setExclScope] = useState<'global' | 'publisher'>('global');
  const [exclPublisher, setExclPublisher] = useState('');
  const [exclReason, setExclReason] = useState('');
  const [exclError, setExclError] = useState<string | null>(null);

  // Réglages globaux.
  const [policy, setPolicy] = useState<EmailPolicySettings | null>(initialPolicy);
  const [forbiddenText, setForbiddenText] = useState(
    (initialPolicy?.forbiddenNames ?? []).join('\n')
  );
  const [policyError, setPolicyError] = useState<string | null>(null);

  const toggleSends = async (pub: EmailPublisherState) => {
    const res = await run(
      `sends:${pub.publisherId}`,
      () =>
        updateEmailPublisherPolicyAction({
          publisherId: pub.publisherId,
          bulkEnabled: !pub.bulkEnabled,
          reason: pub.bulkEnabled ? 'coupé depuis la console' : 'rétabli depuis la console',
        }),
      { ok: pub.bulkEnabled ? 'Envois coupés pour cette publication.' : 'Envois rétablis.' }
    );
    if (!res) return;
    setPublishers((prev) =>
      prev.map((p) =>
        p.publisherId === pub.publisherId ? { ...p, bulkEnabled: !pub.bulkEnabled } : p
      )
    );
    router.refresh();
  };

  const beginSuspend = (publisherId: string) => {
    setSuspendingId(publisherId);
    setSuspendReason('');
    setSuspendError(null);
  };

  const submitSuspend = async (event: FormEvent, pub: EmailPublisherState) => {
    event.preventDefault();
    const reason = suspendReason.trim();
    if (reason.length < 3) {
      setSuspendError('Un motif d’au moins 3 caractères est requis.');
      return;
    }
    setSuspendError(null);
    const res = await run(
      `suspend:${pub.publisherId}`,
      () =>
        updateEmailPublisherPolicyAction({
          publisherId: pub.publisherId,
          suspended: true,
          suspendedReason: reason,
          reason,
        }),
      { ok: 'Publication suspendue.' }
    );
    if (!res) return;
    setPublishers((prev) =>
      prev.map((p) =>
        p.publisherId === pub.publisherId ? { ...p, suspended: true, suspendedReason: reason } : p
      )
    );
    setSuspendingId(null);
    router.refresh();
  };

  const unsuspend = async (pub: EmailPublisherState) => {
    const res = await run(
      `suspend:${pub.publisherId}`,
      () =>
        updateEmailPublisherPolicyAction({
          publisherId: pub.publisherId,
          suspended: false,
          reason: 'suspension levée depuis la console',
        }),
      { ok: 'Suspension levée.' }
    );
    if (!res) return;
    setPublishers((prev) =>
      prev.map((p) =>
        p.publisherId === pub.publisherId ? { ...p, suspended: false, suspendedReason: '' } : p
      )
    );
    router.refresh();
  };

  const saveCaps = async (pub: EmailPublisherState) => {
    const edit = capEdits[pub.publisherId] ?? {
      daily: pub.dailyCapOverride ? String(pub.dailyCapOverride) : '',
      campaign: pub.campaignCapOverride ? String(pub.campaignCapOverride) : '',
    };
    const daily = edit.daily.trim() === '' ? 0 : Number(edit.daily);
    const campaign = edit.campaign.trim() === '' ? 0 : Number(edit.campaign);
    if (
      !Number.isFinite(daily) ||
      !Number.isFinite(campaign) ||
      daily < 0 ||
      campaign < 0 ||
      !Number.isInteger(daily) ||
      !Number.isInteger(campaign)
    ) {
      return;
    }
    const res = await run(
      `caps:${pub.publisherId}`,
      () =>
        updateEmailPublisherPolicyAction({
          publisherId: pub.publisherId,
          dailyCapOverride: daily,
          campaignCapOverride: campaign,
          reason: 'plafonds ajustés depuis la console',
        }),
      { ok: 'Plafonds enregistrés (0 ou vide = barème automatique).' }
    );
    if (!res) return;
    setPublishers((prev) =>
      prev.map((p) =>
        p.publisherId === pub.publisherId
          ? {
              ...p,
              dailyCapOverride: daily || null,
              campaignCapOverride: campaign || null,
            }
          : p
      )
    );
    router.refresh();
  };

  const decideReview = async (item: PendingNewsletterReview, approve: boolean) => {
    const note = (reviewNotes[item.id] ?? '').trim();
    if (!approve && note.length < 3) {
      setReviewError({
        id: item.id,
        message: 'Un motif de refus d’au moins 3 caractères est requis.',
      });
      return;
    }
    setReviewError(null);
    const res = await run(
      `review:${item.id}`,
      () => reviewEmailIssueAction({ issueId: item.id, approve, note }),
      { ok: approve ? 'Newsletter validée.' : 'Newsletter refusée.' }
    );
    if (!res) return;
    setPending((prev) =>
      approve
        ? prev.filter((r) => r.id !== item.id)
        : prev.map((r) =>
            r.id === item.id ? { ...r, reviewStatus: 'rejected', reviewNote: note } : r
          )
    );
    router.refresh();
  };

  const submitExclusion = async (event: FormEvent) => {
    event.preventDefault();
    const email = exclEmail.trim();
    const reason = exclReason.trim();
    if (!email || !email.includes('@')) {
      setExclError('Adresse e-mail invalide.');
      return;
    }
    if (reason.length < 3) {
      setExclError('Un motif d’au moins 3 caractères est requis.');
      return;
    }
    if (exclScope === 'publisher' && !exclPublisher) {
      setExclError('Choisissez la publication concernée.');
      return;
    }
    setExclError(null);
    const res = await run(
      `excl:${email.toLowerCase()}`,
      () =>
        addEmailExclusionAction({
          email,
          scope: exclScope,
          publisherId: exclScope === 'publisher' ? exclPublisher : undefined,
          reason,
        }),
      {
        ok: (r) =>
          r.inserted === 0 ? 'Cette adresse est déjà exclue.' : `Adresse exclue : ${email}`,
      }
    );
    if (!res) return;
    setExclEmail('');
    setExclReason('');
    router.refresh();
  };

  const retryFailed = async () => {
    const res = await run('retry', () => retryFailedEmailDeliveriesAction({}), {
      ok: 'Relance des livraisons en échec demandée.',
    });
    if (!res) return;
    router.refresh();
  };

  const savePolicy = async (event: FormEvent) => {
    event.preventDefault();
    if (!policy) return;
    if (policy.retention.emailTracesMonths <= 0 || policy.retention.notificationDays <= 0) {
      setPolicyError('Les durées de conservation doivent être positives.');
      return;
    }
    if (policy.webhookStaleHours <= 0) {
      setPolicyError('Le seuil d’alerte webhook doit être positif.');
      return;
    }
    setPolicyError(null);
    const names = forbiddenText
      .split('\n')
      .map((n) => n.trim())
      .filter((n) => n.length > 0);
    const res = await run(
      'policy',
      () =>
        updateEmailPolicyAction({
          caps: policy.caps,
          requireFirstNewsletterApproval: policy.requireFirstNewsletterApproval,
          forbiddenNames: names,
          retention: policy.retention,
          webhookStaleHours: policy.webhookStaleHours,
        }),
      { ok: 'Réglages e-mail enregistrés.' }
    );
    if (!res) return;
    setPolicy({ ...policy, forbiddenNames: names });
    router.refresh();
  };

  const updateTier = (
    index: number,
    field: keyof EmailPolicySettings['caps']['tiers'][number],
    value: number
  ) => {
    setPolicy((prev) => {
      if (!prev) return prev;
      const tiers = prev.caps.tiers.map((t, i) => (i === index ? { ...t, [field]: value } : t));
      return { ...prev, caps: { tiers } };
    });
  };

  return (
    <div className="space-y-4" data-testid="email-mod-console">
      {/* 1. Actions globales */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="type-size-xs text-muted-foreground">
          Les décisions sont journalisées et auditées. Les actes de modération exigent une preuve
          forte récente (2FA / step-up).
        </p>
        {canRetry ? (
          <Button
            type="button"
            variant="outline"
            size="auto"
            spacing="md"
            loading={loadingId === 'retry'}
            onClick={() => void retryFailed()}
            className="items-center rounded-full border-border bg-card px-3 py-1.5 text-xs font-semibold hover:bg-muted"
          >
            <RefreshCw className="size-3.5" aria-hidden />
            Relancer les livraisons en échec
          </Button>
        ) : null}
      </div>

      {/* 2. Publications */}
      <section
        className="space-y-3 rounded-lg border border-border bg-card p-4"
        data-testid="email-mod-publishers"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-foreground">Publications et plafonds</h2>
          {publishersUnavailable ? (
            <StatusPill tone="hot">Lecture impossible</StatusPill>
          ) : (
            <StatusPill tone="muted">{publishers.length} publication(s)</StatusPill>
          )}
        </div>
        {publishersUnavailable ? (
          <p className="type-size-xs text-muted-foreground">
            L’état des publications n’a pas pu être lu. Ce n’est pas « aucune publication ».
          </p>
        ) : (
          <>
            <Input
              size="auto"
              spacing="md"
              type="search"
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
              placeholder="Filtrer par nom ou slug"
              aria-label="Filtrer les publications"
              className="max-w-sm rounded-xl border border-border bg-card py-2 text-xs leading-[16px]"
            />
            {publishers.length === 0 ? (
              <QueueEmpty
                title="Aucune publication"
                hint="Les publications avec leurs plafonds et taux e-mail apparaissent ici."
              />
            ) : visiblePublishers.length === 0 ? (
              <p className="type-size-xs text-muted-foreground">
                Aucune publication pour ce filtre.
              </p>
            ) : (
              <ul className="space-y-3">
                {visiblePublishers.map((pub) => {
                  const bad = pub.hardBounces + pub.complaints;
                  const rate = pub.sent30d + bad > 0 ? bad / (pub.sent30d + bad) : 0;
                  const edit = capEdits[pub.publisherId] ?? {
                    daily: pub.dailyCapOverride ? String(pub.dailyCapOverride) : '',
                    campaign: pub.campaignCapOverride ? String(pub.campaignCapOverride) : '',
                  };
                  const isSuspending = suspendingId === pub.publisherId;
                  return (
                    <li
                      key={pub.publisherId}
                      className="space-y-2 rounded-lg border border-border p-3"
                      data-testid={`email-mod-publisher-${pub.slug || pub.publisherId}`}
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-foreground">{pub.name}</span>
                        <span className="type-size-xs text-muted-foreground">/{pub.slug}</span>
                        {pub.suspended ? (
                          <Badge variant="soft" tone="danger" size="xs">
                            Suspendue
                          </Badge>
                        ) : !pub.bulkEnabled ? (
                          <Badge variant="soft" tone="vivid" size="xs">
                            Envois coupés
                          </Badge>
                        ) : null}
                        {pub.requiresReview && !pub.trusted ? (
                          <StatusPill tone="muted">Revue obligatoire</StatusPill>
                        ) : (
                          <StatusPill tone="muted">Publication de confiance</StatusPill>
                        )}
                        {pub.pendingReviews > 0 ? (
                          <StatusPill tone="hot">{pub.pendingReviews} en revue</StatusPill>
                        ) : null}
                      </div>

                      <div className="grid grid-cols-2 gap-2 type-size-xs text-muted-foreground sm:grid-cols-4">
                        <span>
                          Abonnés actifs :{' '}
                          <strong className="text-foreground">
                            {pub.subscribers.toLocaleString('fr-FR')}
                          </strong>
                        </span>
                        <span>
                          Envois du jour :{' '}
                          <strong className="text-foreground">
                            {pub.sentToday.toLocaleString('fr-FR')} /{' '}
                            {pub.dailyCap.toLocaleString('fr-FR')}
                          </strong>
                        </span>
                        <span>
                          Plafond campagne :{' '}
                          <strong className="text-foreground">
                            {pub.campaignCap.toLocaleString('fr-FR')}
                          </strong>
                        </span>
                        <span>
                          Envois 30 j :{' '}
                          <strong className="text-foreground">
                            {pub.sent30d.toLocaleString('fr-FR')}
                          </strong>
                        </span>
                        <span>
                          Rebonds durs :{' '}
                          <strong className="text-foreground">{pub.hardBounces}</strong>
                        </span>
                        <span>
                          Rebonds mous :{' '}
                          <strong className="text-foreground">{pub.softBounces ?? 0}</strong>
                        </span>
                        <span>
                          Plaintes : <strong className="text-foreground">{pub.complaints}</strong>
                        </span>
                        <span>
                          Taux plaintes + rebonds :{' '}
                          <strong className="text-foreground">{pct(rate)}</strong>
                        </span>
                        {pub.suspendedReason ? (
                          <span className="text-destructive-text">
                            Motif : {pub.suspendedReason}
                          </span>
                        ) : null}
                      </div>

                      {pub.dailyCapOverride || pub.campaignCapOverride ? (
                        <p className="type-size-micro text-muted-foreground">
                          Surcharge admin : {pub.dailyCapOverride ?? '—'}/jour,{' '}
                          {pub.campaignCapOverride ?? '—'}/campagne.
                        </p>
                      ) : null}

                      {canModerate ? (
                        <div className="space-y-2 pt-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              size="auto"
                              spacing="md"
                              loading={loadingId === `sends:${pub.publisherId}`}
                              onClick={() => void toggleSends(pub)}
                              className="items-center rounded-full border-border bg-card px-3 py-1.5 text-xs font-semibold hover:bg-muted"
                            >
                              <Ban className="size-3.5" aria-hidden />
                              {pub.bulkEnabled ? 'Couper les envois' : 'Rétablir les envois'}
                            </Button>
                            {pub.suspended ? (
                              <Button
                                type="button"
                                variant="outline"
                                size="auto"
                                spacing="md"
                                loading={loadingId === `suspend:${pub.publisherId}`}
                                onClick={() => void unsuspend(pub)}
                                className="items-center rounded-full border-border bg-card px-3 py-1.5 text-xs font-semibold hover:bg-muted"
                              >
                                Lever la suspension
                              </Button>
                            ) : (
                              <Button
                                type="button"
                                variant="outline"
                                size="auto"
                                spacing="md"
                                onClick={() => beginSuspend(pub.publisherId)}
                                className="items-center rounded-full border-destructive/40 bg-card px-3 py-1.5 text-xs font-semibold text-destructive-text hover:bg-destructive/10"
                              >
                                Suspendre
                              </Button>
                            )}
                          </div>

                          {isSuspending ? (
                            <form
                              className="space-y-2 rounded-md border border-border bg-muted/40 p-3"
                              onSubmit={(event) => void submitSuspend(event, pub)}
                            >
                              <label
                                htmlFor={`suspend-reason-${pub.publisherId}`}
                                className="block text-xs font-medium text-foreground"
                              >
                                Motif de la suspension
                              </label>
                              <Input
                                id={`suspend-reason-${pub.publisherId}`}
                                size="auto"
                                spacing="md"
                                value={suspendReason}
                                onChange={(event) => setSuspendReason(event.target.value)}
                                placeholder="Ex. : plaintes en hausse"
                                maxLength={300}
                                className="w-full rounded-xl border border-border bg-card py-2 text-xs leading-[16px]"
                              />
                              {suspendError ? (
                                <p role="alert" className="type-size-xs text-destructive-text">
                                  {suspendError}
                                </p>
                              ) : null}
                              <div className="flex flex-wrap items-center gap-2">
                                <Button
                                  type="submit"
                                  variant="outline"
                                  size="auto"
                                  spacing="md"
                                  loading={loadingId === `suspend:${pub.publisherId}`}
                                  className="items-center rounded-full border-destructive/40 bg-card px-3 py-1.5 text-xs font-semibold text-destructive-text hover:bg-destructive/10"
                                >
                                  Confirmer la suspension
                                </Button>
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="auto"
                                  spacing="md"
                                  onClick={() => setSuspendingId(null)}
                                  className="items-center rounded-full border-border bg-card px-3 py-1.5 text-xs font-semibold hover:bg-muted"
                                >
                                  Annuler
                                </Button>
                              </div>
                            </form>
                          ) : null}

                          <div className="flex flex-wrap items-end gap-2">
                            <label className="space-y-1">
                              <span className="block type-size-micro text-muted-foreground">
                                Plafond / jour (vide = barème)
                              </span>
                              <Input
                                size="auto"
                                spacing="md"
                                type="number"
                                min={0}
                                value={edit.daily}
                                onChange={(event) =>
                                  setCapEdits((prev) => ({
                                    ...prev,
                                    [pub.publisherId]: { ...edit, daily: event.target.value },
                                  }))
                                }
                                aria-label={`Plafond par jour pour ${pub.name}`}
                                className="w-32 rounded-xl border border-border bg-card py-2 text-xs leading-[16px]"
                              />
                            </label>
                            <label className="space-y-1">
                              <span className="block type-size-micro text-muted-foreground">
                                Plafond / campagne (vide = barème)
                              </span>
                              <Input
                                size="auto"
                                spacing="md"
                                type="number"
                                min={0}
                                value={edit.campaign}
                                onChange={(event) =>
                                  setCapEdits((prev) => ({
                                    ...prev,
                                    [pub.publisherId]: { ...edit, campaign: event.target.value },
                                  }))
                                }
                                aria-label={`Plafond par campagne pour ${pub.name}`}
                                className="w-32 rounded-xl border border-border bg-card py-2 text-xs leading-[16px]"
                              />
                            </label>
                            <Button
                              type="button"
                              variant="outline"
                              size="auto"
                              spacing="md"
                              loading={loadingId === `caps:${pub.publisherId}`}
                              onClick={() => void saveCaps(pub)}
                              className="items-center rounded-full border-border bg-card px-3 py-1.5 text-xs font-semibold hover:bg-muted"
                            >
                              Enregistrer les plafonds
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <p className="type-size-xs text-muted-foreground">Lecture seule.</p>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
      </section>

      {/* 3. Revue des premières newsletters */}
      <section
        className="space-y-3 rounded-lg border border-border bg-card p-4"
        data-testid="email-mod-pending"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-foreground">Premières newsletters à relire</h2>
          {pendingUnavailable ? (
            <StatusPill tone="hot">Lecture impossible</StatusPill>
          ) : (
            <StatusPill tone="muted">{pending.length} en attente ou refusée(s)</StatusPill>
          )}
        </div>
        <p className="type-size-xs text-muted-foreground">
          Tant qu’une publication n’a jamais eu de newsletter validée, chacune de ses newsletters
          attend une décision humaine. Un refus exige un motif ; une validation approuve la version
          relue (toute modification la remet en attente).
        </p>
        {pendingUnavailable ? (
          <p className="type-size-xs text-muted-foreground">
            La file de revue n’a pas pu être lue. Ce n’est pas « rien à relire ».
          </p>
        ) : pending.length === 0 ? (
          <QueueEmpty
            title="Aucune newsletter en attente"
            hint="Les premières newsletters des publications apparaissent ici avant leur premier envoi."
          />
        ) : (
          <ul className="space-y-2">
            {pending.map((item) => (
              <li
                key={item.id}
                className="space-y-2 rounded-lg border border-border p-3"
                data-testid={`email-mod-review-${item.id}`}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-foreground">{item.subject}</span>
                  <StatusPill tone="muted">{item.publisherName}</StatusPill>
                  <Badge
                    variant="soft"
                    tone={item.reviewStatus === 'rejected' ? 'danger' : 'vivid'}
                    size="xs"
                  >
                    {item.reviewStatus === 'rejected' ? 'Refusée' : 'En attente'}
                  </Badge>
                </div>
                <p className="type-size-xs text-muted-foreground">
                  Envoyée le {fmtDate(item.createdAt)}
                  {item.reviewNote ? ` · motif : ${item.reviewNote}` : ''}
                </p>
                {canModerate ? (
                  <div className="space-y-2">
                    <Input
                      size="auto"
                      spacing="md"
                      value={reviewNotes[item.id] ?? ''}
                      onChange={(event) =>
                        setReviewNotes((prev) => ({ ...prev, [item.id]: event.target.value }))
                      }
                      placeholder="Note ou motif (obligatoire pour refuser)"
                      aria-label={`Note de revue pour ${item.subject}`}
                      maxLength={1000}
                      className="w-full rounded-xl border border-border bg-card py-2 text-xs leading-[16px]"
                    />
                    {reviewError?.id === item.id ? (
                      <p role="alert" className="type-size-xs text-destructive-text">
                        {reviewError.message}
                      </p>
                    ) : null}
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="auto"
                        spacing="md"
                        loading={loadingId === `review:${item.id}`}
                        onClick={() => void decideReview(item, true)}
                        className="inline-flex items-center gap-1.5 rounded-full border-success/40 bg-card px-3 py-1.5 text-xs font-semibold text-success-text hover:bg-success/10"
                      >
                        <CheckCircle2 className="size-3.5" aria-hidden />
                        Valider
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="auto"
                        spacing="md"
                        loading={loadingId === `review:${item.id}`}
                        onClick={() => void decideReview(item, false)}
                        className="inline-flex items-center gap-1.5 rounded-full border-destructive/40 bg-card px-3 py-1.5 text-xs font-semibold text-destructive-text hover:bg-destructive/10"
                      >
                        <AlertTriangle className="size-3.5" aria-hidden />
                        Refuser
                      </Button>
                    </div>
                  </div>
                ) : (
                  <p className="type-size-xs text-muted-foreground">Lecture seule.</p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* 4. Liste d'exclusion */}
      <section
        className="space-y-3 rounded-lg border border-border bg-card p-4"
        data-testid="email-mod-exclusions"
      >
        <h2 className="text-sm font-semibold text-foreground">Liste d’exclusion</h2>
        <p className="type-size-xs text-muted-foreground">
          Une adresse exclue ne reçoit plus aucun e-mail de la plateforme (exclusion globale) ou de
          la publication choisie. Les adresses déjà supprimées pour rebond ou plainte sont visibles
          dans{' '}
          <a className="underline" href="/admin/email-health">
            Santé des e-mails
          </a>
          .
        </p>
        {canExclude ? (
          <form className="space-y-2" onSubmit={(event) => void submitExclusion(event)}>
            <div className="flex flex-wrap items-end gap-2">
              <label className="space-y-1">
                <span className="block type-size-micro text-muted-foreground">Adresse e-mail</span>
                <Input
                  size="auto"
                  spacing="md"
                  type="email"
                  value={exclEmail}
                  onChange={(event) => setExclEmail(event.target.value)}
                  placeholder="lecteur@exemple.fr"
                  aria-label="Adresse à exclure"
                  className="w-64 rounded-xl border border-border bg-card py-2 text-xs leading-[16px]"
                />
              </label>
              <label className="space-y-1">
                <span className="block type-size-micro text-muted-foreground">Portée</span>
                <select
                  value={exclScope}
                  onChange={(event) => setExclScope(event.target.value as 'global' | 'publisher')}
                  aria-label="Portée de l’exclusion"
                  className="rounded-xl border border-border bg-card px-2 py-2 text-xs text-foreground"
                >
                  <option value="global">Toutes les publications</option>
                  <option value="publisher">Une publication</option>
                </select>
              </label>
              {exclScope === 'publisher' ? (
                <label className="space-y-1">
                  <span className="block type-size-micro text-muted-foreground">Publication</span>
                  <select
                    value={exclPublisher}
                    onChange={(event) => setExclPublisher(event.target.value)}
                    aria-label="Publication concernée"
                    className="rounded-xl border border-border bg-card px-2 py-2 text-xs text-foreground"
                  >
                    <option value="">— choisir —</option>
                    {publishers.map((p) => (
                      <option key={p.publisherId} value={p.publisherId}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              <label className="min-w-48 flex-1 space-y-1">
                <span className="block type-size-micro text-muted-foreground">Motif</span>
                <Input
                  size="auto"
                  spacing="md"
                  value={exclReason}
                  onChange={(event) => setExclReason(event.target.value)}
                  placeholder="Ex. : demande par e-mail au support"
                  aria-label="Motif de l’exclusion"
                  maxLength={500}
                  className="w-full rounded-xl border border-border bg-card py-2 text-xs leading-[16px]"
                />
              </label>
              <Button
                type="submit"
                variant="outline"
                size="auto"
                spacing="md"
                loading={loadingId?.startsWith('excl:')}
                className="inline-flex items-center gap-1.5 rounded-full border-border bg-card px-3 py-1.5 text-xs font-semibold hover:bg-muted"
              >
                <Plus className="size-3.5" aria-hidden />
                Exclure
              </Button>
            </div>
            {exclError ? (
              <p role="alert" className="type-size-xs text-destructive-text">
                {exclError}
              </p>
            ) : null}
          </form>
        ) : (
          <p className="type-size-xs text-muted-foreground">Lecture seule.</p>
        )}
      </section>

      {/* 5. Réglages globaux */}
      <section
        className="space-y-3 rounded-lg border border-border bg-card p-4"
        data-testid="email-mod-policy"
      >
        <h2 className="text-sm font-semibold text-foreground">Réglages e-mail globaux</h2>
        {policyUnavailable || !policy ? (
          <p className="type-size-xs text-muted-foreground">
            Les réglages n’ont pas pu être lus. Aucune valeur par défaut n’est affichée à leur
            place.
          </p>
        ) : (
          <form className="space-y-4" onSubmit={(event) => void savePolicy(event)}>
            <div className="space-y-2">
              <h3 className="text-xs font-semibold text-foreground">
                Barème des plafonds par publication
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left type-size-xs">
                  <thead className="text-muted-foreground">
                    <tr>
                      <th className="py-1 pr-2">Âge min (j)</th>
                      <th className="py-1 pr-2">Âge max (j)</th>
                      <th className="py-1 pr-2">Envois réussis min</th>
                      <th className="py-1 pr-2">Taux max (0–1, vide = 0,02)</th>
                      <th className="py-1 pr-2">Par jour</th>
                      <th className="py-1 pr-2">Par campagne</th>
                    </tr>
                  </thead>
                  <tbody>
                    {policy.caps.tiers.map((tier, index) => (
                      <tr key={index}>
                        {(
                          [
                            ['minAgeDays', tier.minAgeDays],
                            ['maxAgeDays', tier.maxAgeDays],
                            ['minDelivered', tier.minDelivered],
                          ] as const
                        ).map(([field, value]) => (
                          <td key={field} className="py-1 pr-2">
                            <Input
                              size="auto"
                              spacing="md"
                              type="number"
                              min={0}
                              value={value}
                              disabled={!canConfig}
                              onChange={(event) =>
                                updateTier(index, field, Number(event.target.value) || 0)
                              }
                              aria-label={`${field} palier ${index + 1}`}
                              className="w-20 rounded-lg border border-border bg-card py-1 text-xs"
                            />
                          </td>
                        ))}
                        <td className="py-1 pr-2">
                          <Input
                            size="auto"
                            spacing="md"
                            type="number"
                            step="0.001"
                            min={0}
                            max={1}
                            value={tier.maxBadRate ?? ''}
                            disabled={!canConfig}
                            placeholder="0,02"
                            onChange={(event) =>
                              updateTier(
                                index,
                                'maxBadRate',
                                event.target.value === '' ? 0 : Number(event.target.value)
                              )
                            }
                            aria-label={`Taux max palier ${index + 1}`}
                            className="w-20 rounded-lg border border-border bg-card py-1 text-xs"
                          />
                        </td>
                        <td className="py-1 pr-2">
                          <Input
                            size="auto"
                            spacing="md"
                            type="number"
                            min={1}
                            value={tier.dailyCap}
                            disabled={!canConfig}
                            onChange={(event) =>
                              updateTier(index, 'dailyCap', Number(event.target.value) || 0)
                            }
                            aria-label={`Plafond quotidien palier ${index + 1}`}
                            className="w-24 rounded-lg border border-border bg-card py-1 text-xs"
                          />
                        </td>
                        <td className="py-1 pr-2">
                          <Input
                            size="auto"
                            spacing="md"
                            type="number"
                            min={1}
                            value={tier.campaignCap}
                            disabled={!canConfig}
                            onChange={(event) =>
                              updateTier(index, 'campaignCap', Number(event.target.value) || 0)
                            }
                            aria-label={`Plafond campagne palier ${index + 1}`}
                            className="w-24 rounded-lg border border-border bg-card py-1 text-xs"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <label className="flex items-start gap-2 text-xs text-foreground">
              <input
                type="checkbox"
                checked={policy.requireFirstNewsletterApproval}
                disabled={!canConfig}
                onChange={(event) =>
                  setPolicy({ ...policy, requireFirstNewsletterApproval: event.target.checked })
                }
                aria-label="Exiger la revue humaine de la première newsletter"
              />
              Exiger une revue humaine avant le premier envoi de chaque publication
            </label>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1">
                <span className="block text-xs font-medium text-foreground">
                  Noms interdits (un par ligne)
                </span>
                <textarea
                  value={forbiddenText}
                  disabled={!canConfig}
                  onChange={(event) => setForbiddenText(event.target.value)}
                  rows={8}
                  aria-label="Noms interdits"
                  className="w-full rounded-xl border border-border bg-card p-2 font-mono text-xs text-foreground"
                />
              </label>
              <div className="space-y-3">
                <label className="block space-y-1">
                  <span className="block text-xs font-medium text-foreground">
                    Conservation des traces e-mail (mois)
                  </span>
                  <Input
                    size="auto"
                    spacing="md"
                    type="number"
                    min={1}
                    value={policy.retention.emailTracesMonths}
                    disabled={!canConfig}
                    onChange={(event) =>
                      setPolicy({
                        ...policy,
                        retention: {
                          ...policy.retention,
                          emailTracesMonths: Number(event.target.value) || 0,
                        },
                      })
                    }
                    aria-label="Conservation des traces e-mail en mois"
                    className="w-32 rounded-xl border border-border bg-card py-2 text-xs leading-[16px]"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="block text-xs font-medium text-foreground">
                    Conservation des notifications (jours)
                  </span>
                  <Input
                    size="auto"
                    spacing="md"
                    type="number"
                    min={1}
                    value={policy.retention.notificationDays}
                    disabled={!canConfig}
                    onChange={(event) =>
                      setPolicy({
                        ...policy,
                        retention: {
                          ...policy.retention,
                          notificationDays: Number(event.target.value) || 0,
                        },
                      })
                    }
                    aria-label="Conservation des notifications en jours"
                    className="w-32 rounded-xl border border-border bg-card py-2 text-xs leading-[16px]"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="block text-xs font-medium text-foreground">
                    Alerte webhook si aucun événement depuis (heures)
                  </span>
                  <Input
                    size="auto"
                    spacing="md"
                    type="number"
                    min={1}
                    value={policy.webhookStaleHours}
                    disabled={!canConfig}
                    onChange={(event) =>
                      setPolicy({ ...policy, webhookStaleHours: Number(event.target.value) || 0 })
                    }
                    aria-label="Seuil d’alerte webhook en heures"
                    className="w-32 rounded-xl border border-border bg-card py-2 text-xs leading-[16px]"
                  />
                </label>
              </div>
            </div>

            {policyError ? (
              <p role="alert" className="type-size-xs text-destructive-text">
                {policyError}
              </p>
            ) : null}

            {canConfig ? (
              <Button
                type="submit"
                variant="outline"
                size="auto"
                spacing="md"
                loading={loadingId === 'policy'}
                className="items-center rounded-full border-border bg-card px-3 py-1.5 text-xs font-semibold hover:bg-muted"
              >
                Enregistrer les réglages
              </Button>
            ) : (
              <p className="type-size-xs text-muted-foreground">Lecture seule.</p>
            )}
          </form>
        )}
      </section>

      {/* 6. Journal des décisions */}
      <section
        className="space-y-3 rounded-lg border border-border bg-card p-4"
        data-testid="email-mod-log"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-foreground">Journal des décisions</h2>
          {logUnavailable ? (
            <StatusPill tone="hot">Lecture impossible</StatusPill>
          ) : (
            <StatusPill tone="muted">{initialLog.length} entrée(s)</StatusPill>
          )}
        </div>
        {logUnavailable ? (
          <p className="type-size-xs text-muted-foreground">
            Le journal n’a pas pu être lu. Ce n’est pas « aucune décision ».
          </p>
        ) : initialLog.length === 0 ? (
          <QueueEmpty
            title="Aucune décision enregistrée"
            hint="Chaque coupe-feu, suspension, revue, exclusion ou réglage modifié est inscrit ici."
          />
        ) : (
          <ul className="divide-y divide-border">
            {initialLog.map((entry) => (
              <li key={entry.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="flex min-w-0 flex-wrap items-center gap-2 text-xs">
                  <StatusPill tone="muted">{moderationActionLabel(entry.action)}</StatusPill>
                  {entry.publisherId ? (
                    <span className="truncate text-muted-foreground">{entry.publisherId}</span>
                  ) : null}
                  {typeof entry.detail.reason === 'string' && entry.detail.reason ? (
                    <span className="truncate text-muted-foreground">· {entry.detail.reason}</span>
                  ) : null}
                </span>
                <span className="type-size-micro text-muted-foreground">
                  {fmtDate(entry.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        )}
        <a
          href="/admin/audit"
          className="inline-flex items-center gap-1 type-size-xs font-medium text-primary hover:underline"
        >
          Journal d’audit complet
          <ChevronRight className="size-3.5" aria-hidden />
        </a>
      </section>
    </div>
  );
}

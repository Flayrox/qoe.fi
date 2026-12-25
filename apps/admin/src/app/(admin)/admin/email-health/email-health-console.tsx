'use client';

// =====================================================================
// 📬 EmailHealthConsole — santé e-mail, seuils et liste de suppression
// =====================================================================
// Tous les chiffres viennent de l'API (données déjà stockées) : aucun appel
// externe. Une lecture impossible est dite explicitement, jamais remplacée
// par des zéros. Le retrait d'une adresse exige un motif et la capacité
// admin.subscriptions.write (preuve forte N2 côté Go, audit avant/après).
// =====================================================================

import { useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertTriangle, CheckCircle2, ChevronRight, MailX, Search, Trash2 } from 'lucide-react';
import { Badge } from '@qoe/ui/badge';
import { Button } from '@qoe/ui/button';
import { Input } from '@qoe/ui/input';
import { formatDateTime } from '@qoe/formatters';
import { QueueEmpty } from '@/components/queue/QueueEmpty';
import { StatusPill } from '@/components/queue/StatusPill';
import { useStaffAction } from '@/components/queue/useStaffAction';
import { useServerState } from '@/lib/use-server-state';
import { removeEmailSuppressionAction } from '@/lib/admin-email-actions';
import type {
  EmailAlertLevel,
  EmailHealthSummary,
  EmailSuppressionItem,
} from '@/lib/admin-email-data';

export const SUPPRESSION_REASON_LABELS: Record<string, string> = {
  hard_bounce: 'Rebond dur',
  soft_bounce: 'Rebond mou',
  complaint: 'Plainte',
  unsubscribe: 'Désabonnement',
  manual: 'Retrait manuel',
  abuse: 'Signalement pour abus',
  failed_reconfirmation: 'Reconfirmation échouée',
  invalid_address: 'Adresse invalide',
};

/** Libellé lisible d'un motif stocké (retombe sur le code brut s'il est inconnu). */
export function suppressionReasonLabel(reason: string): string {
  return SUPPRESSION_REASON_LABELS[reason] ?? reason;
}

/** Pourcentage français à deux décimales (ratio 0..1 en entrée). */
export function formatEmailRate(rate: number): string {
  return `${(rate * 100).toLocaleString('fr-FR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} %`;
}

const ALERT_META: Record<EmailAlertLevel, { label: string; tone: 'success' | 'vivid' | 'danger' }> =
  {
    none: { label: 'Sous contrôle', tone: 'success' },
    warning: { label: 'Vigilance', tone: 'vivid' },
    critical: { label: 'Critique', tone: 'danger' },
  };

function scopeLabel(item: EmailSuppressionItem): string {
  if (item.scope === 'publisher') {
    return item.publisherName
      ? `Publication · ${item.publisherName}`
      : `Publication ${item.publisherId}`;
  }
  return 'Toutes les publications';
}

function fmtDate(iso: string): string {
  if (!iso) return '—';
  try {
    return formatDateTime(iso, undefined, 'fr-FR');
  } catch {
    return iso;
  }
}

interface EmailHealthConsoleProps {
  health: EmailHealthSummary | null;
  initialSuppressions: EmailSuppressionItem[];
  total: number;
  canWrite: boolean;
  suppressionsUnavailable?: boolean;
}

export function EmailHealthConsole({
  health,
  initialSuppressions,
  total,
  canWrite,
  suppressionsUnavailable = false,
}: EmailHealthConsoleProps) {
  const router = useRouter();
  const [items, setItems] = useServerState(initialSuppressions);
  const [filter, setFilter] = useState('');
  const [editingEmail, setEditingEmail] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const { loadingId, run } = useStaffAction<string>();

  const visible = useMemo(() => {
    const needle = filter.trim().toLowerCase();
    if (!needle) return items;
    return items.filter(
      (item) =>
        item.email.toLowerCase().includes(needle) ||
        item.publisherName.toLowerCase().includes(needle) ||
        suppressionReasonLabel(item.reason).toLowerCase().includes(needle)
    );
  }, [items, filter]);

  const beginRemove = (email: string) => {
    setEditingEmail(email);
    setReason('');
    setFormError(null);
  };

  const cancelRemove = () => {
    setEditingEmail(null);
    setReason('');
    setFormError(null);
  };

  const submitRemove = async (event: FormEvent, email: string) => {
    event.preventDefault();
    const trimmed = reason.trim();
    if (trimmed.length < 3) {
      setFormError('Un motif d’au moins 3 caractères est requis.');
      return;
    }
    setFormError(null);
    const res = await run(email, () => removeEmailSuppressionAction({ email, reason: trimmed }), {
      ok: `Adresse retirée de la liste de suppression : ${email}`,
    });
    if (!res) return;
    setItems((prev) => prev.filter((item) => item.email.toLowerCase() !== email.toLowerCase()));
    cancelRemove();
    router.refresh();
  };

  return (
    <div className="space-y-4">
      {health === null ? (
        <section
          role="status"
          className="rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-xs text-foreground"
          data-testid="email-health-unavailable"
        >
          <p className="font-semibold">Mesures de santé e-mail indisponibles</p>
          <p className="mt-1 text-muted-foreground">
            La console n’a pas pu lire les compteurs. Les valeurs ne sont pas remplacées par des
            zéros : rechargez la page ou vérifiez l’état du service.
          </p>
        </section>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="type-size-xs text-muted-foreground">
              Fenêtre d’observation : {health.windowDays} derniers jours · données stockées
              uniquement, aucun appel externe.
            </p>
            <Link
              href="/admin/notifications"
              className="inline-flex items-center gap-1 type-size-xs font-medium text-primary hover:underline"
            >
              Journal des livraisons
              <ChevronRight className="size-3.5" aria-hidden />
            </Link>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <MetricTile
              testId="email-health-sent"
              label="Envois enregistrés"
              value={health.sent}
              hint={`${health.windowDays} jours`}
            />
            <MetricTile
              testId="email-health-hard-bounces"
              label="Rebonds durs"
              value={health.hardBounces}
              hint="Adresses invalides"
            />
            <MetricTile
              testId="email-health-soft-bounces"
              label="Rebonds mous"
              value={health.softBounces}
              hint="Boîte pleine, serveur temporaire"
            />
            <MetricTile
              testId="email-health-complaints"
              label="Plaintes"
              value={health.complaints}
              hint="Signalements spam"
            />
            <MetricTile
              testId="email-health-paused"
              label="Abonnés en pause"
              value={health.pausedSubscribers}
              hint="Inactivité — aucun envoi"
            />
            <MetricTile
              testId="email-health-suppressed"
              label="Adresses supprimées"
              value={health.suppressedAddresses}
              hint={`${health.suppressedRows} entrée(s) en liste`}
            />
            <MetricTile
              testId="email-health-clicks"
              label="Clics suivis"
              value={health.clicks}
              hint={`${health.windowDays} jours · sans pixel`}
            />
            <MetricTile
              testId="email-health-clickers"
              label="Lecteurs ayant cliqué"
              value={health.clickedEmails}
              hint="Destinataires distincts"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <RateCard
              title="Taux de rebond"
              rate={health.bounceRate}
              threshold={health.bounceThreshold}
              level={health.bounceAlert}
              note={`${health.delivered} livré(s), ${health.hardBounces} rebond(s) dur(s), ${health.softBounces} rebond(s) mou(s)`}
            />
            <RateCard
              title="Taux de plainte"
              rate={health.complaintRate}
              threshold={health.complaintThreshold}
              level={health.complaintAlert}
              note={`${health.complaints} plainte(s) sur ${health.delivered + health.hardBounces + health.softBounces + health.complaints} événement(s) de délivrabilité`}
            />
          </div>

          <EmailThresholdAlert health={health} />

          <section
            id="email-click-links"
            className="space-y-2 rounded-lg border border-border bg-card p-4"
            data-testid="email-click-links"
          >
            <h2 className="text-sm font-semibold text-foreground">Liens les plus cliqués</h2>
            <p className="type-size-xs text-muted-foreground leading-relaxed">
              Clics enregistrés sur les liens des newsletters et parutions d’articles. Aucun pixel
              d’ouverture n’est utilisé ; la destination est stockée côté serveur et les liens de
              désinscription ne sont jamais suivis.
            </p>
            {health.topLinks.length === 0 ? (
              <p className="type-size-xs text-muted-foreground">
                Aucun clic suivi enregistré sur la fenêtre.
              </p>
            ) : (
              <ul className="divide-y divide-border" data-testid="email-click-links-list">
                {health.topLinks.map((link) => (
                  <li
                    key={link.url}
                    className="flex flex-wrap items-center justify-between gap-2 py-2"
                  >
                    <span
                      className="min-w-0 flex-1 truncate text-xs text-foreground"
                      title={link.url}
                    >
                      {link.url}
                    </span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {link.clicks} clic{link.clicks === 1 ? '' : 's'} · {link.uniqueRecipients}{' '}
                      lecteur{link.uniqueRecipients === 1 ? '' : 's'}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      <section
        id="email-suppressions"
        className="space-y-3 rounded-lg border border-border bg-card p-5"
        data-testid="email-suppression-list"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="inline-flex items-center gap-2 text-sm font-semibold text-foreground">
            <MailX className="size-4" aria-hidden />
            Liste de suppression
          </h2>
          {suppressionsUnavailable ? (
            <StatusPill tone="hot">Lecture impossible</StatusPill>
          ) : items.length > 0 ? (
            <StatusPill tone="hot">
              {items.length === 1 ? '1 adresse affichée' : `${items.length} adresses affichées`}
              {total > items.length ? ` sur ${total}` : ''}
            </StatusPill>
          ) : (
            <StatusPill tone="muted">Aucune adresse</StatusPill>
          )}
        </div>

        <p className="type-size-xs text-muted-foreground leading-relaxed">
          Une adresse en liste de suppression ne reçoit plus aucun e-mail de la plateforme ou de la
          publication concernée (rebond dur, plainte, désabonnement). Retirer une adresse exige un
          motif : le retrait est audité et autorise de nouveau les envois.
        </p>

        {suppressionsUnavailable ? (
          <p
            role="status"
            className="rounded-md border border-border bg-muted px-3 py-2 type-size-xs text-muted-foreground"
          >
            La liste de suppression n’a pas pu être lue. Rechargez la page ou vérifiez l’état du
            service — ceci n’est pas « aucune adresse ».
          </p>
        ) : (
          <>
            <div className="relative max-w-sm">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <Input
                size="auto"
                spacing="md"
                type="search"
                value={filter}
                onChange={(event) => setFilter(event.target.value)}
                placeholder="Filtrer par adresse e-mail"
                aria-label="Filtrer la liste de suppression"
                className="w-full rounded-xl border border-border bg-card py-2 pl-8 pr-3 text-xs leading-[16px]"
              />
            </div>

            {items.length === 0 ? (
              <QueueEmpty
                title="Aucune adresse en liste de suppression"
                hint="Les adresses ayant fait l’objet d’un rebond dur, d’une plainte ou d’un désabonnement apparaissent ici."
              />
            ) : visible.length === 0 ? (
              <p className="type-size-xs text-muted-foreground">
                Aucune adresse ne correspond à ce filtre.
              </p>
            ) : (
              <ul className="space-y-2" data-testid="email-suppression-items">
                {visible.map((item) => {
                  const isEditing = editingEmail === item.email;
                  const loading = loadingId === item.email;
                  return (
                    <li
                      key={item.id || `${item.email}-${item.scope}-${item.publisherId}`}
                      className="space-y-2 rounded-lg border border-border p-3"
                      data-testid={`email-suppression-${item.email}`}
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-foreground">{item.email}</span>
                        <StatusPill tone="muted">{suppressionReasonLabel(item.reason)}</StatusPill>
                        <span className="type-size-xs text-muted-foreground">
                          {scopeLabel(item)}
                        </span>
                      </div>
                      <p className="type-size-xs text-muted-foreground">
                        Ajoutée le {fmtDate(item.createdAt)}
                        {item.source ? ` · source : ${item.source}` : ''}
                      </p>

                      {canWrite ? (
                        isEditing ? (
                          <form
                            className="space-y-2 rounded-md border border-border bg-muted/40 p-3"
                            onSubmit={(event) => void submitRemove(event, item.email)}
                          >
                            <label
                              htmlFor={`suppression-reason-${item.id || item.email}`}
                              className="block text-xs font-medium text-foreground"
                            >
                              Motif du retrait pour {item.email}
                            </label>
                            <Input
                              id={`suppression-reason-${item.id || item.email}`}
                              size="auto"
                              spacing="md"
                              type="text"
                              value={reason}
                              onChange={(event) => setReason(event.target.value)}
                              placeholder="Ex. : adresse vérifiée par le support"
                              aria-label={`Motif du retrait pour ${item.email}`}
                              maxLength={500}
                              className="w-full rounded-xl border border-border bg-card py-2 text-xs leading-[16px]"
                            />
                            {formError ? (
                              <p role="alert" className="type-size-xs text-destructive-text">
                                {formError}
                              </p>
                            ) : null}
                            <div className="flex flex-wrap items-center gap-2">
                              <Button
                                type="submit"
                                variant="outline"
                                size="auto"
                                spacing="md"
                                loading={loading}
                                className="items-center rounded-full border-destructive/40 bg-card px-3 py-1.5 text-xs font-semibold text-destructive-text hover:bg-destructive/10"
                              >
                                <Trash2 className="size-3.5" aria-hidden />
                                Confirmer le retrait
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="auto"
                                spacing="md"
                                disabled={loading}
                                onClick={cancelRemove}
                                className="items-center rounded-full border-border bg-card px-3 py-1.5 text-xs font-semibold hover:bg-muted"
                              >
                                Annuler
                              </Button>
                            </div>
                          </form>
                        ) : (
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <Button
                              type="button"
                              variant="outline"
                              size="auto"
                              spacing="md"
                              onClick={() => beginRemove(item.email)}
                              className="items-center rounded-full border-border bg-card px-3 py-1.5 text-xs font-semibold hover:bg-muted"
                            >
                              <Trash2 className="size-3.5" aria-hidden />
                              Retirer
                            </Button>
                          </div>
                        )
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
    </div>
  );
}

function MetricTile({
  label,
  value,
  hint,
  testId,
}: {
  label: string;
  value: number;
  hint: string;
  testId: string;
}) {
  return (
    <div className="rounded-lg border border-border bg-card p-3" data-testid={testId}>
      <p className="type-size-micro text-muted-foreground">{label}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums text-foreground">
        {value.toLocaleString('fr-FR')}
      </p>
      <p className="mt-0.5 type-size-micro text-muted-foreground">{hint}</p>
    </div>
  );
}

function RateCard({
  title,
  rate,
  threshold,
  level,
  note,
}: {
  title: string;
  rate: number;
  threshold: number;
  level: EmailAlertLevel;
  note: string;
}) {
  const meta = ALERT_META[level];
  return (
    <div
      className="space-y-2 rounded-lg border border-border bg-card p-4"
      data-testid="email-rate-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-semibold text-foreground">{title}</h3>
        <Badge variant="soft" tone={meta.tone} size="xs">
          {meta.label}
        </Badge>
      </div>
      <p className="text-2xl font-semibold tabular-nums text-foreground">{formatEmailRate(rate)}</p>
      <p className="type-size-xs text-muted-foreground">
        Seuil recommandé : moins de {formatEmailRate(threshold)} · {note}
      </p>
    </div>
  );
}

function EmailThresholdAlert({ health }: { health: EmailHealthSummary }) {
  const messages: string[] = [];
  if (health.bounceAlert !== 'none') {
    messages.push(
      `Rebonds à ${formatEmailRate(health.bounceRate)} (seuil recommandé < ${formatEmailRate(health.bounceThreshold)})`
    );
  }
  if (health.complaintAlert !== 'none') {
    messages.push(
      `Plaintes à ${formatEmailRate(health.complaintRate)} (seuil recommandé < ${formatEmailRate(health.complaintThreshold)})`
    );
  }
  if (messages.length === 0) {
    return (
      <p className="flex items-start gap-2 rounded-lg border border-success/30 bg-success/5 px-3 py-2 type-size-xs text-foreground">
        <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success-text" aria-hidden />
        Taux de rebond et de plainte sous les seuils recommandés.
      </p>
    );
  }
  const critical = health.bounceAlert === 'critical' || health.complaintAlert === 'critical';
  return (
    <div
      role="status"
      data-testid="email-health-alert"
      className={`flex items-start gap-2 rounded-lg border px-3 py-2 type-size-xs text-foreground ${
        critical ? 'border-destructive/40 bg-destructive/10' : 'border-highlight/40 bg-highlight/10'
      }`}
    >
      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive-text" aria-hidden />
      <div>
        <p className="font-semibold">Seuils de délivrabilité dépassés</p>
        <p className="mt-0.5">{messages.join(' · ')}.</p>
        <p className="mt-0.5 text-muted-foreground">
          Vérifiez les campagnes concernées et la liste de suppression avant de relancer des envois
          de masse.
        </p>
      </div>
    </div>
  );
}

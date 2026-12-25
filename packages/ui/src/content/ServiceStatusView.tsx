// =====================================================================
// 🩺 ServiceStatusView — page publique /statut partagée
// =====================================================================
// Même rendu sur la vitrine et le lecteur : état de la sonde `/healthz` et
// incident en cours (annonce globale de type alerte / urgent). Copie locale
// statique FR/EN, comme WhatsNewView : aucun chargement réseau ici.
// =====================================================================

import * as React from 'react';
import { AlertTriangle, ArrowLeft, CalendarDays } from 'lucide-react';
import type { ApiStatus } from '@qoe/config/service-status';
import {
  formatAnnouncementDate,
  isSafeAnnouncementLink,
  type PublicAnnouncement,
} from '@qoe/config/announcement';
import { cn } from '@qoe/utils/cn';

export interface ServiceStatusViewProps {
  status: ApiStatus;
  locale?: string;
  /** Annonce globale active : affichée seulement si c'est un incident. */
  incident?: PublicAnnouncement | null;
  supportHref?: string;
  whatsNewHref?: string;
  homeHref?: string;
  mainId?: string;
}

const COPY = {
  fr: {
    kicker: 'État du service',
    title: 'Disponibilité de qoefi',
    intro:
      'Cette page vérifie l’état de l’API au moment où vous l’ouvrez. Les incidents en cours sont aussi annoncés en haut des pages.',
    incidentBadge: 'Incident en cours',
    incidentTitle: 'Information sur l’incident',
    incidentLink: 'Voir le détail',
    support: 'Signaler un problème',
    whatsNew: 'Quoi de neuf',
    backHome: 'Retour à l’accueil',
    statuses: {
      operational: {
        label: 'Tous les services répondent',
        description:
          'L’API et les pages publiques fonctionnent normalement. Aucun incident n’est en cours.',
        badge: 'border-success/30 bg-success/10 text-success-text',
        dot: 'bg-success',
      },
      degraded: {
        label: 'Service dégradé',
        description:
          'Une partie du service répond lentement ou incomplètement. Les pages publiques restent accessibles ; réessayez dans quelques instants.',
        badge: 'border-highlight/40 bg-highlight/15 text-foreground',
        dot: 'bg-highlight',
      },
      unavailable: {
        label: 'Service momentanément indisponible',
        description:
          'Qoefi n’a pas pu joindre son serveur à l’instant. Réessayez dans quelques minutes ; si le problème persiste, signalez-le au support.',
        badge: 'border-destructive/30 bg-destructive/10 text-destructive-text',
        dot: 'bg-destructive',
      },
    },
  },
  en: {
    kicker: 'Service status',
    title: 'qoefi availability',
    intro:
      'This page checks the state of the API as you open it. Ongoing incidents are also announced at the top of pages.',
    incidentBadge: 'Ongoing incident',
    incidentTitle: 'Incident information',
    incidentLink: 'View details',
    support: 'Report a problem',
    whatsNew: 'What’s new',
    backHome: 'Back to home',
    statuses: {
      operational: {
        label: 'All services respond',
        description: 'The API and public pages are working normally. No incident is ongoing.',
        badge: 'border-success/30 bg-success/10 text-success-text',
        dot: 'bg-success',
      },
      degraded: {
        label: 'Degraded service',
        description:
          'Part of the service responds slowly or incompletely. Public pages remain accessible; try again in a few moments.',
        badge: 'border-highlight/40 bg-highlight/15 text-foreground',
        dot: 'bg-highlight',
      },
      unavailable: {
        label: 'Service temporarily unavailable',
        description:
          'Qoefi could not reach its server right now. Try again in a few minutes; if the problem persists, report it to support.',
        badge: 'border-destructive/30 bg-destructive/10 text-destructive-text',
        dot: 'bg-destructive',
      },
    },
  },
} as const;

export function isIncidentAnnouncement(
  announcement: PublicAnnouncement | null | undefined
): announcement is PublicAnnouncement {
  return !!announcement && (announcement.type === 'warning' || announcement.type === 'critical');
}

export function ServiceStatusView({
  status,
  locale,
  incident,
  supportHref = '/support',
  whatsNewHref = '/quoi-de-neuf',
  homeHref,
  mainId,
}: ServiceStatusViewProps) {
  const isEn = Boolean(locale?.toLowerCase().startsWith('en'));
  const copy = isEn ? COPY.en : COPY.fr;
  const statusCopy = copy.statuses[status];
  const activeIncident = isIncidentAnnouncement(incident) ? incident : null;
  const incidentDate = activeIncident
    ? formatAnnouncementDate(activeIncident.publishedAt, isEn ? 'en' : 'fr')
    : null;
  const incidentLink =
    activeIncident?.linkUrl && isSafeAnnouncementLink(activeIncident.linkUrl)
      ? activeIncident.linkUrl
      : null;

  return (
    <main
      id={mainId}
      tabIndex={mainId ? -1 : undefined}
      className="mx-auto min-h-screen w-full max-w-2xl bg-background px-6 py-16 text-foreground outline-none"
    >
      {homeHref && (
        <a
          href={homeHref}
          className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
        >
          <ArrowLeft className="size-4" aria-hidden />
          {copy.backHome}
        </a>
      )}
      <p className="type-size-xs font-semibold uppercase tracking-wider text-muted-foreground">
        {copy.kicker}
      </p>
      <h1 className="mt-2 text-3xl font-bold tracking-tight">{copy.title}</h1>
      <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{copy.intro}</p>

      <section
        aria-live="polite"
        className="mt-8 flex items-start gap-3 rounded-2xl border border-border/60 bg-card p-5"
      >
        <span aria-hidden className={cn('mt-1.5 size-2.5 shrink-0 rounded-full', statusCopy.dot)} />
        <div className="min-w-0">
          <p
            className={cn(
              'inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide',
              statusCopy.badge
            )}
          >
            {statusCopy.label}
          </p>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            {statusCopy.description}
          </p>
        </div>
      </section>

      {activeIncident && (
        <section
          aria-labelledby="service-incident-title"
          className="mt-4 rounded-2xl border border-destructive/30 bg-destructive/5 p-5"
        >
          <p className="inline-flex items-center gap-1.5 rounded-full border border-destructive/30 bg-destructive/10 px-2.5 py-0.5 type-size-xs font-semibold uppercase tracking-wide text-destructive-text">
            <AlertTriangle className="size-3.5" aria-hidden />
            {copy.incidentBadge}
          </p>
          <h2 id="service-incident-title" className="mt-3 text-base font-semibold text-foreground">
            {copy.incidentTitle}
          </h2>
          <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-foreground">
            {activeIncident.message}
          </p>
          {incidentDate && (
            <time
              dateTime={activeIncident.publishedAt}
              className="mt-2 inline-flex items-center gap-1 type-size-micro text-muted-foreground"
            >
              <CalendarDays className="size-3" aria-hidden />
              {incidentDate}
            </time>
          )}
          {incidentLink && (
            <div className="mt-3">
              <a
                href={incidentLink}
                className="text-sm font-medium text-foreground underline underline-offset-4 hover:text-primary"
              >
                {activeIncident.linkText || copy.incidentLink}
              </a>
            </div>
          )}
        </section>
      )}

      <div className="mt-6 flex flex-wrap items-center gap-4 text-sm">
        <a
          href={supportHref}
          className="font-medium text-foreground underline underline-offset-4 hover:text-primary"
        >
          {copy.support}
        </a>
        <a
          href={whatsNewHref}
          className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
        >
          {copy.whatsNew}
        </a>
      </div>
    </main>
  );
}

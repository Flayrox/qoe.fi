'use client';

// =====================================================================
// 🛠️ ServiceMessageView — pages stables « maintenance » et « hors ligne »
// =====================================================================
// Deux écrans qui ne dépendent d'aucune API : ils restent lisibles quand le
// serveur est en maintenance ou quand le réseau du visiteur est coupé.
// Le bandeau `OfflineNotice` réutilise la même copie sans navigation.
// =====================================================================

import * as React from 'react';
import { CloudOff, RefreshCw, Wrench, ExternalLink } from 'lucide-react';
import { cn } from '@qoe/utils/cn';
import { Button } from '../primitives/button/button';

type ServiceMessageLocale = 'fr' | 'en';

const COPY = {
  fr: {
    maintenanceKicker: 'Maintenance',
    maintenanceTitle: 'qoefi revient dans un instant',
    maintenanceBody:
      'Nous mettons la plateforme à jour pour améliorer la lecture et la publication. Les pages ouvertes restent consultables.',
    maintenanceUntil: 'Retour prévu',
    maintenanceHint: 'Suivez l’état du service pour savoir quand tout est revenu à la normale.',
    offlineKicker: 'Hors ligne',
    offlineTitle: 'Vous n’êtes pas connecté à Internet',
    offlineBody:
      'Les pages déjà ouvertes restent lisibles. Reconnectez-vous puis réessayez pour reprendre la navigation.',
    retry: 'Réessayer',
    status: 'État du service',
    support: 'Signaler un problème',
    home: 'Retour à l’accueil',
    offlineBanner: 'Vous êtes hors ligne. Vérifiez votre connexion puis réessayez.',
  },
  en: {
    maintenanceKicker: 'Maintenance',
    maintenanceTitle: 'qoefi will be back shortly',
    maintenanceBody:
      'We are updating the platform to improve reading and publishing. Pages already open remain available.',
    maintenanceUntil: 'Expected return',
    maintenanceHint: 'Follow the service status to know when everything is back to normal.',
    offlineKicker: 'Offline',
    offlineTitle: 'You are not connected to the Internet',
    offlineBody: 'Pages already open remain readable. Reconnect and try again to keep browsing.',
    retry: 'Try again',
    status: 'Service status',
    support: 'Report a problem',
    home: 'Back to home',
    offlineBanner: 'You are offline. Check your connection and try again.',
  },
} as const;

function resolveLocale(locale?: string): ServiceMessageLocale {
  return locale?.toLowerCase().startsWith('en') ? 'en' : 'fr';
}

function formatUntil(value: string | undefined, locale: ServiceMessageLocale): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  try {
    return new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(date);
  } catch {
    return null;
  }
}

export interface MaintenanceViewProps {
  locale?: string;
  message?: string;
  until?: string;
  statusHref?: string;
  supportHref?: string;
  homeHref?: string;
  mainId?: string;
}

export function MaintenanceView({
  locale,
  message,
  until,
  statusHref = '/statut',
  supportHref = '/support',
  homeHref = '/',
  mainId,
}: MaintenanceViewProps) {
  const lang = resolveLocale(locale);
  const copy = COPY[lang];
  const untilLabel = formatUntil(until, lang);
  const detail = message?.trim() || copy.maintenanceBody;

  return (
    <main
      id={mainId}
      tabIndex={mainId ? -1 : undefined}
      className="flex min-h-screen w-full flex-col items-center justify-center bg-background px-5 py-16 text-foreground outline-none"
    >
      <div className="w-full max-w-lg rounded-2xl border border-border/60 bg-card p-6 text-center shadow-2xs sm:p-8">
        <span
          aria-hidden
          className="mx-auto flex size-12 items-center justify-center rounded-full bg-highlight/15 text-highlight"
        >
          <Wrench className="size-5" />
        </span>
        <p className="mt-5 type-size-xs font-semibold uppercase tracking-wider text-muted-foreground">
          {copy.maintenanceKicker}
        </p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
          {copy.maintenanceTitle}
        </h1>
        <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-muted-foreground">
          {detail}
        </p>
        {untilLabel && (
          <p className="mt-3 text-xs font-medium text-foreground">
            {copy.maintenanceUntil} : {untilLabel}
          </p>
        )}
        <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{copy.maintenanceHint}</p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
          <Button
            type="button"
            variant="solid"
            tone="neutral"
            size="sm"
            onClick={() => window.location.reload()}
          >
            <RefreshCw className="size-3.5" aria-hidden />
            {copy.retry}
          </Button>
          <Button asChild variant="outline" tone="neutral" size="sm">
            <a href={statusHref}>
              <ExternalLink className="size-3.5" aria-hidden />
              {copy.status}
            </a>
          </Button>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <a href={supportHref} className="underline underline-offset-4 hover:text-foreground">
            {copy.support}
          </a>
          <a href={homeHref} className="underline underline-offset-4 hover:text-foreground">
            {copy.home}
          </a>
        </div>
      </div>
    </main>
  );
}

export interface OfflineViewProps {
  locale?: string;
  homeHref?: string;
  statusHref?: string;
  mainId?: string;
}

export function OfflineView({ locale, homeHref, statusHref, mainId }: OfflineViewProps) {
  const copy = COPY[resolveLocale(locale)];

  return (
    <main
      id={mainId}
      tabIndex={mainId ? -1 : undefined}
      className="flex min-h-screen w-full flex-col items-center justify-center bg-background px-5 py-16 text-foreground outline-none"
    >
      <div className="w-full max-w-lg rounded-2xl border border-border/60 bg-card p-6 text-center shadow-2xs sm:p-8">
        <span
          aria-hidden
          className="mx-auto flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground"
        >
          <CloudOff className="size-5" />
        </span>
        <p className="mt-5 type-size-xs font-semibold uppercase tracking-wider text-muted-foreground">
          {copy.offlineKicker}
        </p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">{copy.offlineTitle}</h1>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{copy.offlineBody}</p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
          <Button
            type="button"
            variant="solid"
            tone="neutral"
            size="sm"
            onClick={() => window.location.reload()}
          >
            <RefreshCw className="size-3.5" aria-hidden />
            {copy.retry}
          </Button>
          {homeHref && (
            <Button asChild variant="outline" tone="neutral" size="sm">
              <a href={homeHref}>{copy.home}</a>
            </Button>
          )}
        </div>
        {statusHref && (
          <p className="mt-4 text-xs text-muted-foreground">
            <a href={statusHref} className="underline underline-offset-4 hover:text-foreground">
              {copy.status}
            </a>
          </p>
        )}
      </div>
    </main>
  );
}

export interface OfflineNoticeProps {
  locale?: string;
  className?: string;
}

/**
 * Bandeau non modal affiché dès que le navigateur passe hors ligne. Il ne
 * remplace pas la page : le contenu déjà rendu reste utilisable et l'état
 * est annoncé poliment aux lecteurs d'écran.
 */
export function OfflineNotice({ locale, className }: OfflineNoticeProps) {
  const copy = COPY[resolveLocale(locale)];
  const [offline, setOffline] = React.useState(false);

  React.useEffect(() => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) setOffline(true);
    const goOffline = () => setOffline(true);
    const goOnline = () => setOffline(false);
    window.addEventListener('offline', goOffline);
    window.addEventListener('online', goOnline);
    return () => {
      window.removeEventListener('offline', goOffline);
      window.removeEventListener('online', goOnline);
    };
  }, []);

  if (!offline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'fixed inset-x-3 bottom-3 z-toast mx-auto flex max-w-xl flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 text-xs font-medium text-card-foreground shadow-lg',
        className
      )}
    >
      <span className="inline-flex items-center gap-2">
        <CloudOff className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        {copy.offlineBanner}
      </span>
      <Button
        type="button"
        variant="outline"
        tone="neutral"
        size="xs"
        onClick={() => window.location.reload()}
      >
        {copy.retry}
      </Button>
    </div>
  );
}

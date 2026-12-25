'use client';

// =====================================================================
// 📣 InvertedCurveBanner — bandeau d'annonce global de la plateforme
// =====================================================================
// Le nom est conservé pour la compatibilité des appelants (admin, placements,
// lecteur). Le rendu a été repris : plus de couleurs en dur ni de bandeau
// suspendu qui tronque le message. Il repose sur les jetons du thème, affiche
// le type d'annonce, sa date, un lien vers le détail (par défaut la page
// « Quoi de neuf ») et mémorise la fermeture par annonce.
//
// `placement="fixed"` (défaut) : bandeau collé en haut de l'écran, utilisé par
// le lecteur. `placement="inline"` : dans le flux, utilisé par la vitrine,
// les publications et l'aperçu de la console.
// =====================================================================

import React, { useEffect, useState } from 'react';
import {
  Sparkles,
  Info,
  AlertTriangle,
  AlertCircle,
  X,
  ArrowRight,
  CalendarDays,
} from 'lucide-react';
import { cn } from '@qoe/utils/cn';
import { IconButton } from '../primitives/icon-button/icon-button';
import { Button } from '../primitives/button/button';

export type AnnouncementType = 'promo' | 'info' | 'warning' | 'critical';

export interface InvertedCurveBannerProps {
  id?: string;
  message: string;
  type?: AnnouncementType;
  linkUrl?: string;
  linkText?: string;
  /** Date de publication (AAAA-MM-JJ ou ISO). */
  publishedAt?: string;
  dismissible?: boolean;
  onDismiss?: () => void;
  className?: string;
  locale?: 'fr' | 'en';
  placement?: 'fixed' | 'inline';
}

const COPY = {
  fr: {
    regionLabel: 'Annonce de la plateforme',
    close: "Fermer l'annonce",
    discover: 'Découvrir',
    whatsNew: 'Quoi de neuf',
    badges: { promo: 'Nouveau', info: 'Info', warning: 'Alerte', critical: 'Urgent' },
  },
  en: {
    regionLabel: 'Platform announcement',
    close: 'Dismiss announcement',
    discover: 'Discover',
    whatsNew: "What's new",
    badges: { promo: 'New', info: 'Info', warning: 'Warning', critical: 'Urgent' },
  },
} as const;

const TYPE_CONFIG: Record<
  AnnouncementType,
  {
    icon: React.ComponentType<{ className?: string }>;
    iconClass: string;
    badgeClass: string;
  }
> = {
  promo: {
    icon: Sparkles,
    iconClass: 'text-primary',
    badgeClass: 'border-primary/25 bg-primary/10 text-primary',
  },
  info: {
    icon: Info,
    iconClass: 'text-muted-foreground',
    badgeClass: 'border-border bg-muted text-foreground',
  },
  warning: {
    icon: AlertTriangle,
    iconClass: 'text-highlight',
    badgeClass: 'border-highlight/40 bg-highlight/15 text-foreground',
  },
  critical: {
    icon: AlertCircle,
    iconClass: 'text-destructive-text',
    badgeClass: 'border-destructive/30 bg-destructive/10 text-destructive-text',
  },
};

/** Date lisible et déterministe, ou null si la valeur est illisible. */
export function formatAnnouncementDate(
  value: string | undefined,
  locale: 'fr' | 'en'
): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const parsed = new Date(trimmed.length === 10 ? `${trimmed}T00:00:00Z` : trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  try {
    return new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(parsed);
  } catch {
    return null;
  }
}

function defaultLinkLabel(linkUrl: string, locale: 'fr' | 'en'): string {
  const copy = COPY[locale];
  return /\/quoi-de-neuf(?:\/|$|\?)/.test(linkUrl) ? copy.whatsNew : copy.discover;
}

export function InvertedCurveBanner({
  id,
  message,
  type = 'promo',
  linkUrl,
  linkText,
  publishedAt,
  dismissible = true,
  onDismiss,
  className,
  locale = 'fr',
  placement = 'fixed',
}: InvertedCurveBannerProps) {
  const copy = COPY[locale] ?? COPY.fr;
  const [isVisible, setIsVisible] = useState(true);

  const storageKey = id ? `qoe_dismissed_announcement_${id}` : null;

  useEffect(() => {
    if (!storageKey || typeof window === 'undefined') return;
    // F138 — l'écriture était protégée, pas la lecture : en navigation privée
    // Safari lève une SecurityError et l'annonce cassait tout l'écran.
    try {
      if (window.localStorage.getItem(storageKey) === 'true') {
        setIsVisible(false);
        return;
      }
    } catch {
      // Stockage refusé : l'annonce reste affichée, rien d'autre ne dépend de
      // la persistance.
    }
    setIsVisible(true);
  }, [storageKey]);

  const handleDismiss = () => {
    setIsVisible(false);
    if (storageKey && typeof window !== 'undefined') {
      try {
        localStorage.setItem(storageKey, 'true');
      } catch {
        // Ignorer en mode navigation privée
      }
    }
    onDismiss?.();
  };

  if (!message || !isVisible) {
    return null;
  }

  const config = TYPE_CONFIG[type] ?? TYPE_CONFIG.promo;
  const IconComponent = config.icon;
  const formattedDate = formatAnnouncementDate(publishedAt, locale);

  const banner = (
    <div
      role="region"
      aria-label={copy.regionLabel}
      className={cn(
        'pointer-events-auto flex w-full max-w-4xl items-start gap-2 border border-border bg-card/95 px-3 py-2.5 text-card-foreground shadow-lg backdrop-blur-md sm:items-center sm:gap-3 sm:px-4',
        placement === 'fixed' ? 'rounded-b-2xl border-t-0' : 'rounded-2xl',
        className
      )}
    >
      <span
        className={cn(
          'hidden shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 type-size-micro font-bold uppercase tracking-wider sm:inline-flex',
          config.badgeClass
        )}
      >
        <IconComponent className={cn('size-3', config.iconClass)} aria-hidden />
        {copy.badges[type] ?? copy.badges.promo}
      </span>

      <span className={cn('mt-0.5 shrink-0 sm:hidden', config.iconClass)} aria-hidden>
        <IconComponent className="size-4" />
      </span>

      <div className="min-w-0 flex-1">
        <p className="line-clamp-3 text-xs font-medium leading-snug text-foreground sm:line-clamp-2 sm:text-sm">
          {message}
        </p>
        {formattedDate && (
          <time
            dateTime={publishedAt}
            className="mt-0.5 inline-flex items-center gap-1 type-size-micro text-muted-foreground"
          >
            <CalendarDays className="size-3" aria-hidden />
            {formattedDate}
          </time>
        )}
      </div>

      {linkUrl && (
        <Button
          asChild
          variant="outline"
          tone="neutral"
          size="xs"
          iconSize="xs"
          className="shrink-0 rounded-full"
        >
          <a href={linkUrl}>
            <span className="hidden sm:inline">
              {linkText || defaultLinkLabel(linkUrl, locale)}
            </span>
            <ArrowRight aria-hidden />
          </a>
        </Button>
      )}

      {dismissible && (
        <IconButton
          label={copy.close}
          tooltip={false}
          size="xs"
          onClick={handleDismiss}
          className="shrink-0 rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <X className="size-3.5" />
        </IconButton>
      )}
    </div>
  );

  if (placement === 'inline') {
    return <div className="flex w-full justify-center px-3 py-2">{banner}</div>;
  }

  return (
    <aside className="pointer-events-none fixed inset-x-0 top-0 z-modal flex justify-center px-3 select-none">
      {banner}
    </aside>
  );
}

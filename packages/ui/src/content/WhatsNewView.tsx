// =====================================================================
// 📰 WhatsNewView — page publique « Quoi de neuf »
// =====================================================================
// Rend le journal des versions (`@qoe/config/changelog`) en chronologie
// lisible, en français ou en anglais. Composant serveur pur : aucune donnée
// chargée ici, aucune base à migrer — ajouter une entrée au fichier suffit.
// =====================================================================

import * as React from 'react';
import { Check } from 'lucide-react';
import {
  CHANGELOG_KIND_COPY,
  formatReleaseDate,
  getReleases,
  localizedChangelogText,
  type ChangelogKind,
  type ChangelogRelease,
} from '@qoe/config/changelog';
import { cn } from '@qoe/utils/cn';

export interface WhatsNewViewProps {
  locale?: string;
  entries?: readonly ChangelogRelease[];
  homeHref?: string;
  supportHref?: string;
  /** Identifiant d'ancre pour le lien d'évitement (pages hors coquille). */
  mainId?: string;
}

const COPY = {
  fr: {
    brand: 'qoefi',
    kicker: 'Quoi de neuf',
    title: 'Les nouveautés de qoefi',
    intro:
      'Chaque mise à jour notable est notée ici : nouveautés, améliorations et correctifs. Les annonces affichées en haut des pages renvoient vers cette liste.',
    empty: 'Les premières nouveautés arrivent bientôt.',
    backHome: 'Retour à l’accueil',
    support: 'Signaler un problème',
    highlightsLabel: 'À retenir',
    version: 'Version',
  },
  en: {
    brand: 'qoefi',
    kicker: 'What’s new',
    title: 'What’s new in qoefi',
    intro:
      'Every notable update is listed here: new features, improvements and fixes. Announcements shown at the top of pages point to this list.',
    empty: 'The first updates are coming soon.',
    backHome: 'Back to home',
    support: 'Report a problem',
    highlightsLabel: 'Highlights',
    version: 'Version',
  },
} as const;

const KIND_BADGE: Record<ChangelogKind, string> = {
  feature: 'border-primary/25 bg-primary/10 text-primary',
  improvement: 'border-success/30 bg-success/10 text-success-text',
  fix: 'border-border bg-muted text-muted-foreground',
  announcement: 'border-highlight/40 bg-highlight/15 text-foreground',
};

export function WhatsNewView({
  locale,
  entries,
  homeHref = '/',
  supportHref = '/support',
  mainId,
}: WhatsNewViewProps) {
  const isEn = Boolean(locale?.toLowerCase().startsWith('en'));
  const copy = isEn ? COPY.en : COPY.fr;
  const releases = getReleases(entries);

  return (
    <main
      id={mainId}
      tabIndex={mainId ? -1 : undefined}
      className="min-h-screen bg-background text-foreground outline-none"
    >
      <div className="mx-auto w-full max-w-3xl px-5 py-12 sm:px-6 sm:py-16">
        <header className="mb-10">
          <div className="mb-6 flex items-center justify-between gap-4">
            <a
              href={homeHref}
              className="font-sans text-lg font-semibold tracking-tight text-foreground"
            >
              {copy.brand}
            </a>
            <nav className="flex items-center gap-4 text-xs font-medium">
              <a
                href={homeHref}
                className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
              >
                {copy.backHome}
              </a>
              <a
                href={supportHref}
                className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
              >
                {copy.support}
              </a>
            </nav>
          </div>
          <p className="type-size-xs font-semibold uppercase tracking-wider text-primary">
            {copy.kicker}
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">{copy.title}</h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground">
            {copy.intro}
          </p>
        </header>

        {releases.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border/60 bg-muted/20 px-6 py-12 text-center">
            <p className="text-sm text-muted-foreground">{copy.empty}</p>
          </div>
        ) : (
          <ol className="space-y-6">
            {releases.map((release) => {
              const kindLabel = localizedChangelogText(CHANGELOG_KIND_COPY[release.kind], locale);
              return (
                <li key={release.id}>
                  <article
                    id={release.id}
                    className="rounded-2xl border border-border/60 bg-card p-5 shadow-2xs sm:p-6"
                  >
                    <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <time dateTime={release.date} className="font-medium">
                        {formatReleaseDate(release.date, locale)}
                      </time>
                      <span
                        className={cn(
                          'rounded-full border px-2 py-0.5 type-size-micro font-semibold uppercase tracking-wide',
                          KIND_BADGE[release.kind]
                        )}
                      >
                        {kindLabel}
                      </span>
                      {release.version && (
                        <span className="type-size-micro text-muted-foreground/80">
                          {copy.version} {release.version}
                        </span>
                      )}
                    </div>
                    <h2 className="text-lg font-semibold tracking-tight text-foreground sm:text-xl">
                      {localizedChangelogText(release.title, locale)}
                    </h2>
                    <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                      {localizedChangelogText(release.summary, locale)}
                    </p>
                    {release.highlights.length > 0 && (
                      <ul
                        aria-label={copy.highlightsLabel}
                        className="mt-4 space-y-2 border-t border-border/40 pt-4"
                      >
                        {release.highlights.map((highlight, index) => (
                          <li
                            key={index}
                            className="flex items-start gap-2 text-sm leading-relaxed text-foreground"
                          >
                            <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                            <span>{localizedChangelogText(highlight, locale)}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </article>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </main>
  );
}

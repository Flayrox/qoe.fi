// =====================================================================
// 📰 whats-new-data.ts — Source de la page « Nouveautés » mobile
// =====================================================================
// Réutilise `@qoe/config/changelog` (même structure éditoriale que
// apps/core /quoi-de-neuf) et préfixe l'entrée Qoe Mobile v2.
// =====================================================================

import {
  CHANGELOG_KIND_COPY,
  getReleases,
  localizedChangelogText,
  type ChangelogKind,
  type ChangelogRelease,
} from '@qoe/config/changelog';
import { formatDate } from '@qoe/formatters';
import { getI18n } from '@qoe/i18n/core';

export type WhatsNewFilter = 'all' | ChangelogKind;

export const MOBILE_V2_RELEASE: ChangelogRelease = {
  id: '2026-12-25-qoe-mobile-v2',
  date: '2026-12-25',
  version: '2026.12-m2',
  kind: 'feature',
  title: {
    fr: 'Qoe Mobile v2 : design OLED, Notes d’ebooks & parité lecteur',
    en: 'Qoe Mobile v2: OLED design, Ebook notes & reader parity',
  },
  summary: {
    fr: 'Nouvelle interface native opaque noir OLED et blanc pur, chrome en verre liquide, typographie éditoriale Newsreader et accès direct à vos abonnements, au support et aux notes de lecture.',
    en: 'New native opaque OLED black and pure white interface, liquid glass chrome, Newsreader editorial typography, and direct access to subscriptions, support and reading notes.',
  },
  highlights: [
    {
      fr: 'Portefeuille, abonnements newsletters et Qoe Plus réunis dans /billing.',
      en: 'Wallet, newsletter subscriptions and Qoe Plus unified under /billing.',
    },
    {
      fr: 'Centre d’aide, tickets de support et accès aux recours réunis dans /support.',
      en: 'Help centre, support tickets and moderation appeals unified under /support.',
    },
    {
      fr: 'Onglet Notes dans Mes livres pour retrouver et rechercher toutes vos annotations EPUB.',
      en: 'Notes tab in My Books to browse and search all your EPUB annotations.',
    },
    {
      fr: 'Icônes 100 % Lucide, retours haptiques matériels et transitions fluides respectant « Réduire les animations ».',
      en: '100% Lucide icons, hardware haptics and smooth transitions respecting Reduce Motion.',
    },
  ],
};

export function getActiveWhatsNewLocale(): string {
  const locale = getI18n().locale?.trim();
  return locale?.toLowerCase().startsWith('en') ? 'en' : 'fr';
}

export function getMobileWhatsNewReleases(): ChangelogRelease[] {
  return getReleases([MOBILE_V2_RELEASE, ...getReleases()]);
}

export function filterWhatsNewReleases(
  entries: readonly ChangelogRelease[],
  filter: WhatsNewFilter
): ChangelogRelease[] {
  if (filter === 'all') return [...entries];
  return entries.filter((entry) => entry.kind === filter);
}

export function getReleaseKindLabel(kind: ChangelogKind, locale: string): string {
  return localizedChangelogText(CHANGELOG_KIND_COPY[kind], locale);
}

export function formatWhatsNewDate(date: string, locale: string): string {
  const parsed = new Date(date.length === 10 ? `${date}T00:00:00Z` : date);
  if (Number.isNaN(parsed.getTime())) return date;
  return formatDate(
    parsed,
    { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' },
    locale
  );
}

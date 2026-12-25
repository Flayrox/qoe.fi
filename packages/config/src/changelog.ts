// =====================================================================
// 📰 @qoe/config/changelog — journal public des versions de qoefi
// =====================================================================
// Source unique et versionnée de la page « Quoi de neuf ». Un ajout se fait
// ici, sans toucher aux apps : la page, la sitemap et les tests suivent.
// Chaque entrée porte sa copie FR et EN (le visiteur choisit sa langue).
// =====================================================================

export type ChangelogLocale = 'fr' | 'en';

export interface LocalizedChangelogText {
  fr: string;
  en: string;
}

export type ChangelogKind = 'feature' | 'improvement' | 'fix' | 'announcement';

export interface ChangelogRelease {
  /** Identifiant stable (ancre, clé React, lien partageable). */
  id: string;
  /** Date de publication au format AAAA-MM-JJ (tri lexical = tri chronologique). */
  date: string;
  /** Version lisible indicative (« 2026.12 »). */
  version?: string;
  kind: ChangelogKind;
  title: LocalizedChangelogText;
  summary: LocalizedChangelogText;
  highlights: LocalizedChangelogText[];
}

export const CHANGELOG_KIND_COPY: Record<ChangelogKind, LocalizedChangelogText> = {
  feature: { fr: 'Nouveauté', en: 'New' },
  improvement: { fr: 'Amélioration', en: 'Improvement' },
  fix: { fr: 'Correctif', en: 'Fix' },
  announcement: { fr: 'Annonce', en: 'Announcement' },
};

// Du plus récent au plus ancien. getReleases() retrie pour rester sûr même
// si une entrée est ajoutée en bas du tableau.
export const RELEASES: readonly ChangelogRelease[] = [
  {
    id: '2026-12-24-banniere-et-quoi-de-neuf',
    date: '2026-12-24',
    version: '2026.12',
    kind: 'feature',
    title: {
      fr: 'Une bannière d’annonce claire et une page « Quoi de neuf »',
      en: 'A clearer announcement banner and a What’s new page',
    },
    summary: {
      fr: 'Les annonces de la plateforme s’affichent en haut des pages avec leur date, un lien vers le détail et une fermeture mémorisée. L’historique des versions vit sur une page publique.',
      en: 'Platform announcements now appear at the top of pages with their date, a link to the details and a remembered dismissal. Version history lives on a public page.',
    },
    highlights: [
      {
        fr: 'Une bannière lisible sur mobile comme sur ordinateur, avec le type d’annonce et sa date.',
        en: 'A banner that reads well on mobile and desktop, with the announcement type and its date.',
      },
      {
        fr: 'La page « Quoi de neuf » garde l’historique des nouveautés, améliorations et correctifs.',
        en: 'The What’s new page keeps the history of new features, improvements and fixes.',
      },
      {
        fr: 'Fermer une annonce la masque pour ce visiteur, sans la réafficher à chaque page.',
        en: 'Dismissing an announcement hides it for that visitor, without showing it again on every page.',
      },
    ],
  },
  {
    id: '2026-12-10-design-system',
    date: '2026-12-10',
    version: '2026.11',
    kind: 'improvement',
    title: {
      fr: 'Un design system documenté, thème clair et sombre',
      en: 'A documented design system, with light and dark themes',
    },
    summary: {
      fr: 'Les composants partagés ont une fiche publique : usage, accessibilité, poids et code source. Le thème suit le choix de chacun.',
      en: 'Shared components have a public sheet: usage, accessibility, weight and source code. The theme follows each person’s choice.',
    },
    highlights: [
      {
        fr: 'Cinquante composants documentés dans le pack UI, avec leurs exemples réels.',
        en: 'Fifty documented components in the UI pack, with real examples.',
      },
      {
        fr: 'Accessibilité et poids mesurés sur chaque fiche, visibles par tous.',
        en: 'Accessibility and weight measured on every sheet, visible to all.',
      },
      {
        fr: 'Thème clair et thème sombre sur l’ensemble des applications.',
        en: 'Light and dark themes across every app.',
      },
    ],
  },
  {
    id: '2026-12-05-lire-ecrire-echanger',
    date: '2026-12-05',
    version: '2026.10',
    kind: 'feature',
    title: {
      fr: 'Lire un livre, annoter un article, publier une pensée',
      en: 'Read a book, annotate an article, publish a thought',
    },
    summary: {
      fr: 'La bibliothèque accueille les livres EPUB, les articles se surlignent et s’annotent, et le fil de pensées rassemble les écrits courts.',
      en: 'The library welcomes EPUB books, articles can be highlighted and annotated, and the thoughts feed gathers short writing.',
    },
    highlights: [
      {
        fr: 'Bibliothèque avec livres EPUB, notes et reprise de lecture.',
        en: 'Library with EPUB books, notes and reading progress.',
      },
      {
        fr: 'Annotations publiques ou privées sur les articles.',
        en: 'Public or private annotations on articles.',
      },
      {
        fr: 'Fil de pensées pour écrire court et échanger avec les lecteurs.',
        en: 'Thoughts feed to write short posts and talk with readers.',
      },
    ],
  },
  {
    id: '2026-11-20-securite-et-transparence',
    date: '2026-11-20',
    version: '2026.09',
    kind: 'announcement',
    title: {
      fr: 'Sécurité et transparence au centre',
      en: 'Security and transparency at the centre',
    },
    summary: {
      fr: 'Connexion renforcée, consentement aux traceurs expliqué et recours accessibles depuis le centre d’aide.',
      en: 'Stronger sign-in, clear tracker consent and appeals reachable from the help centre.',
    },
    highlights: [
      {
        fr: 'Double authentification pour les accès d’administration.',
        en: 'Two-factor authentication for administration access.',
      },
      {
        fr: 'Bandeau de consentement : refuser est aussi simple qu’accepter.',
        en: 'Consent banner: refusing is as easy as accepting.',
      },
      {
        fr: 'Signalement et recours accessibles sans créer de compte.',
        en: 'Reporting and appeals accessible without creating an account.',
      },
    ],
  },
];

/** Entrées triées de la plus récente à la plus ancienne (copie défensive). */
export function getReleases(entries: readonly ChangelogRelease[] = RELEASES): ChangelogRelease[] {
  return [...entries].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

/** Choisit la copie FR ou EN, avec repli sur le français. */
export function localizedChangelogText(text: LocalizedChangelogText, locale?: string): string {
  return locale?.toLowerCase().startsWith('en') ? text.en : text.fr;
}

/**
 * Formate une date AAAA-MM-JJ en clair, de façon déterministe (UTC).
 * Une date illisible est rendue telle quelle plutôt que de casser la page.
 */
export function formatReleaseDate(date: string, locale?: string): string {
  const parsed = new Date(date.length === 10 ? `${date}T00:00:00Z` : date);
  if (Number.isNaN(parsed.getTime())) return date;
  try {
    return new Intl.DateTimeFormat(locale?.toLowerCase().startsWith('en') ? 'en-GB' : 'fr-FR', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(parsed);
  } catch {
    return date;
  }
}

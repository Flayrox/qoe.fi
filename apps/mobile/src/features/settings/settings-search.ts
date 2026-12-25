// =====================================================================
// 🔍 settings-search — Index statique & recherche instantanée Réglages
// =====================================================================
// Module pur (zéro import React Native) : filtrage insensible à la casse
// et aux accents sur le titre, la description, la section et les mots-clés.
// Testé dans `settings-search.test.ts`.
// =====================================================================

export type SettingsSearchIconKey =
  | 'user'
  | 'users'
  | 'info'
  | 'palette'
  | 'globe'
  | 'bell'
  | 'shield'
  | 'lock'
  | 'download'
  | 'credit-card'
  | 'sparkles'
  | 'file-text'
  | 'activity'
  | 'life-buoy'
  | 'scale'
  | 'wrench'
  | 'key'
  | 'eye-off'
  | 'trash'
  | 'sliders'
  | 'smartphone';

export interface SettingsSearchEntry {
  id: string;
  title: string;
  description: string;
  section: string;
  route:
    | '/settings/edit-profile'
    | '/settings/accounts'
    | '/settings/account'
    | '/settings/appearance'
    | '/settings/language'
    | '/settings/notifications'
    | '/settings/privacy'
    | '/settings/security'
    | '/settings/data'
    | '/settings/appeals'
    | '/billing'
    | '/support'
    | '/whats-new'
    | '/legal'
    | '/service-status'
    | '/dev/ui-lab';
  icon: SettingsSearchIconKey;
  keywords: readonly string[];
  devOnly?: boolean;
}

export interface SettingsTranslate {
  (key: string, defaultMessage: string): string;
}

const DEFAULT_TRANSLATE: SettingsTranslate = (_key, defaultMessage) => defaultMessage;

/**
 * Normalise une chaîne pour la recherche instantanée : minuscules,
 * suppression des diacritiques (accents FR/EN) et espaces compactés.
 */
export function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Construit l'index complet des sections et sous-réglages recherchables.
 * Passable avec le traducteur `t` côté UI ou sans argument côté tests.
 */
export function getSettingsSearchIndex(
  tr: SettingsTranslate = DEFAULT_TRANSLATE,
  options: { includeDev?: boolean } = {}
): SettingsSearchEntry[] {
  const secAccount = tr('settings.section_account', 'Compte');
  const secExperience = tr('settings.section_experience', 'Expérience');
  const secSecurity = tr('settings.section_danger', 'Données & sécurité');
  const secBilling = tr('settings.section_billing', 'Abonnements & nouveautés');
  const secAbout = tr('settings.about', 'À propos');
  const secDev = tr('settings.section_dev', 'Développement');

  const entries: SettingsSearchEntry[] = [
    // ── Compte ───────────────────────────────────────────────────────
    {
      id: 'edit-profile',
      title: tr('settings.profile', 'Profil'),
      description: tr('settings.profile_desc', 'Nom, bio, photo, bannière, localisation'),
      section: secAccount,
      route: '/settings/edit-profile',
      icon: 'user',
      keywords: [
        'profil',
        'profile',
        'nom',
        'name',
        'username',
        'pseudo',
        'handle',
        'bio',
        'avatar',
        'photo',
        'banniere',
        'banner',
        'localisation',
        'ville',
        'pronoms',
      ],
    },
    {
      id: 'accounts',
      title: tr('settings.accounts', 'Comptes & sessions'),
      description: tr('settings.accounts_desc', 'Basculer, ajouter ou retirer un compte'),
      section: secAccount,
      route: '/settings/accounts',
      icon: 'users',
      keywords: [
        'comptes',
        'multi-comptes',
        'basculer',
        'switch',
        'ajouter',
        'retirer',
        'sessions',
        'identite',
      ],
    },
    {
      id: 'account-info',
      title: tr('settings.account_info', 'Informations du compte'),
      description: tr('settings.account_info_desc', 'Email, rôle, mot de passe, déconnexion'),
      section: secAccount,
      route: '/settings/account',
      icon: 'info',
      keywords: ['compte', 'email', 'adresse', 'role', 'membre', 'identifiant', 'deconnexion'],
    },
    {
      id: 'password',
      title: tr('settings.password', 'Mot de passe'),
      description: tr('settings.change_password', 'Changer le mot de passe'),
      section: secAccount,
      route: '/settings/account',
      icon: 'key',
      keywords: ['mot de passe', 'password', 'changer', 'modifier', 'securite', 'connexion'],
    },

    // ── Expérience ───────────────────────────────────────────────────
    {
      id: 'appearance',
      title: tr('settings.appearance', 'Apparence & lecture'),
      description: tr('settings.appearance_desc', 'Thème clair/sombre, taille du texte'),
      section: secExperience,
      route: '/settings/appearance',
      icon: 'palette',
      keywords: [
        'apparence',
        'theme',
        'sombre',
        'dark',
        'oled',
        'clair',
        'light',
        'systeme',
        'lecture',
        'contraste',
        'animations',
        'autoplay',
        'feed par defaut',
      ],
    },
    {
      id: 'font-scale',
      title: tr('settings.font_scale', 'Taille du texte'),
      description: tr('settings.font_scale_desc', 'Ajuste la taille de lecture'),
      section: secExperience,
      route: '/settings/appearance',
      icon: 'sliders',
      keywords: [
        'taille',
        'police',
        'font',
        'texte',
        'grand',
        'petit',
        'echelle',
        'newsreader',
        'lisibilite',
      ],
    },
    {
      id: 'language',
      title: tr('settings.language', 'Langue'),
      description: tr('settings.language_desc', 'Français ou English'),
      section: secExperience,
      route: '/settings/language',
      icon: 'globe',
      keywords: [
        'langue',
        'language',
        'francais',
        'french',
        'english',
        'anglais',
        'locale',
        'i18n',
      ],
    },
    {
      id: 'notifications',
      title: tr('settings.notifications', 'Notifications'),
      description: tr('settings.notifications_desc', 'Emails et notifications d’activité'),
      section: secExperience,
      route: '/settings/notifications',
      icon: 'bell',
      keywords: [
        'notifications',
        'push',
        'email',
        'alertes',
        'likes',
        'reponses',
        'mentions',
        'abonnements',
        'reposts',
        'commentaires',
        'medias',
      ],
    },
    {
      id: 'privacy',
      title: tr('settings.privacy', 'Confidentialité'),
      description: tr('settings.privacy_desc', 'Visibilité, mentions, mots masqués'),
      section: secExperience,
      route: '/settings/privacy',
      icon: 'shield',
      keywords: [
        'confidentialite',
        'privacy',
        'visibilite',
        'prive',
        'public',
        'mentions',
        'collaborations',
        'contenus sensibles',
        'likes',
        'analytics',
        'mesure audience',
        'statistiques',
        'bloques',
        'masques',
      ],
    },
    {
      id: 'muted-words',
      title: tr('settings.muted_words', 'Mots masqués'),
      description: tr(
        'settings.muted_shortcut_desc',
        'Gérez les mots filtrés de votre fil d’actualité'
      ),
      section: secExperience,
      route: '/settings/privacy',
      icon: 'eye-off',
      keywords: ['mots masques', 'mots filtres', 'muet', 'mute', 'filtrer', 'masquer', 'fil'],
    },

    // ── Données & sécurité ───────────────────────────────────────────
    {
      id: 'security',
      title: tr('settings.security', 'Sécurité'),
      description: tr('settings.security_desc', '2FA, fournisseurs connectés, sessions'),
      section: secSecurity,
      route: '/settings/security',
      icon: 'lock',
      keywords: [
        'securite',
        'security',
        '2fa',
        'totp',
        'mfa',
        'double authentification',
        'deux facteurs',
        'qr code',
        'fournisseurs',
        'oauth',
        'sessions',
        'appareils',
        'revoquer',
      ],
    },
    {
      id: 'data-export',
      title: tr('settings.data', 'Données & suppression'),
      description: tr('settings.data_desc', 'Export, suppression du compte'),
      section: secSecurity,
      route: '/settings/data',
      icon: 'download',
      keywords: [
        'donnees',
        'export',
        'exporter',
        'rgpd',
        'gdpr',
        'json',
        'telecharger',
        'archive',
        'sauvegarde',
      ],
    },
    {
      id: 'delete-account',
      title: tr('settings.delete_title', 'Supprimer le compte'),
      description: tr(
        'settings.delete_footnote',
        'La suppression du compte est distincte de la simple déconnexion.'
      ),
      section: secSecurity,
      route: '/settings/data',
      icon: 'trash',
      keywords: ['supprimer', 'suppression', 'delete', 'fermer compte', 'effacer', 'resilier'],
    },

    // ── Abonnements & nouveautés ─────────────────────────────────────
    {
      id: 'billing',
      title: tr('settings.billing', 'Facturation & abonnements'),
      description: tr('settings.billing_desc', 'Portefeuille, newsletters suivies, Qoe Plus'),
      section: secBilling,
      route: '/billing',
      icon: 'credit-card',
      keywords: [
        'facturation',
        'billing',
        'abonnements',
        'subscriptions',
        'newsletters',
        'portefeuille',
        'wallet',
        'solde',
        'factures',
        'paiement',
        'stripe',
        'qoe plus',
        'premium',
      ],
    },
    {
      id: 'whats-new',
      title: tr('settings.whats_new', 'Nouveautés'),
      description: tr('settings.whats_new_desc', 'Dernières améliorations de Qoe'),
      section: secBilling,
      route: '/whats-new',
      icon: 'sparkles',
      keywords: [
        'nouveautes',
        'whats new',
        'quoi de neuf',
        'changelog',
        'mises a jour',
        'notes de version',
      ],
    },

    // ── À propos & aide ──────────────────────────────────────────────
    {
      id: 'appeals',
      title: tr('settings.appeals', 'Recours de modération'),
      description: tr('settings.appeals_desc', 'Contester une mesure et suivre vos dossiers'),
      section: secAbout,
      route: '/settings/appeals',
      icon: 'scale',
      keywords: ['recours', 'moderation', 'contester', 'sanction', 'appel', 'dossier'],
    },
    {
      id: 'support',
      title: tr('settings.support', 'Support & aide'),
      description: tr('settings.support_desc', 'Centre d’aide, tickets et recours'),
      section: secAbout,
      route: '/support',
      icon: 'life-buoy',
      keywords: ['support', 'aide', 'help', 'ticket', 'contact', 'assistance', 'bug', 'signaler'],
    },
    {
      id: 'legal',
      title: tr('settings.legal', 'Documents légaux'),
      description: tr('settings.legal_desc', 'Conditions, confidentialité, cookies'),
      section: secAbout,
      route: '/legal',
      icon: 'file-text',
      keywords: [
        'legal',
        'legaux',
        'cgu',
        'cgv',
        'conditions',
        'mentions legales',
        'cookies',
        'politique',
      ],
    },
    {
      id: 'service-status',
      title: tr('settings.status', 'État du service'),
      description: tr('settings.status_desc', 'Disponibilité de l’API et des services'),
      section: secAbout,
      route: '/service-status',
      icon: 'activity',
      keywords: ['statut', 'status', 'etat', 'service', 'api', 'panne', 'incident', 'healthz'],
    },
  ];

  if (options.includeDev) {
    entries.push({
      id: 'ui-lab',
      title: tr('dev.lab_title', 'Laboratoire UI'),
      description: tr('dev.lab_settings_desc', 'Tous les composants mobiles et leurs états'),
      section: secDev,
      route: '/dev/ui-lab',
      icon: 'wrench',
      keywords: ['labo', 'lab', 'ui', 'composants', 'design system', 'dev'],
      devOnly: true,
    });
  }

  return entries;
}

/**
 * Score une entrée par rapport aux tokens normalisés.
 * Retourne 0 si tous les tokens ne matchent pas.
 */
function scoreEntry(entry: SettingsSearchEntry, tokens: readonly string[]): number {
  const title = normalizeSearchText(entry.title);
  const description = normalizeSearchText(entry.description);
  const section = normalizeSearchText(entry.section);
  const keywords = entry.keywords.map(normalizeSearchText);
  const haystack = [title, description, section, ...keywords].join(' ');

  let score = 0;
  for (const token of tokens) {
    if (!haystack.includes(token)) return 0;
    if (title.startsWith(token)) score += 10;
    else if (title.includes(token)) score += 6;
    if (keywords.some((kw) => kw === token)) score += 8;
    else if (keywords.some((kw) => kw.includes(token))) score += 4;
    if (description.includes(token)) score += 2;
    if (section.includes(token)) score += 1;
  }
  return score;
}

/**
 * Filtre et trie par pertinence les entrées de l'index des réglages.
 */
export function filterSettingsIndex(
  entries: readonly SettingsSearchEntry[],
  query: string
): SettingsSearchEntry[] {
  const normalized = normalizeSearchText(query);
  if (!normalized) return [];
  const tokens = normalized.split(' ').filter(Boolean);
  if (tokens.length === 0) return [];

  return entries
    .map((entry) => ({ entry, score: scoreEntry(entry, tokens) }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((item) => item.entry);
}

// =====================================================================
// 🧭 taxonomy.mjs — la grille du pack, en un seul endroit
// =====================================================================
// 📖 Le registre et le site public lisent cet enum. Une catégorie tapée
//    dans un `meta.json` n'est pas une catégorie : elle doit exister ici.
//
// 🎯 Pourquoi un fichier et pas des chaînes libres : 52 fiches × 6 champs,
//    c'est 312 occasions d'écrire « Inputs », « input », « champs ».
//    Un enum transforme une faute de frappe en build rouge.
//
// ⚠️ Les identifiants sont en anglais et stables (ils vivent dans les URL).
//    Les libellés sont en français (ils vivent à l'écran).
// =====================================================================

/** Types d'entrée. Un projet et un bouton sont deux lignes du même index. */
export const KINDS = ['foundation', 'primitive', 'pattern', 'block', 'screen', 'project'];

/** Segment d'URL par type. `kind` ne fuit jamais dans une URL brute. */
export const SECTION_OF_KIND = {
  foundation: 'fondations',
  primitive: 'primitives',
  pattern: 'patterns',
  block: 'blocs',
  screen: 'ecrans',
  project: 'projets',
};

/**
 * Catégories par type. Un projet n'en a pas : il se décrit par des facettes
 * (format, rôle, année), pas par un rayon de magasin.
 */
export const CATEGORIES = {
  foundation: [
    { id: 'color', label: 'Couleurs' },
    { id: 'type', label: 'Typographie' },
    { id: 'spacing', label: 'Espacements' },
    { id: 'density', label: 'Densités' },
    { id: 'layers', label: 'Couches' },
    { id: 'motion', label: 'Mouvement' },
  ],
  primitive: [
    { id: 'actions', label: 'Actions' },
    { id: 'inputs', label: 'Saisie' },
    { id: 'selection', label: 'Sélection' },
    { id: 'navigation', label: 'Navigation' },
    { id: 'overlays', label: 'Surcouches' },
    { id: 'feedback', label: 'Retour' },
    { id: 'data', label: 'Données' },
    { id: 'identity', label: 'Identité' },
    { id: 'layout', label: 'Mise en page' },
    { id: 'media', label: 'Média' },
    { id: 'editorial', label: 'Éditorial' },
  ],
  pattern: [
    { id: 'composition', label: 'Composition' },
    { id: 'feed', label: 'Fil' },
    { id: 'article', label: 'Article' },
    { id: 'annotation', label: 'Annotations' },
    { id: 'settings', label: 'Réglages' },
    { id: 'cms', label: 'CMS' },
    { id: 'reading', label: 'Lecture' },
    { id: 'auth', label: 'Authentification' },
  ],
  block: [
    { id: 'hero', label: 'Hero' },
    { id: 'navbar', label: 'Navigation de page' },
    { id: 'footer', label: 'Pied de page' },
    { id: 'article-card', label: 'Carte article' },
    { id: 'article', label: 'Article' },
    { id: 'stream', label: 'Flux' },
    { id: 'spotlight', label: 'Mise en avant' },
    { id: 'lead', label: 'Une' },
    { id: 'newsletter', label: 'Newsletter' },
    { id: 'bento', label: 'Bento' },
    { id: 'people', label: 'Personnes' },
    { id: 'about', label: 'À propos' },
    { id: 'publisher', label: 'Éditeur' },
    { id: 'composition', label: 'Composition' },
    { id: 'editing', label: 'Édition' },
    { id: 'rendering', label: 'Rendu' },
  ],
  screen: [
    { id: 'reader', label: 'Lecteur' },
    { id: 'studio', label: 'Studio' },
    { id: 'admin', label: 'Admin' },
    { id: 'tenants', label: 'Publications' },
    { id: 'marketing', label: 'Vitrine' },
  ],
  project: [],
};

/**
 * Cycle de vie. `legacy` n'existe que pour l'inventaire interne : le mode
 * public refuse un module hérité (règle V12), donc cette valeur ne peut pas
 * apparaître sur une fiche publique.
 */
export const STATUSES = ['stable', 'beta', 'deprecated', 'legacy'];

/** Facettes de filtre. Chaque valeur est mesurée ou déclarée dans le `meta`. */
export const FACETS = {
  surface: ['core', 'studio', 'admin', 'tenants', 'hi', 'mobile'],
  engine: ['react-aria', 'native', 'custom'],
  keyboard: ['complete', 'review'],
  spacing: ['contract', 'free'],
};

const CATEGORY_SET = new Map(
  Object.entries(CATEGORIES).map(([kind, list]) => [kind, new Set(list.map((c) => c.id))])
);

export const isKind = (kind) => KINDS.includes(kind);

/** Vrai seulement si le couple type/catégorie existe. La casse compte. */
export function isCategory(kind, category) {
  return CATEGORY_SET.get(kind)?.has(category) ?? false;
}

export function categoryLabel(kind, category) {
  return CATEGORIES[kind]?.find((c) => c.id === category)?.label ?? null;
}

export function categoriesOf(kind) {
  return CATEGORIES[kind] ?? [];
}

/**
 * Défauts de la grille elle-même. On vérifie la grille avant de vérifier les
 * fiches : une catégorie en double rendrait deux fois la même URL.
 */
export function taxonomyIssues() {
  const issues = [];
  for (const kind of KINDS) {
    if (!(kind in CATEGORIES)) {
      issues.push(`type « ${kind} » sans entrée dans CATEGORIES`);
      continue;
    }
    if (kind !== 'project' && CATEGORIES[kind].length === 0) {
      issues.push(`type « ${kind} » sans catégorie`);
    }
    const seen = new Set();
    for (const { id, label } of CATEGORIES[kind]) {
      if (!/^[a-z][a-z0-9-]*$/.test(id)) issues.push(`catégorie « ${kind}/${id} » : id non slug`);
      if (seen.has(id)) issues.push(`catégorie « ${kind}/${id} » en double`);
      if (!label.trim()) issues.push(`catégorie « ${kind}/${id} » sans libellé`);
      seen.add(id);
    }
  }
  return issues;
}

/** Arbre prêt à afficher (rapport CLI, page Fondations). */
export function taxonomyTree() {
  return KINDS.map((kind) => ({
    kind,
    section: SECTION_OF_KIND[kind],
    categories: categoriesOf(kind),
  }));
}

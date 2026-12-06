// =====================================================================
// 🛡️ sanitize-article-html — liste blanche du corps d'article
// =====================================================================
// Un seul assainisseur pour tous les endroits qui injectent du HTML de
// contenu dans une page : lecteur (corps d'article, chapitre d'ebook),
// annotations, aperçu studio et blocs de template. Avant ce module chaque
// surface avait sa propre liste (ou aucune) : une liste plus permissive dans
// un écran devenait la porte d'entrée de tout le produit.
//
// Le profil de risque est identique partout : du HTML éditorial rendu dans une
// session authentifiée. On autorise donc le balisage de lecture, jamais ce qui
// exécute du code ou charge une ressource distante non contrôlée.
// =====================================================================

import DOMPurify from 'isomorphic-dompurify';

/** Balises autorisées : le corps d'article, rien de plus. */
const ALLOWED_TAGS = [
  'p',
  'br',
  'hr',
  'b',
  'i',
  'u',
  's',
  'del',
  'em',
  'strong',
  'mark',
  'a',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'ul',
  'ol',
  'li',
  'blockquote',
  'code',
  'pre',
  'img',
  'figure',
  'figcaption',
  'table',
  'thead',
  'tbody',
  'tfoot',
  'caption',
  'section',
  'tr',
  'th',
  'td',
  'span',
  'div',
  'sub',
  'sup',
];

/**
 * Attributs autorisés. `style` reste toléré pour les alignements produits par
 * l'éditeur : DOMPurify retire les valeurs dangereuses d'URL, mais une règle
 * CSS exotique ne peut pas exécuter de script dans un navigateur moderne.
 */
const ALLOWED_ATTR = [
  'href',
  'title',
  'target',
  'rel',
  'src',
  'alt',
  'width',
  'height',
  'class',
  'id',
  'style',
  'loading',
  'colspan',
  'rowspan',
  'data-type',
  'data-indent',
  'data-drop-cap',
  'data-annotation-note',
  'data-is-official',
  // Surlignages du lecteur tenant : identifiants opaques, jamais interprétés
  // comme du HTML ; les autoriser évite de dupliquer un second assainisseur.
  'data-highlight-id',
  'data-highlight-text',
  // Crédit photo éditorial (texte opaque affiché par le template).
  'data-credit',
];

/**
 * Propriétés CSS autorisées dans un `style` éditorial. La liste est
 * volontairement minuscule : les alignements et retraits produits par
 * l'éditeur, jamais une propriété qui charge une ressource (`background`,
 * `mask`, `filter`) ou positionne un calque au-dessus de l'interface.
 */
const SAFE_STYLE_PROPS = new Set([
  'text-align',
  'margin-left',
  'margin-right',
  'padding-left',
  'padding-right',
  'text-indent',
  'font-weight',
  'font-style',
  'text-decoration',
  'line-height',
]);

const SAFE_STYLE_VALUE =
  /^(?:left|right|center|justify|start|end|normal|bold|italic|oblique|none|underline|line-through|-?\d+(?:\.\d+)?(?:px|em|rem|%|)|[1-9]00)$/;

/**
 * Réduit un attribut `style` à une allowlist de propriétés et de valeurs.
 * DOMPurify retire les URL `javascript:` mais ne comprend pas la syntaxe CSS :
 * `background:url(https://attaquant/…)` reste une fuite (IP, referer, pixel
 * de suivi) et `position:fixed` permet un faux écran de connexion. On ne
 * garde donc que les propriétés typographiques réellement produites par
 * l'éditeur.
 */
export function sanitizeInlineStyle(style: string): string {
  const kept: string[] = [];
  for (const raw of style.split(';')) {
    const index = raw.indexOf(':');
    if (index <= 0) continue;
    const prop = raw.slice(0, index).trim().toLowerCase();
    const value = raw
      .slice(index + 1)
      .trim()
      .toLowerCase();
    if (!SAFE_STYLE_PROPS.has(prop)) continue;
    if (!SAFE_STYLE_VALUE.test(value)) continue;
    kept.push(`${prop}: ${value}`);
  }
  return kept.join('; ');
}

// Hook unique et idempotent : même si le module est évalué deux fois (SSR et
// client), le style est recalculé avec la même allowlist. Il s'applique à tous
// les appels DOMPurify du processus — c'est voulu : aucune surface ne doit
// pouvoir réintroduire un `style` CSS non contrôlé.
DOMPurify.addHook('uponSanitizeAttribute', (_node, data) => {
  if (data.attrName !== 'style') return;
  const safe = sanitizeInlineStyle(String(data.attrValue ?? ''));
  if (safe === '') {
    data.keepAttr = false;
    data.attrValue = '';
    return;
  }
  data.attrValue = safe;
});

// `target="_blank"` sans `rel` permettait au lien éditorial de garder une
// référence vers `window.opener` (reverse tabnabbing). On force la valeur
// même si l'auteur ne l'a pas fournie.
DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (node.tagName !== 'A') return;
  if (node.getAttribute('target') !== '_blank') return;
  node.setAttribute('rel', 'noopener noreferrer');
});

/**
 * Nettoie le HTML de contenu. Fonction pure côté API : un HTML vide renvoie une
 * chaîne vide (jamais `undefined`, qui produirait « undefined » à l'écran).
 */
export function sanitizeArticleHtml(html: string | null | undefined): string {
  if (!html) return '';
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
    // Les data-* utiles sont listés explicitement : pas de passe-droit global.
    ALLOW_DATA_ATTR: false,
    FORBID_TAGS: [
      'script',
      'style',
      'iframe',
      'object',
      'embed',
      'form',
      'input',
      'button',
      'link',
      'meta',
      'base',
    ],
    // Vecteurs de chargement de ressource non contrôlée : `srcset`, `poster`,
    // `background` et les attributs de formulaire sont retirés. Les images
    // http(s) restent autorisées — ce sont les illustrations de l'article —
    // mais aucun attribut ne permet de charger une ressource arbitraire hors
    // `img[src]`.
    FORBID_ATTR: [
      'srcdoc',
      'formaction',
      'action',
      'srcset',
      'poster',
      'background',
      'xlink:href',
      'onerror',
      'onload',
      'onclick',
      'onmouseover',
    ],
    ADD_ATTR: ['rel'],
  });
}

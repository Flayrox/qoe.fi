import { sanitizeArticleHtml } from '@qoe/ui/security';

/**
 * Assainisseur historique des pages tenant.
 *
 * Il déléguait à une copie locale de DOMPurify plus permissive que le reste du
 * produit (`ALLOW_DATA_ATTR: true`, `style` sans liste blanche CSS) : un article
 * rendu sur un domaine tenant pouvait donc charger un pixel distant via
 * `background:url(...)` ou fabriquer un calque `position:fixed`, alors que le
 * même article était neutralisé dans le lecteur core. Une seule liste blanche
 * pour toutes les surfaces : celle de `@qoe/ui/security`.
 *
 * Les attributs de surlignage (`data-highlight-id`, `data-highlight-text`) et
 * les tableaux juridiques (`tfoot`, `caption`, `section`) sont désormais dans
 * la liste partagée, donc ce remplacement ne retire rien au rendu tenant.
 */
export function sanitizeHtml(html: string): string {
  return sanitizeArticleHtml(html);
}

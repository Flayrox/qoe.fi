// =====================================================================
// 🧾 compiled — catalogues Lingui compilés → texte éditable
// =====================================================================
// Un message compilé n'est pas une chaîne : c'est un tableau de morceaux.
//   ["Bonjour ", ["name"]]                             → « Bonjour {name} »
//   [["count", "plural", { one: ["#", " vote"], … }]]   → « {count, plural, one {# vote} …} »
// Les branches plurielles sont des OBJETS : les aplatir avec `String()` donne
// « {count}{plural}{[object Object]} ». Le texte rendu reste de l'ICU valide,
// donc une surcharge enregistrée depuis le défaut ne perd pas le pluriel.
//
// Propriétaire UNIQUE de la forme des valeurs compilées : l'admin et les
// tests consomment ce module, ils ne réimplémentent pas le format.
// =====================================================================

const PLACEHOLDER = /^[A-Za-z_$][\w$]*$|^\d+$/;

function compiledPart(part: unknown): string {
  if (typeof part === 'string') return part;
  if (!Array.isArray(part)) return '';
  // Placeholder compilé : ["0"], ["name"] — un id simple, jamais du texte.
  if (part.length === 1 && typeof part[0] === 'string' && PLACEHOLDER.test(part[0])) {
    return `{${part[0]}}`;
  }
  return compiledText(part);
}

/** Texte ICU d'un message Lingui compilé (chaîne, placeholders, pluriels). */
export function compiledText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (!Array.isArray(value)) return '';
  // ICU : [variable, "plural"|"select"|"selectordinal", { branche: morceaux }]
  if (
    value.length === 3 &&
    typeof value[0] === 'string' &&
    (value[1] === 'plural' || value[1] === 'select' || value[1] === 'selectordinal') &&
    value[2] &&
    typeof value[2] === 'object' &&
    !Array.isArray(value[2])
  ) {
    const branches = Object.entries(value[2] as Record<string, unknown>)
      .map(([key, parts]) => `${key} {${compiledText(parts)}}`)
      .join(' ');
    return `{${value[0]}, ${value[1]}, ${branches}}`;
  }
  return value.map(compiledPart).join('');
}

/** Catalogue compilé → `Record<string, string>` éditable par le CMS. */
export function catalogMessages(catalog: {
  messages?: Record<string, unknown>;
}): Record<string, string> {
  return Object.fromEntries(
    Object.entries(catalog.messages || {}).map(([key, value]) => [key, compiledText(value)])
  );
}

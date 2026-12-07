/** `t` est un macro compilé par l'app ; le banc le résout comme un template. */
export const t = (strings: TemplateStringsArray | string, ...values: unknown[]): string =>
  Array.isArray(strings)
    ? strings.reduce((acc, part, i) => acc + part + (values[i] !== undefined ? values[i] : ''), '')
    : String(strings ?? '');

export const msg = t;
export const defineMessage = (message: unknown) => message;

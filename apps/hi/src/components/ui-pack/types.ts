// =====================================================================
// 📦 ui-pack/types — la forme du registre, côté site
// =====================================================================
// 📖 Le registre est produit par `scripts/ui-pack.mjs`. Ces types le
//    décrivent ; ils ne le complètent pas. Si un champ manque ici, il est
//    absent du JSON, pas optionnel « au cas où ».
// =====================================================================

export type PackStatus = 'stable' | 'beta' | 'deprecated' | 'legacy';

export interface PackCategory {
  id: string;
  label: string;
}

export interface PackPropMember {
  name: string;
  type: string;
  optional: boolean;
}

export interface PackProp {
  interface: string;
  extends: string[];
  members: PackPropMember[];
  alias: string | null;
  file: string;
}

export interface PackSnippet {
  path: string;
  startLine: number;
  endLine: number;
  sha256: string;
}

export interface PackExample extends PackSnippet {
  id: string;
  text: string;
}

export interface PackEntry {
  id: string;
  kind: string;
  category: string;
  status: PackStatus;
  title: string;
  summary: string;
  rules: string[];
  a11y: string | null;
  aliases: string[];
  related: string[];
  path: string;
  files: string[];
  import: string | null;
  specifiers: string[];
  exports: string[];
  props: PackProp[];
  tokens: string[];
  weight: { js: number; css: number };
  usages: number;
  source: PackSnippet;
  examples: PackExample[];
  /** Route servie par un écran (`/admin/health`) : absente des autres types. */
  route?: string;
}

export interface PackFoundations {
  tokens: FoundationToken[];
  contract: {
    types: ContractType[];
    records: ContractRecord[];
    rules: ContractRule[];
  };
}

export type PaletteIcon = 'page' | 'component' | 'block' | 'pattern' | 'screen' | 'token' | 'rule';

/** Une ligne de la palette ⌘K : tout vient du registre, rien n'est écrit ici. */
export interface PaletteItem {
  label: string;
  hint: string;
  href: string;
  icon: PaletteIcon;
  badge?: string;
}

export interface PaletteGroup {
  heading: string;
  items: PaletteItem[];
}

export type FoundationFamily =
  'colors' | 'type' | 'density' | 'radius' | 'shadow' | 'layers' | 'motion' | 'sizes';

/** Un `--token` de `tokens.css`, avec sa famille et son usage de rendu. */
export interface FoundationToken {
  name: string;
  value: string;
  family: FoundationFamily;
  layer: 'palette' | 'semantic' | null;
  hint: 'value' | 'size' | 'line-height' | 'family';
}

export interface ContractType {
  name: string;
  doc: string | null;
  members: string[];
}

export interface ContractRecord {
  name: string;
  doc: string | null;
  rows: Array<{ key: string; value: string }>;
}

export interface ContractRule {
  name: string;
  doc: string | null;
  value: string;
}

export interface PackRegistry {
  schema: number;
  sourceCommit: string | null;
  foundations: PackFoundations;
  taxonomy: {
    kinds: string[];
    sections: Record<string, string>;
    categories: Record<string, PackCategory[]>;
  };
  entries: PackEntry[];
}

/** Version allégée envoyée au filtre client : pas de props ni de code. */
export interface PackItem {
  id: string;
  href: string;
  title: string;
  summary: string;
  status: PackStatus;
  category: string;
  aliases: string[];
  usages: number;
  js: number;
  /** Remplace le pied « poids · appels » quand l'entrée n'est pas un composant. */
  footer?: string;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  return `${(bytes / 1024).toFixed(1).replace('.', ',')} Ko`;
}

export function hrefOf(entry: PackEntry, sections: Record<string, string>): string {
  return `/ui/${sections[entry.kind] ?? entry.kind}/${entry.id}`;
}

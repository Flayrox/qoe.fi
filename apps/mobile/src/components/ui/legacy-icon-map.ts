// =====================================================================
// 🔄 legacy-icon-map.ts — Table de transition SymbolView → Lucide
// =====================================================================
// Permet à `ActionSheet` et `EmptyState` d'être 100 % Lucide (zéro
// `expo-symbols`) tout en restant rétro-compatibles avec les appelants
// existants qui passent encore une chaîne ou un objet `{ ios, android,
// web }` avant leur migration en Vagues 2–4.
// =====================================================================

import {
  ArrowLeftRight,
  AtSign,
  Ban,
  Banknote,
  Bell,
  BookOpen,
  Building2,
  CheckCircle2,
  Circle,
  CircleDot,
  Copy,
  Crown,
  Eye,
  EyeOff,
  FileText,
  Frown,
  Globe,
  History,
  Languages,
  Link2,
  LogOut,
  Pencil,
  PenLine,
  Pin,
  Plus,
  Quote,
  Repeat2,
  Share,
  Shield,
  Smile,
  Trash2,
  TriangleAlert,
  UserPlus,
  Users,
  VolumeX,
  type LucideIcon,
} from 'lucide-react-native';
import { createElement, isValidElement, type ReactNode } from 'react';

export type LegacySymbolIconName =
  | string
  | {
      readonly ios?: string;
      readonly android?: string;
      readonly web?: string;
    };

export type CompatibleIconInput = LucideIcon | ReactNode | LegacySymbolIconName;

const SYMBOL_TO_LUCIDE: Record<string, LucideIcon> = {
  // Navigation / comptes / actions courantes
  'arrow.left.arrow.right': ArrowLeftRight,
  swap_horiz: ArrowLeftRight,
  trash: Trash2,
  delete: Trash2,
  'checkmark.circle.fill': CheckCircle2,
  check_circle: CheckCircle2,
  circle: Circle,
  radio_button_unchecked: Circle,
  plus: Plus,
  add: Plus,
  'person.badge.plus': UserPlus,
  person_add: UserPlus,
  'rectangle.portrait.and.arrow.right': LogOut,
  logout: LogOut,
  banknote: Banknote,
  payments: Banknote,
  'clock.arrow.circlepath': History,
  history: History,
  'building.2': Building2,
  business: Building2,
  book: BookOpen,
  'doc.text': FileText,
  description: FileText,
  link: Link2,
  safari: Globe,
  public: Globe,
  globe: Globe,
  'speaker.slash': VolumeX,
  volume_off: VolumeX,
  'person.crop.circle.badge.xmark': Ban,
  block: Ban,
  nosign: Ban,
  'exclamationmark.triangle': TriangleAlert,
  warning: TriangleAlert,
  pin: Pin,
  push_pin: Pin,
  'doc.on.doc': Copy,
  content_copy: Copy,
  'character.bubble': Languages,
  translate: Languages,
  'eye.slash': EyeOff,
  visibility_off: EyeOff,
  eye: Eye,
  visibility: Eye,
  'face.smiling': Smile,
  sentiment_satisfied: Smile,
  'face.dashed': Frown,
  sentiment_dissatisfied: Frown,
  'square.and.arrow.up': Share,
  share: Share,
  'arrow.2.squarepath': Repeat2,
  repeat: Repeat2,
  'text.quote': Quote,
  format_quote: Quote,
  'person.2': Users,
  group: Users,
  at: AtSign,
  alternate_email: AtSign,
  crown: Crown,
  star: Crown,
  shield: Shield,
  verified: Shield,
  pencil: Pencil,
  'pencil.line': PenLine,
  edit: PenLine,
  bell: Bell,
  notifications: Bell,
};

function isLucideComponent(value: unknown): value is LucideIcon {
  return (
    typeof value === 'function' ||
    (typeof value === 'object' && value !== null && '$$typeof' in value)
  );
}

function extractSymbolKey(input: LegacySymbolIconName): string | undefined {
  if (typeof input === 'string') return input;
  if (typeof input === 'object' && input !== null) {
    return input.ios ?? input.android ?? input.web;
  }
  return undefined;
}

/**
 * Convertit une icône Lucide, un ReactNode ou un ancien descripteur
 * `SymbolView` en élément Lucide propre (zéro `expo-symbols`).
 */
export function renderCompatibleLucideIcon(
  icon: CompatibleIconInput | null | undefined,
  options: { size?: number; color: string; strokeWidth?: number; fallback?: LucideIcon }
): ReactNode {
  if (!icon) return null;
  if (isValidElement(icon)) return icon;
  const size = options.size ?? 20;
  const strokeWidth = options.strokeWidth ?? 1.9;

  if (isLucideComponent(icon)) {
    return createElement(icon, { size, color: options.color, strokeWidth });
  }

  if (
    typeof icon === 'string' ||
    (typeof icon === 'object' &&
      icon !== null &&
      ('ios' in icon || 'android' in icon || 'web' in icon))
  ) {
    const key = extractSymbolKey(icon as LegacySymbolIconName);
    const Mapped = (key ? SYMBOL_TO_LUCIDE[key] : undefined) ?? options.fallback ?? CircleDot;
    return createElement(Mapped, { size, color: options.color, strokeWidth });
  }

  return icon as ReactNode;
}

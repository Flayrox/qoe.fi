// =====================================================================
// 🧭 Hub Créateur mobile — icônes Lucide des entrées du manifeste
// =====================================================================
// Présentation uniquement : le manifeste nomme l'icône, le Hub Créateur
// choisit le composant Lucide correspondant (même famille, même graisse).

import {
  BookOpen,
  Building2,
  CalendarDays,
  Code,
  FileText,
  FolderTree,
  Images,
  KeyRound,
  Languages,
  LayoutDashboard,
  Mail,
  MessageSquare,
  PieChart,
  Settings,
  SquarePen,
  Users,
  UsersRound,
  Wallet,
  type LucideIcon,
} from 'lucide-react-native';

import type { StudioNavIconKey } from '@/features/studio/studio-nav';

export const STUDIO_NAV_ICONS: Record<StudioNavIconKey, LucideIcon> = {
  LayoutDashboard,
  PieChart,
  FileText,
  SquarePen,
  CalendarDays,
  Images,
  FolderTree,
  BookOpen,
  Languages,
  Users,
  Mail,
  Wallet,
  MessageSquare,
  UsersRound,
  KeyRound,
  Code,
  Building2,
  Settings,
};

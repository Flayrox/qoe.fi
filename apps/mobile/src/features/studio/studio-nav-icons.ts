// =====================================================================
// 🧭 Studio mobile — icônes Lucide des entrées du manifeste studio
// =====================================================================
// Présentation uniquement : le manifeste nomme l'icône, la sidebar et la
// coquille studio choisissent le composant (même famille, même graisse).

import {
  Building2,
  CalendarDays,
  FileText,
  FolderTree,
  Images,
  KeyRound,
  LayoutDashboard,
  MessageSquare,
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
  FileText,
  SquarePen,
  CalendarDays,
  Images,
  FolderTree,
  Users,
  Wallet,
  MessageSquare,
  UsersRound,
  KeyRound,
  Building2,
  Settings,
};

// ═══════════════════════════════════════════════════════════════════
// 🧱 Couche UI mobile — point d'entrée unique pour les écrans
// ═══════════════════════════════════════════════════════════════════
// Les composants génériques viennent de `@qoe/ui/native`. Ce fichier
// ajoute les composants mobiles spécialisés (feuille d'actions, toast
// impératif, badges de marque). Règle : un écran n'importe ses composants
// que d'ici, jamais de primitive copiée localement.
// ═══════════════════════════════════════════════════════════════════

export * from '@qoe/ui/native';

export { EmptyState } from './empty-state';
export { ErrorMessage } from './error-message';
export { FAB } from './fab';
export { Toast, ToastProvider, useToast } from './toast';
export { ActionSheet, type ActionSheetGroup, type ActionSheetItem } from './action-sheet';
export { ReportSheet, type ReportReason, type ReportTargetType } from './report-sheet';
export { ErrorBoundary } from './error-boundary';
export { Badge, UnreadDot, CertifiedBadge, MediaBadge } from './badge';
export { ThemedText } from '@/components/themed-text';
export {
  Avatar,
  type AvatarUser,
  type AvatarSize,
  type AvatarShape,
} from '@/components/thought/avatar';

// ═══════════════════════════════════════════════════════════════════
// 🧱 Couche UI mobile — point d'entrée unique pour les écrans
// ═══════════════════════════════════════════════════════════════════
// Les composants génériques viennent de `@qoe/ui/native`. Ce fichier
// ajoute les adaptateurs natifs platform-split (clavier, menus, date
// picker), les composants mobiles spécialisés (ActionSheet, Toast verre
// haut, ReportSheet, badges de marque). Règle : un écran n'importe ses
// composants que d'ici, jamais de primitive copiée localement.
// ═══════════════════════════════════════════════════════════════════

// Ré-exporte les 74 primitives & helpers de `@qoe/ui/native` (incluant
// NativeActionBar, NativeAvatarStack, NativeEditorialCard, NativeFeedRow,
// NativeFilterChip, NativeGlassGroup, NativeSearchPill, NativeSheet,
// NativeStickyTabs, NativeTimestamp, concentricRadius,
// resolveGlassRenderMode et useReduceTransparency).
export * from '@qoe/ui/native';

// Adaptateurs natifs platform-split (.tsx iOS/Android + .web.tsx Web)
export {
  NativeKeyboardProvider,
  NativeKeyboardStickyView,
  NativeKeyboardToolbar,
  NativeKeyboardAwareScrollView,
  type NativeKeyboardProviderProps,
  type NativeKeyboardStickyViewProps,
  type NativeKeyboardToolbarProps,
  type NativeKeyboardAwareScrollViewProps,
} from './keyboard';
export {
  NativeContextMenu,
  NativeDropdownMenu,
  type NativeMenuAction,
  type NativeMenuProps,
} from './native-menu';
export {
  NativeDateTimePicker,
  type NativeDateTimePickerMode,
  type NativeDateTimePickerProps,
} from './native-date-picker';

// Composants mobiles spécialisés
export { EmptyState } from './empty-state';
export { ErrorMessage } from './error-message';
export { FAB } from './fab';
export { Toast, ToastProvider, useToast } from './toast';
export {
  ActionSheet,
  type ActionSheetGroup,
  type ActionSheetItem,
  type ActionSheetProps,
} from './action-sheet';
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
